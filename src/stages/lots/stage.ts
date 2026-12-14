// Lots: stage 6. Every zoned block is cut into lots sized by its zone and density step, with open
// ground in the middle of very deep blocks; each lot records what lies along each of its sides.
// Design: docs/superpowers/specs/2026-11-27-lots-design.md

import { settingsAt, settingsFrom, type Names } from '../settings.js';
import { childId, walk } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode, Settings } from '../../doc/types.js';
import { area, bounds, centroid, containsPoint } from '../../grammar/polygon.js';
import { NAME_FIELD } from '../../naming/fields.js';
import { addressing } from './address.js';
import { makeSlab } from '../../grammar/slab.js';
import { RoadIndex, type RoadLine } from '../blocks/roads.js';
import { FACES, type Category, type Developed, type Zone } from '../blocks/rules.js';
import type { Stage } from '../types.js';
import { kernelOf } from '../kernel.js';
import { cutBlock } from './cut.js';
import { edgesOf, frontOf } from './faces.js';
import { lotTarget, openReach } from './rules.js';

const ORDER: Category[] = ['A', 'C', 'L'];

/** This stage's settings under the names they go by (`level.value`: the level that uses each). */
export const LOTS_NAMES = {
  lotSize: 'block.lot-size',
  ruralVacancy: 'block.vacancy-rural',
  suburbanVacancy: 'block.vacancy-suburban',
} satisfies Names;

export const lots: Stage = {
  id: 'lots',
  title: 'Lots',
  settings: [
    { key: LOTS_NAMES.lotSize, label: 'Lot size', type: 'number', min: 0.5, max: 2, step: 0.05, default: 1, unit: '×', help: 'Scales every zone’s target lot' },
    { key: LOTS_NAMES.ruralVacancy, label: 'Rural vacancy', type: 'number', min: 0, max: 0.9, step: 0.05, default: 0.4, help: 'Share of rural lots left empty' },
    { key: LOTS_NAMES.suburbanVacancy, label: 'Suburban vacancy', type: 'number', min: 0, max: 0.5, step: 0.01, default: 0.08, help: 'Share of suburban lots left empty' },
  ],
  // A lot's name sits alongside its address, never replacing it (The Berkowitz Building, 123 Main St).
  overridable: { lot: [{ ...NAME_FIELD, help: 'Shown with the address, never instead of it' }] },
  // An empty lot (`lot.empty`), by its district type's vacancy: the user may set it on a lot, or on a
  // block or anything above it for every lot there.
  decisions: [{ key: 'lot.empty', label: 'Empty', type: 'choice', default: 'no', options: [{ value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }], help: 'Left empty: a field, no buildings' }],

  run(input) {
    const { tree, leaves, settings, attr } = input, kernel = kernelOf(input);
    const t0 = performance.now();
    const site = settingsFrom(settings, LOTS_NAMES); // the site's; each block reads its own
    type Own = { lotSize: number; ruralVacancy: number; suburbanVacancy: number };
    // Empty lots within a block (the owner): each lot's chance, by its district's type.
    const vacancy = (s: Own, t: Developed | undefined) => (t === 'rural' ? s.ruralVacancy : t === 'suburban' ? s.suburbanVacancy : 0);
    const children = new Map<string, RegionNode[]>();

    let arterialHalf = 12.5;
    walk(tree, n => { if (n.kind === 'arterial' && typeof n.attrs.width === 'number') arterialHalf = n.attrs.width / 2; });
    const roads = new RoadIndex();
    for (const r of tree.data?.roads ?? []) roads.add({ points: r.points, category: 'A', half: arterialHalf, id: r.route ?? r.id });
    for (const st of tree.data?.streets ?? []) roads.add({ points: st.points, category: st.category, half: st.width / 2, id: st.route ?? st.id });
    const addressOf = addressing(tree, arterialHalf);
    // A total order on roads (the owner: lots favour fronting the same road, larger always beating
    // lesser): category, then the longer route, then the route id. A road is a route at the category
    // of the segment a lot touches.
    const routeLength = new Map<string, number>();
    const lengthOf = (pts: Point2[]) => pts.reduce((m, p, i) => (i ? m + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : m), 0);
    for (const r of tree.data?.roads ?? []) routeLength.set(`A|${r.route ?? r.id}`, (routeLength.get(`A|${r.route ?? r.id}`) ?? 0) + lengthOf(r.points));
    for (const st of tree.data?.streets ?? []) { const k = `${st.category}|${st.route ?? st.id}`; routeLength.set(k, (routeLength.get(k) ?? 0) + lengthOf(st.points)); }
    const order = [...routeLength.entries()].sort(([a, la], [b, lb]) => ORDER.indexOf(a[0] as Category) - ORDER.indexOf(b[0] as Category) || lb - la || (a < b ? -1 : 1));
    const rankByKey = new Map(order.map(([k], i) => [k, order.length - i]));
    const rankOf = (r: RoadLine) => rankByKey.get(`${r.category}|${r.id}`) ?? 0;

    const stats: Record<string, number> = { blocks: 0, lots: 0, openGround: 0, openHa: 0, refused: 0 };
    for (const block of leaves.filter(n => n.kind === 'block' && typeof n.attrs['block.zone'] === 'string').sort((a, b) => a.id.localeCompare(b.id))) {
      const zone = block.attrs['block.zone'] as Zone, step = Number(attr(block, 'subdistrict.step') ?? 9);
      const type = attr(block, 'district.type') as Developed | undefined;
      // This block's settings: set on it or above it, else the site's.
      const own = settingsAt(k => attr(block, k), LOTS_NAMES, site) as unknown as Own, scale = own.lotSize;
      const allowedCats = FACES[zone];
      const out = cutBlock(block.geometry.footprint, {
        target: lotTarget(zone, step, scale, type),
        allowed: p => { const r = roads.at(p); return !!r && allowedCats.includes(r.category); },
        rank: p => { const r = roads.at(p); return r ? rankOf(r) : 0; },
        reach: openReach(type),
      });
      const minRun = 0.5 * lotTarget(zone, step, scale, type).frontage;
      stats.blocks++;
      stats.refused += out.refused;

      // What's beyond a lot's side: another lot of this block, its open ground, or neither.
      const boxes = out.lots.map(l => ({ l, b: bounds(l) }));
      const inBlock = (p: Point2): 'lot' | 'open' | null => {
        if (out.open && containsPoint(out.open, p)) return 'open';
        return boxes.some(({ l, b }) => p[0] >= b.minX && p[0] <= b.maxX && p[1] >= b.minZ && p[1] <= b.maxZ && containsPoint(l, p)) ? 'lot' : null;
      };
      const kids: RegionNode[] = [];
      const node = (name: string, kind: string, fp: MultiPolygon, attrs: Settings): RegionNode =>
        ({ id: childId(block.id, name), name, kind, stage: 'lots', geometry: makeSlab(fp), attrs, children: [] });
      out.lots.forEach((fp, i) => {
        const edges = edgesOf(fp, roads, inBlock);
        const front = frontOf(fp, roads, allowedCats, { rank: rankOf, minRun });
        const attrs: Settings = { faces: ORDER.filter(c => edges.includes(c)).join(','), edges };
        if (front) { attrs.front = front.category; stats[`front:${front.category}`] = (stats[`front:${front.category}`] ?? 0) + 1; } else stats.unfronted = (stats.unfronted ?? 0) + 1;
        const address = front?.road ? addressOf(front.road, centroid(fp)) : null;
        if (address) attrs.address = address; else stats.unaddressed = (stats.unaddressed ?? 0) + 1;
        // Each lot from its own stream, so one lot's value never moves another's. Only an empty lot
        // carries it: a lot not empty leaves its layout free to fall back to empty.
        const p = vacancy(own, type);
        const empty = kernel.decide({ id: childId(block.id, `lot:${i}`), kind: 'lot', parent: block, footprint: fp }, 'lot.empty', { values: [{ value: 'yes', weight: p }, { value: 'no', weight: 1 - p }] });
        if (empty === 'yes') { attrs['lot.empty'] = 'yes'; stats.vacant = (stats.vacant ?? 0) + 1; }
        kids.push(node(`lot:${i}`, 'lot', fp, attrs));
      });
      if (out.open) {
        kids.push(node('open:0', 'open', out.open, {}));
        stats.openGround++;
        stats.openHa += area(out.open) / 1e4;
      }
      stats.lots += out.lots.length;
      stats[`lots:${zone}`] = (stats[`lots:${zone}`] ?? 0) + out.lots.length;
      children.set(block.id, kids);
    }
    stats.openHa = Math.round(stats.openHa);
    stats.ms = Math.round(performance.now() - t0);
    return { children, data: new Map([[tree.id, { lotStats: stats }]]) };
  },
};
