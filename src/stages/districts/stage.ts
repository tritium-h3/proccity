// Districts: stage 2, in three phases. Each terrain region is cut into cells (hills stay whole; water has none). Some cells
// are seeds, each of a type (seeds.ts); density grades between them (density.ts); and districts grow from the seeds over it (grow.ts).
// A type a user sets on a district is set on the cell they picked: it becomes a seed.
// Design: docs/superpowers/specs/2026-12-31-density-and-open-land-design.md

import { settingsFrom, type Names } from '../settings.js';
import { NAME_FIELD } from '../../naming/fields.js';
import { nameDistricts, type DistrictToName } from './names.js';
import { childId } from '../../doc/tree.js';
import type { MultiPolygon, RegionNode, Settings } from '../../doc/types.js';
import { difference, intersect, offsetPolygons, union } from '../../grammar/clipper.js';
import { area, bounds, centroid } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { pieceStream } from '../../levels/decide.js';
import type { SettingField, SiteStage } from '../types.js';
import { kernelOf } from '../kernel.js';
import { cutRegion } from './cut.js';
import { downtownAt, gradeDensity, JUMP, settleDensity } from './density.js';
import { buildGraph } from './graph.js';
import { growDistricts } from './grow.js';
import { downtownShare, typeCandidates, TYPE_LABEL, TYPES, type DistrictType, type TerrainKind } from './rules.js';
import { placeSeeds, type Cell, type Land } from './seeds.js';

const LAND = new Set<string>(['flat', 'slope', 'hills']);
const WATER = new Set<string>(['sea', 'river', 'pond']);
/** cells in a district of the usual size */
const CELLS_EACH = 3.5;
// In cells across:
const TOUCHING = 0.12; // border that makes two cells neighbors
const NEAR = 1.8; // flat land counted round a candidate main center
const EDGE = 2.6; // too near the site's edge for one
const WATERSIDE = 1.5; // what water nearby is worth, in cells of flat land

/** This stage's settings under the names they go by (`level.value`: the level that uses each). */
export const DISTRICTS_NAMES = {
  districtSize: 'region.district-size',
  settlements: 'site.settlements',
  growth: 'site.growth',
  countryside: 'site.countryside-share',
  rural: 'site.rural-share',
  suburban: 'site.suburban-share',
  'town-core': 'site.town-core-share',
  'town-business': 'site.town-business-share',
  'low-urban': 'site.low-urban-share',
  urban: 'site.urban-share',
  financial: 'site.financial-share',
} satisfies Names;

const shares: SettingField[] = TYPES.map(t => ({
  key: DISTRICTS_NAMES[t], label: TYPE_LABEL[t], type: 'number', min: 0, max: 3, step: 0.1, default: 1, unit: '×', group: 'Mix',
  help: `How many ${TYPE_LABEL[t]} districts are seeded, against the usual at this Growth; 0 for none`,
}));

export const districts: SiteStage = {
  id: 'districts',
  title: 'Districts',
  settings: [
    { key: DISTRICTS_NAMES.districtSize, label: 'District size', type: 'number', min: 150, max: 6750, step: 50, default: 350, unit: 'ha', help: 'About how large districts grow. The cells they grow over are a third or so of it' },
    { key: DISTRICTS_NAMES.settlements, label: 'Settlements', type: 'number', min: 1, max: 8, step: 1, default: 4, help: 'Centers, including the main one' },
    { key: DISTRICTS_NAMES.growth, label: 'Growth', type: 'number', min: 0, max: 1, step: 0.05, default: 0.5, help: 'From villages to a city' },
    ...shares,
  ],
  overridable: { district: [NAME_FIELD] },
  // A district's type: a user's is a seed where they picked, or the type of every district in what they set it on,
  // where the terrain allows it.
  decisions: [{ key: 'district.type', label: 'Type', type: 'choice', options: TYPES.map(t => ({ value: t, label: TYPE_LABEL[t] })), help: 'What the district is mostly for, and so how dense it is and which zones its blocks may have. Set on a district, it holds where you clicked, and the districts round it grow again' }],

  run(input) {
    const { tree, leaves, settings, rng, attr, naming } = input, kernel = kernelOf(input);
    const s = settingsFrom(settings, DISTRICTS_NAMES) as Settings & { districtSize: number; settlements: number; growth: number } & Record<DistrictType, number>;
    const children = new Map<string, RegionNode[]>();
    const regions = leaves.filter(n => n.stage === 'terrain' && LAND.has(n.kind)), root = Math.floor(rng() * 2 ** 32);
    if (!regions.length) return { children };
    const across = Math.sqrt((s.districtSize * 1e4) / CELLS_EACH);

    // The cells. (A region's own District size, if set on it, sizes its cells and districts; the site's sets the distances.)
    const sizes = regions.map(r => Number(attr(r, DISTRICTS_NAMES.districtSize) ?? s.districtSize) * 1e4);
    const parts = regions.flatMap((r, region) => {
      const k = r.kind === 'hills' ? 1 : Math.max(1, Math.round((area(r.geometry.footprint) * CELLS_EACH) / sizes[region]));
      return cutRegion(r.geometry.footprint, k, pieceStream(root, r.id, 'cells')).map((footprint, i) => ({ region, footprint, id: childId(r.id, `cell:${i}`), i, middle: centroid(footprint) }));
    });
    const cells = parts.map((p): Cell => {
      const r = regions[p.region], piece = { id: p.id, kind: 'district', parent: r, footprint: p.footprint }, may = typeCandidates(r.kind as TerrainKind);
      const type = kernel.given(piece, 'district.type', may) as DistrictType | undefined;
      return { region: p.region, terrain: r.kind as TerrainKind, area: area(p.footprint), ...(type === undefined ? {} : kernel.own(piece)['district.type'] === undefined ? { declared: type } : { set: type }) };
    });
    // Water can be crossed where the banks come within 1.5 river widths.
    const river = tree.children.find(n => n.kind === 'river');
    const graph = buildGraph(parts.map((p, i) => ({ footprint: p.footprint, terrain: cells[i].terrain, area: cells[i].area, centroid: p.middle })), 1.5 * Number(river?.attrs.width ?? 40), TOUCHING * across);
    const land: Land = { cells, graph, across }, total = cells.reduce((t, c) => t + c.area, 0);
    const own = (name: string) => cells.map((_, i) => pieceStream(root, parts[i].id, name)());

    // 1. Seeds. A main center wants flat land round it and water nearby, away from the site's edge.
    const water = tree.children.filter(n => WATER.has(n.kind)).flatMap(n => n.geometry.footprint), shore = water.length ? offsetPolygons(water, 0.3 * across) : [];
    const sb = bounds(tree.geometry.footprint);
    const score = parts.map((p, i) => {
      if (cells[i].terrain !== 'flat') return -1e6;
      const [x, z] = p.middle, edge = Math.min(x - sb.minX, sb.maxX - x, z - sb.minZ, sb.maxZ - z) / across;
      const flat = parts.reduce((t, o, j) => t + (cells[j].terrain === 'flat' && Math.hypot(o.middle[0] - x, o.middle[1] - z) < NEAR * across ? cells[j].area : 0), 0) / across ** 2;
      return flat + (shore.length && area(intersect(shore, p.footprint)) > 0 ? WATERSIDE : 0) + 8 * Math.min(0, edge - EDGE);
    });
    const share = Object.fromEntries(TYPES.map(t => [t, s[t]])) as Record<DistrictType, number>;
    const { seeds, main, missing } = placeSeeds(land, {
      growth: s.growth, settlements: s.settlements, share, score, districts: Math.max(1, Math.round(cells.reduce((t, c) => t + c.area / sizes[c.region], 0))),
    }, pieceStream(root, tree.id, 'seeds'));

    // 2. Density.
    const downtowns = new Map(seeds.filter(x => x.type === 'financial').map(x => [x.cell, downtownAt(land, x, seeds, downtownShare(Math.max(0.3, s.growth)) * total)]));
    const graded = gradeDensity(land, seeds, [...downtowns.values()].flat(), own('density'));

    // 3. Districts.
    const grown = growDistricts(land, seeds, downtowns, graded, s.districtSize * 1e4, own('type'));
    const holds = Array<number>(cells.length).fill(-1);
    grown.forEach((d, k) => d.cells.forEach(i => { holds[i] = k; }));
    const step = settleDensity(land, graded, holds.map(k => grown[k].type)), shapes = outlines(regions, parts, holds);

    const toName: DistrictToName[] = [], stats: Record<string, number> = { districts: 0, cells: cells.length, seeds: seeds.length, missing: missing.length, steep: 0 };
    const index = new Map<number, number>();
    grown.forEach((d, k) => {
      const footprint = shapes[k];
      if (!footprint.length) return;
      const first = parts[d.cells[0]], parent = regions[first.region], name = `district:${first.i}`;
      const attrs: RegionNode['attrs'] = { 'district.type': d.type, terrain: parent.kind };
      if (d.cells[0] === main) attrs.anchor = 'main'; else if (k < seeds.length && d.type === 'town-core') attrs.anchor = 'minor';
      const node: RegionNode = {
        id: childId(parent.id, name), name, kind: 'district', stage: 'districts', geometry: makeSlab(footprint), attrs, children: [],
        data: { cells: d.cells.map((i, n) => ({ footprint: parts[i].footprint, step: step[i], ...(n === 0 && k < seeds.length ? { seed: true as const } : {}) })) },
      };
      index.set(k, toName.length);
      children.set(parent.id, [...(children.get(parent.id) ?? []), node]);
      toName.push({ node, parent, centroid: centroid(footprint), neighbors: [] });
      stats.districts++;
    });
    graph.neighbors.forEach((by, i) => by.forEach(j => {
      const a = index.get(holds[i]), b = index.get(holds[j]);
      if (a !== undefined && b !== undefined && a !== b && !toName[a].neighbors.includes(b)) toName[a].neighbors.push(b);
      if (i < j && cells[i].terrain !== 'hills' && cells[j].terrain !== 'hills' && Math.abs(step[i] - step[j]) > JUMP) stats.steep++;
    }));
    toName.forEach(d => d.neighbors.sort((a, b) => a - b));
    nameDistricts(toName, naming);
    return { children, data: new Map([[tree.id, { stats }]]) };
  },
};

/** Each district's outline: its cells', the crumbs between them closed. Taken one at a time from what's left of the region, so they
 *  cover it exactly. */
function outlines(regions: RegionNode[], parts: { region: number; footprint: MultiPolygon }[], holds: number[]): MultiPolygon[] {
  const out: MultiPolygon[] = Array.from({ length: Math.max(-1, ...holds) + 1 }, () => []);
  regions.forEach((r, region) => {
    const mine = [...new Set(holds.filter((_, i) => parts[i].region === region))];
    let rest = r.geometry.footprint;
    mine.forEach((k, n) => {
      if (n === mine.length - 1) { out[k] = rest; return; }
      const whole = offsetPolygons(union(parts.flatMap((p, i) => (holds[i] === k ? p.footprint : [])), []), 0.05);
      out[k] = intersect(rest, whole).filter(p => area([p]) > 1);
      rest = difference(rest, whole);
    });
  });
  return out;
}
