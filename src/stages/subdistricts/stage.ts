// Sub-districts: stage 4. Each developed superblock is cut into pieces of about Sub-district
// size, and each piece takes a density step within its district's type from the implied density
// field, or becomes Undeveloped. The blocks stage sizes its streets by the step.
// Design: docs/superpowers/specs/2026-11-27-subdistricts-design.md

import { settingsAt, settingsFrom, type Names } from '../settings.js';
import { childId, walk } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode, Settings } from '../../doc/types.js';
import { area, bounds } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import type { Developed } from '../blocks/rules.js';
import { RoadIndex } from '../blocks/roads.js';
import { familyOf } from '../blocks/rules.js';
import { nameStreets, type StreetToName } from '../blocks/names.js';
import { groundHeightAt } from '../../doc/ground.js';
import { NAME_FIELD } from '../../naming/fields.js';
import { chainRoutes } from '../../naming/routes.js';
import { digest } from '../../pipeline/seeds.js';
import { joinStreets, streetScope } from '../streets/declared.js';
import { COLLECTOR_WIDTH, layBorders } from './borders.js';
import { cutRegion } from '../districts/cut.js';
import { sharedLength, TOUCH } from '../districts/graph.js';
import type { Stage } from '../types.js';
import { assignSteps, type SubInfo } from './assign.js';
import { densityField } from './field.js';
import { codeOf, labelOf, nominal, stepCandidates } from './rules.js';
import { kernelOf } from '../kernel.js';
import { pieceStream } from '../../levels/decide.js';

export const STREET_TURN = 60; // degrees: a street carries its name on across a junction turning this much
export const STREET_JOG = 25; // m: or jogging this far sideways across a road
const SAMPLE = 20; // m between outline samples when looking for an arterial alongside
// How strongly a piece's difference from its district's mean field moves its step (measured: 1.5
// shows every level somewhere without emptying the middle ones).
const GAIN = 1.5;

function outlineSamples(fp: MultiPolygon): Point2[] {
  const out: Point2[] = [];
  for (const poly of fp) for (const ring of poly) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / SAMPLE));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  return out;
}

/** This stage's settings under the names they go by (`level.value`: the level that uses each). */
export const SUBDISTRICTS_NAMES = {
  subdistrictSize: 'superblock.subdistrict-size',
  variation: 'site.variation',
  openLand: 'superblock.open-land',
  collectorWidth: 'subdistrict.collector-width',
} satisfies Names;

export const subdistricts: Stage = {
  id: 'subdistricts',
  title: 'Sub-districts',
  settings: [
    { key: SUBDISTRICTS_NAMES.subdistrictSize, label: 'Sub-district size', type: 'number', min: 50, max: 600, step: 10, default: 150, unit: 'ha', help: 'Superblocks over 1.5× this are cut' },
    { key: SUBDISTRICTS_NAMES.variation, label: 'Variation', type: 'number', min: 0, max: 3, step: 0.1, default: 1, unit: 'steps', help: 'Noise on the density field' },
    { key: SUBDISTRICTS_NAMES.openLand, label: 'Open land', type: 'number', min: 0, max: 2, step: 0.1, default: 1, unit: '×', help: 'How often sub-districts are left Undeveloped' },
    COLLECTOR_WIDTH,
  ],
  overridable: { collector: [NAME_FIELD] },
  overrideScope: streetScope,

  // A sub-district's step, among its district type's (or Undeveloped): set by the user on a
  // sub-district, or above it for every sub-district there, it holds where the type allows it.
  decisions: [{ key: 'subdistrict.step', label: 'Density step', type: 'number', min: 0, max: 9, step: 1, help: '1 the sparsest to 9 the densest; 0 left undeveloped' }],

  run(input) {
    const { tree, leaves, settings, rng, attr } = input, kernel = kernelOf(input), seed = input.seed ?? 0;
    const t0 = performance.now();
    const s = settingsFrom(settings, SUBDISTRICTS_NAMES) as Settings & { subdistrictSize: number; variation: number; openLand: number; collectorWidth: number };
    const children = new Map<string, RegionNode[]>();
    rng(); // (the draws were the stage's stream; now each piece's own, and the field keeps its seed)
    const fieldSeed = Math.floor(rng() * 2 ** 31);

    // The field's blur follows the districts' size (the districts stage's setting isn't visible
    // here; their mean area gives the same scale).
    const dAreas: number[] = [];
    walk(tree, n => { if (n.kind === 'district') dAreas.push(area(n.geometry.footprint)); });
    if (!dAreas.length) return { children };
    const districtSize = dAreas.reduce((a, b) => a + b, 0) / dAreas.length / 1e4;
    const field = densityField(tree, { districtSize, variation: s.variation, seed: fieldSeed });

    let arterialHalf = 12.5;
    walk(tree, n => { if (n.kind === 'arterial' && typeof n.attrs.width === 'number') arterialHalf = n.attrs.width / 2; });
    const roads = new RoadIndex();
    for (const r of tree.data?.roads ?? []) roads.add({ points: r.points, category: 'A', half: arterialHalf });

    // 1. Cut.
    interface Piece { parent: RegionNode; id: string; name: string; fp: MultiPolygon; type: Developed; district: string }
    const pieces: Piece[] = [];
    const superblocks = leaves.filter(n => n.kind === 'superblock' && attr(n, 'district.type') !== 'undeveloped').sort((a, b) => a.id.localeCompare(b.id));
    // Each superblock's settings: set on it or above it, else the site's.
    const own = new Map(superblocks.map(sb => [sb.id, settingsAt(k => attr(sb, k), SUBDISTRICTS_NAMES, s) as Settings & { subdistrictSize: number; openLand: number }]));
    for (const sb of superblocks) {
      const a = area(sb.geometry.footprint) / 1e4, size = own.get(sb.id)!.subdistrictSize;
      const k = a > 1.5 * size ? Math.round(a / size) : 1;
      cutRegion(sb.geometry.footprint, k, pieceStream(seed, sb.id, 'cut')).forEach((fp, i) => {
        const name = `sub:${i}`;
        pieces.push({ parent: sb, id: childId(sb.id, name), name, fp, type: attr(sb, 'district.type') as Developed, district: sb.id.slice(0, sb.id.lastIndexOf('/')) });
      });
    }

    // 2. Neighbours (a shared border of TOUCH m or more) and arterial contact.
    const box = pieces.map(p => bounds(p.fp));
    const neighbours: number[][] = pieces.map(() => []);
    for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) {
      const a = box[i], b = box[j];
      if (a.maxX + 2 < b.minX || b.maxX + 2 < a.minX || a.maxZ + 2 < b.minZ || b.maxZ + 2 < a.minZ) continue;
      if (sharedLength(pieces[i].fp, pieces[j].fp) >= TOUCH) { neighbours[i].push(j); neighbours[j].push(i); }
    }

    // 3. Steps set by the user (on the piece or above it), where the type allows them; then the rest.
    const pins = new Map<number, number>();
    pieces.forEach((p, i) => {
      const set = kernel.given({ id: p.id, kind: 'subdistrict', parent: p.parent, footprint: p.fp }, 'subdistrict.step', stepCandidates(p.type));
      if (set !== undefined) pins.set(i, Number(set));
    });
    // A step is the type's nominal density moved by how far this piece's field is from its
    // district's mean: the side towards a denser neighbour is denser, but no type is pulled off
    // its own range (the densest type's neighbours are always sparser, so the raw field never
    // reached F9).
    const raw = pieces.map(p => field.meanOver(p.fp));
    const byDistrict = new Map<string, { sum: number; area: number }>();
    pieces.forEach((p, i) => {
      const d = byDistrict.get(p.district) ?? { sum: 0, area: 0 }, a = area(p.fp);
      d.sum += raw[i] * a; d.area += a;
      byDistrict.set(p.district, d);
    });
    const infos: SubInfo[] = pieces.map((p, i) => ({
      type: p.type, district: p.district, field: raw[i],
      local: nominal(p.type) + GAIN * (raw[i] - byDistrict.get(p.district)!.sum / byDistrict.get(p.district)!.area),
      arterial: outlineSamples(p.fp).some(q => roads.at(q)), draw: pieceStream(seed, p.id, 'subdistrict.step')(), pin: pins.get(i), openLand: own.get(p.parent.id)!.openLand,
    }));
    const { steps, openRefused } = assignSteps(infos, neighbours, s.openLand);

    // 4. The streets along their borders, and what they leave of each. A name goes as far as the street does; the
    // streets the blocks stage lays take theirs from these where they line up.
    const { streets, rest } = layBorders(pieces.map((p, i) => ({ id: p.id, parent: p.parent.id, fp: p.fp, developed: steps[i] !== 0, dense: familyOf(p.type) === 'dense' })), s.collectorWidth, q => !!roads.at(q),
      { lines: (tree.data?.roads ?? []).map(r => r.points), half: arterialHalf });
    const numbered = new Map<string, number>();
    const laid = streets.map(st => {
      const p = pieces[st.along[0]], n = numbered.get(p.parent.id) ?? 0, stem = attr(p.parent, 'nameStem');
      numbered.set(p.parent.id, n + 1);
      return { ...st, id: `st:${digest(p.parent.id).slice(0, 6)}:${n}`, type: p.type, stem: typeof stem === 'string' && stem ? stem : undefined };
    });
    const routes = new Map(chainRoutes(laid.map(st => ({ id: st.id, points: st.line })), { maxTurn: STREET_TURN, maxGap: 2 * arterialHalf + s.collectorWidth, lateral: STREET_JOG, corners: true })
      .flatMap(c => { const first = laid.find(st => c.ids.includes(st.id))!.id; return c.ids.map(id => [id, first] as const); }));
    const names = nameStreets(laid.map((st): StreetToName => ({ id: st.id, route: routes.get(st.id), category: 'C', points: st.line, type: st.type, stem: st.stem })),
      (tree.data?.roads ?? []).flatMap(r => (r.name ? [r.name] : [])), (x, z) => groundHeightAt(tree, x, z), input.naming);
    const count = new Map<string, number>();
    for (const st of laid) for (const [parent, land] of st.land) {
      const n = count.get(parent) ?? 0, name = `collector:${n}`;
      count.set(parent, n + 1);
      children.set(parent, [...(children.get(parent) ?? []), {
        id: childId(parent, name), name, kind: 'collector', stage: 'subdistricts', geometry: makeSlab(land), children: [],
        attrs: { road: st.id, width: st.width, route: routes.get(st.id)!, roadName: names.get(st.id)!, ...(st.edge ? { edge: true } : {}) },
        data: { along: [{ road: st.id, polys: land.length, points: st.line }] },
      }]);
    }

    for (const [parent, strips] of children) children.set(parent, joinStreets(parent, strips));

    // 5. Nodes and stats.
    const stats: Record<string, number> = { subdistricts: 0, undeveloped: 0, undevelopedHa: 0, openRefused, borderStreets: laid.filter(st => !st.edge).length, edgeStreets: laid.filter(st => st.edge).length };
    pieces.forEach((p, i) => {
      if (!rest[i].length) return; // (all street)
      stats.subdistricts++;
      const step = steps[i], code = codeOf(p.type, step), ha = area(p.fp) / 1e4;
      if (step === 0) { stats.undeveloped++; stats.undevelopedHa += ha; }
      stats[`ha:${code}`] = Math.round((stats[`ha:${code}`] ?? 0) + ha);
      const node: RegionNode = {
        id: p.id, name: p.name, kind: 'subdistrict', stage: 'subdistricts', geometry: makeSlab(rest[i]),
        attrs: { 'subdistrict.step': step, code, label: labelOf(p.type, step) }, children: [],
      };
      const kids = children.get(p.parent.id) ?? [];
      kids.push(node);
      children.set(p.parent.id, kids);
    });
    stats.undevelopedHa = Math.round(stats.undevelopedHa);
    stats.ms = Math.round(performance.now() - t0);
    return { children, data: new Map([[tree.id, { subdistrictStats: stats }]]) };
  },
};
