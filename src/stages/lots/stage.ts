// Lots: stage 6. Every zoned block is cut into lots sized by its zone and density step, with open
// ground in the middle of very deep blocks; each lot records what lies along each of its sides.
// Design: docs/superpowers/specs/2026-11-27-lots-design.md

import { settingsAt, settingsFrom, type Names } from '../settings.js';
import { childId } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode, Settings } from '../../doc/types.js';
import { area, bounds, centroid, containsPoint } from '../../grammar/polygon.js';
import { NAME_FIELD } from '../../naming/fields.js';
import { addressing, around } from './address.js';
import { makeSlab } from '../../grammar/slab.js';
import { FACES, type Developed, type Zone } from '../blocks/rules.js';
import type { Stage } from '../types.js';
import { decisionEntry } from '../../levels/library.js';
import { kernelOf } from '../kernel.js';
import { cutBlock } from './cut.js';
import { edgesOf, frontOf } from './faces.js';
import { sideAt } from '../blocks/sides.js';
import { lotTarget, openReach } from './rules.js';

/** This stage's settings under the names they go by (`level.value`: the level that uses each). */
export const LOTS_NAMES = {
  lotSize: 'block.lot-size',
  ruralVacancy: 'block.vacancy-rural',
  suburbanVacancy: 'block.vacancy-suburban',
} satisfies Names;

export const lots: Stage = {
  id: 'lots',
  title: 'Lots',
  // cut and settled a block at a time, but for its addresses, which look past it (they're all numbered again after)
  local: 'block',
  reads: ['roads', 'streets'],
  around,
  settings: [
    { key: LOTS_NAMES.lotSize, label: 'Lot size', type: 'number', min: 0.5, max: 2, step: 0.05, default: 1, unit: '×', help: 'Scales every zone’s target lot' },
    { key: LOTS_NAMES.ruralVacancy, label: 'Rural vacancy', type: 'number', min: 0, max: 0.9, step: 0.05, default: 0.4, help: 'Share of rural lots left empty' },
    { key: LOTS_NAMES.suburbanVacancy, label: 'Suburban vacancy', type: 'number', min: 0, max: 0.5, step: 0.01, default: 0.08, help: 'Share of suburban lots left empty' },
  ],
  // A lot's name sits alongside its address, never replacing it (The Berkowitz Building, 123 Main St).
  overridable: { lot: [{ ...NAME_FIELD, help: 'Shown with the address, never instead of it' }] },
  // An empty lot (`lot.empty`), by its district type's vacancy: the user may set it on a lot, or on a
  // block or anything above it for every lot there.
  decisions: [decisionEntry('lot.empty')],

  run(input) {
    const { tree, leaves, settings, attr } = input, kernel = kernelOf(input);
    const t0 = performance.now();
    const site = settingsFrom(settings, LOTS_NAMES); // the site's; each block reads its own
    type Own = { lotSize: number; ruralVacancy: number; suburbanVacancy: number };
    // Empty lots within a block (the owner): each lot's chance, by its district's type.
    const vacancy = (s: Own, t: Developed | undefined) => (t === 'rural' ? s.ruralVacancy : t === 'suburban' ? s.suburbanVacancy : 0);
    const children = new Map<string, RegionNode[]>();

    const addressOf = addressing(tree.data, input.around ?? around(tree));

    const stats: Record<string, number> = { blocks: 0, lots: 0, openGround: 0, openHa: 0, refused: 0 };
    for (const block of leaves.filter(n => n.kind === 'block' && typeof n.attrs['block.zone'] === 'string').sort((a, b) => a.id.localeCompare(b.id))) {
      const zone = block.attrs['block.zone'] as Zone, step = Number(attr(block, 'subdistrict.step') ?? 9);
      const type = attr(block, 'district.type') as Developed | undefined;
      // This block's settings: set on it or above it, else the site's.
      const own = settingsAt(k => attr(block, k), LOTS_NAMES, site) as unknown as Own, scale = own.lotSize;
      const allowedCats = FACES[zone];
      const on = sideAt(block.data?.sides ?? []);
      const out = cutBlock(block.geometry.footprint, {
        target: lotTarget(zone, step, scale, type),
        allowed: p => { const s = on(p); return !!s && s.facing !== 'open' && allowedCats.includes(s.facing); },
        rank: p => on(p)?.rank ?? 0,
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
        const edges = edgesOf(fp, on, inBlock);
        const front = frontOf(fp, on, allowedCats, minRun);
        const attrs: Settings = { edges };
        if (front) { attrs.front = front.category; stats[`front:${front.category}`] = (stats[`front:${front.category}`] ?? 0) + 1; } else stats.unfronted = (stats.unfronted ?? 0) + 1;
        const address = front?.road ? addressOf(front.road, centroid(fp)) : null;
        if (address) attrs.address = address; else stats.unaddressed = (stats.unaddressed ?? 0) + 1;
        // Each lot from its own stream, so one lot's value never moves another's. Only an empty lot
        // carries it: a lot not empty leaves its layout free to fall back to empty.
        const p = vacancy(own, type);
        const empty = kernel.decide({ id: childId(block.id, `lot:${i}`), kind: 'lot', parent: block, footprint: fp }, 'lot.empty', { values: [{ value: true, weight: p }, { value: false, weight: 1 - p }] });
        if (empty === true) { attrs['lot.empty'] = true; stats.vacant = (stats.vacant ?? 0) + 1; }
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
