// Sub-districts: stage 4. Each superblock is divided into its share of the cells its district grew over (pieces.ts), each with
// its cell's density step. What's below thickens or thins by the step: block sizes, zones, how tall and how close buildings are.
// Design: docs/superpowers/specs/2026-12-31-density-and-open-land-design.md

import { settingsAt, settingsFrom, type Names } from '../settings.js';
import { childId, walk } from '../../doc/tree.js';
import type { MultiPolygon, RegionNode, Settings } from '../../doc/types.js';
import { area, bounds, centroid } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { RoadIndex } from '../blocks/roads.js';
import { familyOf } from '../blocks/rules.js';
import { nameStreets, type StreetToName } from '../blocks/names.js';
import { groundHeightAt } from '../../doc/ground.js';
import { NAME_FIELD } from '../../naming/fields.js';
import { chainRoutes } from '../../naming/routes.js';
import { digest } from '../../pipeline/seeds.js';
import { joinStreets, streetScope } from '../streets/declared.js';
import { COLLECTOR_WIDTH, layBorders } from './borders.js';
import { middle, type DistrictType } from '../districts/rules.js';
import type { Stage } from '../types.js';
import { piecesIn, type CellPiece } from './pieces.js';
import { ANY_WALK, LARGE_PARK, LARGE_PARK_HA, LARGE_PARKS, largeParks, PARK_WALK, codeOf, labelOf, stepCandidates } from './rules.js';
import { kernelOf } from '../kernel.js';
import { pieceStream } from '../../levels/decide.js';

export const STREET_TURN = 60; // degrees: a street carries its name on across a junction turning this much
export const STREET_JOG = 25; // m: or jogging this far sideways across a road
/** This stage's settings under the names they go by (`level.value`: the level that uses each). */
export const SUBDISTRICTS_NAMES = {
  subdistrictSize: 'superblock.subdistrict-size',
  collectorWidth: 'subdistrict.collector-width',
} satisfies Names;

export const subdistricts: Stage = {
  id: 'subdistricts',
  title: 'Sub-districts',
  settings: [
    { key: SUBDISTRICTS_NAMES.subdistrictSize, label: 'Sub-district size', type: 'number', min: 50, max: 600, step: 10, default: 150, unit: 'ha', help: 'A cell of a district over 1.5× this is cut' },
    COLLECTOR_WIDTH,
  ],
  overridable: { collector: [NAME_FIELD] },
  overrideScope: streetScope,

  // A sub-district's step, among its district type's (or open land): set by the user on a
  // sub-district, or above it for every sub-district there, it holds where the type allows it.
  decisions: [{ key: 'subdistrict.step', label: 'Density step', type: 'number', min: 0, max: 9, step: 1, help: '0 the sparsest to 9 the densest; 0 in any type but Countryside leaves open land' },
    { key: 'subdistrict.park-walk', label: 'Walk to a park', type: 'number', min: 40, max: 1000, step: 5, unit: 'm', help: 'How far homes are from a park, on average, as the crow flies: parks are set aside until it’s met. Shorter means more parks' },
    { key: LARGE_PARKS, label: 'Large parks', type: 'number', min: 0, max: 20, step: 1, help: 'How many the city has, well apart: two or three unless it’s set' },
    { key: LARGE_PARK, label: 'Large park', type: 'number', min: 0, max: 30, step: 0.5, unit: 'ha', help: 'A sub-district with one leaves a piece about this large uncut, with no streets through it; 0 for none' }],

  run(input) {
    const { tree, leaves, settings, attr } = input, kernel = kernelOf(input), seed = input.seed ?? 0;
    const t0 = performance.now();
    const s = settingsFrom(settings, SUBDISTRICTS_NAMES) as Settings & { subdistrictSize: number; collectorWidth: number };
    const children = new Map<string, RegionNode[]>();
    const cellsOf = new Map<string, CellPiece[]>();
    walk(tree, n => { if (n.kind === 'district') cellsOf.set(n.id, (n.data?.cells ?? [{ footprint: n.geometry.footprint, step: middle(n.attrs['district.type'] as DistrictType) }]).map(c => ({ fp: c.footprint, step: c.step }))); });

    let arterialHalf = 12.5;
    walk(tree, n => { if (n.kind === 'arterial' && typeof n.attrs.width === 'number') arterialHalf = n.attrs.width / 2; });
    const roads = new RoadIndex();
    for (const r of tree.data?.roads ?? []) roads.add({ points: r.points, category: 'A', half: arterialHalf });

    // 1. Cut.
    interface Piece { parent: RegionNode; id: string; name: string; fp: MultiPolygon; type: DistrictType; step: number; walk?: number }
    const pieces: Piece[] = [];
    const superblocks = leaves.filter(n => n.kind === 'superblock').sort((a, b) => a.id.localeCompare(b.id));
    // Each superblock's settings: set on it or above it, else the site's.
    const own = new Map(superblocks.map(sb => [sb.id, settingsAt(k => attr(sb, k), SUBDISTRICTS_NAMES, s) as Settings & { subdistrictSize: number }]));
    for (const sb of superblocks) {
      const type = attr(sb, 'district.type') as DistrictType;
      // (the countryside is all at one density, so nothing divides it but its roads)
      const cut = type === 'countryside' ? [{ fp: sb.geometry.footprint, step: 0 }] : piecesIn(sb.geometry.footprint, cellsOf.get(sb.id.slice(0, sb.id.lastIndexOf('/')))!, own.get(sb.id)!.subdistrictSize * 1e4, pieceStream(seed, sb.id, 'cut'));
      cut.forEach(({ fp, step }, i) => {
        const name = `sub:${i}`, id = childId(sb.id, name);
        // The step a user set on it or above it, where its type allows it; else its cell's.
        const set = kernel.given({ id, kind: 'subdistrict', parent: sb, footprint: fp }, 'subdistrict.step', stepCandidates(type));
        const at = set === undefined ? step : Number(set), piece = { id, kind: 'subdistrict', parent: sb, footprint: fp }, usual = at === 0 ? undefined : PARK_WALK[type];
        // (where few live, only if it's asked for)
        const walk = at === 0 ? undefined : usual === undefined ? kernel.given(piece, 'subdistrict.park-walk', ANY_WALK) : kernel.decide(piece, 'subdistrict.park-walk', { ...ANY_WALK, usual: [usual, usual] });
        pieces.push({ parent: sb, id, name, fp, type, step: at, ...(walk === undefined ? {} : { walk: Number(walk) }) });
      });
    }

    // 2. The streets along their borders, and what they leave of each. A name goes as far as the street does; the
    // streets the blocks stage lays take theirs from these where they line up.
    const { streets, rest } = layBorders(pieces.map(p => ({ id: p.id, parent: p.parent.id, fp: p.fp, developed: p.step !== 0, dense: familyOf(p.type) === 'dense' })), s.collectorWidth, q => !!roads.at(q),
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

    // The city's large parks, and those a user asks for (which aren't counted among them), or refuses.
    const parks = new Map<string, number>(), free = pieces.filter((p, i) => {
      if (!rest[i].length || p.step === 0) return false;
      const set = kernel.given({ id: p.id, kind: 'subdistrict', parent: p.parent, footprint: p.fp }, LARGE_PARK, { min: 0, max: 30, step: 0.5 });
      if (set !== undefined) parks.set(p.id, Number(set));
      return set === undefined;
    });
    const many = Number(kernel.decide({ id: tree.id, kind: 'site', footprint: tree.geometry.footprint }, LARGE_PARKS, { min: 0, max: 20, step: 1, usual: [2, 3] })), site = bounds(tree.geometry.footprint);
    for (const id of largeParks(free.map(p => ({ id: p.id, type: p.type, step: p.step, ha: area(p.fp) / 1e4, at: centroid(p.fp) })), many, site.maxX - site.minX, id => pieceStream(seed, id, LARGE_PARK)())) parks.set(id, LARGE_PARK_HA);

    // 3. Nodes and stats.
    const stats: Record<string, number> = { subdistricts: 0, openLand: 0, borderStreets: laid.filter(st => !st.edge).length, edgeStreets: laid.filter(st => st.edge).length };
    pieces.forEach((p, i) => {
      if (!rest[i].length) return; // (all street)
      stats.subdistricts++;
      const step = p.step, code = codeOf(p.type, step), ha = area(p.fp) / 1e4;
      if (step === 0 && p.type !== 'countryside') stats.openLand++;
      stats[`ha:${code}`] = Math.round((stats[`ha:${code}`] ?? 0) + ha);
      const node: RegionNode = {
        id: p.id, name: p.name, kind: 'subdistrict', stage: 'subdistricts', geometry: makeSlab(rest[i]),
        attrs: { 'subdistrict.step': step, ...(p.walk === undefined ? {} : { 'subdistrict.park-walk': p.walk }), ...(parks.get(p.id) ? { [LARGE_PARK]: parks.get(p.id) } : {}), code, label: labelOf(p.type, step) }, children: [],
      };
      const kids = children.get(p.parent.id) ?? [];
      kids.push(node);
      children.set(p.parent.id, kids);
    });
    stats.ms = Math.round(performance.now() - t0);
    return { children, data: new Map([[tree.id, { subdistrictStats: stats }]]) };
  },
};
