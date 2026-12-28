// Blocks: stage 5. Each developed sub-district is divided by collectors, then local roads, by
// recursive cuts running from road to road, into blocks sized by its density step; each block
// gets a zone.
// Design: docs/superpowers/specs/2026-11-25-blocks-design.md (zones: docs/notes/zoningBlocks.md)

import { settingsAt, settingsFrom, type Names } from '../settings.js';
import { NAME_FIELD } from '../../naming/fields.js';
import { nameStreets, type StreetToName } from './names.js';
import { chainRoutes } from '../../naming/routes.js';
import { childId, walk } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode, Settings } from '../../doc/types.js';
import { difference, intersect, offsetPolyline, union } from '../../grammar/clipper.js';
import { area, bounds, containsPoint } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { TYPE_LABEL } from '../districts/rules.js';
import { digest } from '../../pipeline/seeds.js';
import type { SettingField, Stage, StageInput } from '../types.js';
import { STEP_BLOCKS, STEPS } from '../subdistricts/rules.js';
import { divideAll, HARD_GRADE, type BlockSettings, type DivideCtx, type Item, type Street } from './divide.js';
import { Junctions } from './junctions.js';
import { classifyBoundary, runsOf } from './edges.js';
import { makeField } from './field.js';
import { heightRaster } from './height.js';
import { extend, offsetPath } from './geometry.js';
import { RoadIndex } from './roads.js';
import { familyOf, smallestLot, ZONES, type Developed } from './rules.js';
import { rankedRoads } from './rank.js';
import { facesOn, sidesOf } from './sides.js';
import { zoneCandidates } from './zones.js';
import { kernelOf } from '../kernel.js';
import { none } from '../../levels/decide.js';
import { isStreets } from '../values.js';

/** Each density step's block depth, length and collector spacing, densest first, grouped per step
 *  (the panel folds each group away). Defaults: `STEP_BLOCKS`. */
function stepFields(): SettingField[] {
  const out: SettingField[] = [];
  for (let k = 9; k >= 1; k--) {
    const types = (Object.keys(STEPS) as Developed[]).filter(t => STEPS[t].includes(k)).map(t => TYPE_LABEL[t]);
    const group = `Step ${k} · ${types.join(' / ')}`, d = STEP_BLOCKS[k];
    out.push(
      { key: `subdistrict.block-depth-${k}`, group, label: 'Block depth', type: 'number', min: 30, max: 600, step: 5, default: d.depth, unit: 'm' },
      { key: `subdistrict.block-length-${k}`, group, label: 'Block length', type: 'number', min: 50, max: 1500, step: 10, default: d.length, unit: 'm' },
      { key: `subdistrict.collector-spacing-${k}`, group, label: 'Collector spacing', type: 'number', min: 200, max: 4000, step: 25, default: d.collectors, unit: 'm' },
    );
  }
  return out;
}

const PROBE = 2; // m beyond an outline edge, to see what's on the other side
const CRUMB = 100; // m²
const STREET_TURN = 60; // degrees: a street carries its name on across a junction turning this much
const STREET_JOG = 25; // m: or jogging this far sideways across a road

export interface StreetData { id: string; points: Point2[]; category: 'C' | 'L'; width: number; route?: string; name?: string }

/** This stage's settings under the names they go by (`level.value`: the level that uses each), the
 *  per-step table's included (`depth5` is `subdistrict.block-depth-5`). */
export const BLOCKS_NAMES: Names = {
  collectorWidth: 'subdistrict.collector-width',
  localWidth: 'subdistrict.local-width',
  blockSize: 'subdistrict.block-size',
  localGrade: 'subdistrict.max-grade',
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => i + 1).flatMap(k => [
    [`depth${k}`, `subdistrict.block-depth-${k}`], [`length${k}`, `subdistrict.block-length-${k}`], [`collectors${k}`, `subdistrict.collector-spacing-${k}`],
  ])),
};

/** A block's attributes with its zone settled, from what it faces: nothing about the streets, so it can be settled
 *  again on a block already cut. */
function zoned(block: RegionNode, input: Pick<StageInput, 'attr' | 'kernel' | 'tree' | 'overridesForStage' | 'seed'>, parent: RegionNode): Settings {
  const { candidates } = zoneCandidates(input.attr(parent, 'district.type') as Developed, facesOn(block));
  const zone = none(candidates) ? null : kernelOf(input).decide({ id: block.id, kind: 'block', parent, footprint: block.geometry.footprint }, 'block.zone', candidates);
  return zone === null ? {} : { 'block.zone': zone };
}

export const blocks: Stage = {
  id: 'blocks',
  title: 'Blocks',
  settings: [
    { key: BLOCKS_NAMES.collectorWidth, label: 'Collector width', type: 'number', min: 12, max: 30, step: 1, default: 18, unit: 'm', help: 'Including verges', setAt: 'site' },
    { key: BLOCKS_NAMES.localWidth, label: 'Local road width', type: 'number', min: 8, max: 20, step: 1, default: 12, unit: 'm', help: 'Including verges' },
    { key: BLOCKS_NAMES.blockSize, label: 'Block size', type: 'number', min: 0.5, max: 2, step: 0.05, default: 1, unit: '×', help: 'Scales every step’s block depth, length and collector spacing' },
    { key: BLOCKS_NAMES.localGrade, label: 'Max grade', type: 'number', min: 4, max: 20, step: 1, default: 10, unit: '%', help: 'For collectors and local roads' },
    ...stepFields(),
  ],

  overridable: {
    collector: [NAME_FIELD], local: [NAME_FIELD],
  },
  // A rename, or a street's own value, applies to the whole route, whichever strip it was made on.
  overrideScope(node, keys) {
    return keys.some(k => k === 'name' || isStreets(k)) && typeof node.attrs.route === 'string' ? `route:${node.attrs.route}` : node.id;
  },

  // A block's zone, among its district's zones whose lots may face a road it borders: the user's holds
  // only where the generator could have picked it (set on a sub-district or above, it holds on the
  // blocks that can take it).
  settles: { kind: 'block', names: ['block.zone'], run: zoned },
  decisions: [{ key: 'block.zone', label: 'Zone', type: 'choice', options: ZONES.map(z => ({ value: z, label: z })) }],

  run(input) {
    const { tree, leaves, settings, rng, attr, naming } = input, kernel = kernelOf(input);
    // Zones are the kernel's, each block's from its own stream, so they never move the cuts.
    rng(); // (the rows' seed, drawn here before rows moved to the layout stage: the cuts keep theirs)
    const t0 = performance.now();
    const s = settingsFrom(settings, BLOCKS_NAMES) as Settings & BlockSettings;
    const children = new Map<string, RegionNode[]>();

    // Arterials, as the roads every first cut must end on.
    let arterialHalf = 12.5;
    walk(tree, n => { if (n.kind === 'arterial' && typeof n.attrs.width === 'number') arterialHalf = n.attrs.width / 2; });
    const site0 = bounds(tree.geometry.footprint);
    const height = heightRaster(tree, (site0.maxX - site0.minX) / 500);
    const roads = new RoadIndex();
    for (const r of tree.data?.roads ?? []) roads.add({ points: r.points, category: 'A', half: arterialHalf });

    const streets: StreetData[] = [];
    const stats: Record<string, number> = { subdistricts: 0, blocks: 0, collectors: 0, locals: 0, borderStreets: 0, edgeStreets: 0, withCollectors: 0, unzoned: 0, zoneRestricted: 0, roadless: 0, roadlessHa: 0 };
    const superblocks = leaves
      .filter(n => n.kind === 'subdistrict' && n.attrs['subdistrict.step'] !== 0)
      .sort((a, b) => a.id.localeCompare(b.id));

    // 1. Shared border streets, for every sub-district before any is divided: each side cuts half a
    //    collector along a border with another developed sub-district, and together they make one
    //    street. Both sides find the same border line, so the street is recorded once. Beside an
    //    Undeveloped sub-district a dense one takes a whole collector (`edge`): there's no block
    //    stage on the other side to take half.
    type Area = { id: string; developed: boolean; fp: MultiPolygon; b: ReturnType<typeof bounds> };
    const areaOf = (n: RegionNode, developed: boolean): Area => ({ id: n.id, developed, fp: n.geometry.footprint, b: bounds(n.geometry.footprint) });
    const dists: Area[] = [], subs: Area[] = [];
    walk(tree, n => {
      if (n.kind === 'district') dists.push(areaOf(n, n.attrs['district.type'] !== 'undeveloped'));
      if (n.kind === 'subdistrict') subs.push(areaOf(n, n.attrs['subdistrict.step'] !== 0));
    });
    const find = (list: Area[], p: Point2) => list.find(d => p[0] >= d.b.minX && p[0] <= d.b.maxX && p[1] >= d.b.minZ && p[1] <= d.b.maxZ && containsPoint(d.fp, p));
    const half = s.collectorWidth / 2;
    const site = bounds(tree.geometry.footprint);
    const offSite = (p: Point2) => p[0] < site.minX || p[0] > site.maxX || p[1] < site.minZ || p[1] > site.maxZ;
    const water = tree.children.filter(n => ['sea', 'river', 'pond'].includes(n.kind)).map(n => n.geometry.footprint);
    const borders = new Map<string, { lines: Point2[][]; strips: MultiPolygon[]; edges: Point2[][]; edgeStrips: MultiPolygon[]; pieces: MultiPolygon[]; open: RoadIndex }>();
    const seen = new Set<string>();
    const streetIds = new Map<string, string>();
    const routeIds = new Map<string, string>();
    const toName: StreetToName[] = [];
    const key = (line: Point2[]) => [line[0], line[line.length - 1]].map(p => `${Math.round(p[0])},${Math.round(p[1])}`).sort().join('|');
    for (const sb of superblocks) {
      const dense = familyOf(attr(sb, 'district.type') as Developed) === 'dense';
      const runs = classifyBoundary(sb.geometry.footprint, (mid, out) => {
        if (roads.at(mid)) return 'A';
        const p: Point2 = [mid[0] + out[0] * PROBE, mid[1] + out[1] * PROBE];
        if (offSite(p) || water.some(w => containsPoint(w, p))) return 'open';
        const sub = find(subs, p);
        if (sub) return sub.id === sb.id ? 'none' : sub.developed ? 'border' : dense ? 'edge' : 'open';
        const d = find(dists, p);
        return d && !d.developed ? 'open' : 'none';
      });
      // No arterial or border anywhere round it (a district the arterials never reached): any road
      // here would join nothing, so it stays one block.
      if (!runs.flat().some(r => r.kind === 'A' || r.kind === 'border' || r.kind === 'edge')) { stats.roadless++; stats.roadlessHa += Math.round(area(sb.geometry.footprint) / 1e4); }
      const open = new RoadIndex();
      for (const line of runsOf(runs, 'open')) open.add({ points: line, category: 'L', half: 0 });
      const lines = runsOf(runs, 'border');
      const strips: MultiPolygon[] = [];
      // Each strip takes only what earlier ones left: cut independently, strips overlapped where
      // they met at a corner (an edge collector beside a border one, most often).
      let claimed: MultiPolygon = [];
      const claim = (strip: MultiPolygon) => {
        const own = claimed.length && strip.length ? difference(strip, claimed) : strip;
        if (area(own) > 0) claimed = union([...claimed, ...own], []);
        return own;
      };
      for (const line of lines) {
        const strip = claim(intersect(sb.geometry.footprint, offsetPolyline(extend(line, s.collectorWidth), half, 'butt')));
        strips.push(strip);
        if (area(strip) > 0) roads.add({ points: line, category: 'C', half });
      }
      const edges: Point2[][] = [], edgeStrips: MultiPolygon[] = [];
      for (const line of runsOf(runs, 'edge')) {
        const strip = claim(intersect(sb.geometry.footprint, offsetPolyline(extend(line, s.collectorWidth), s.collectorWidth, 'butt')));
        if (area(strip) <= 0) continue;
        // Rings keep the interior on their left, so a positive offset moves the centreline inwards.
        const centre = offsetPath(line, half);
        edges.push(centre);
        edgeStrips.push(strip);
        roads.add({ points: centre, category: 'C', half });
      }
      const taken = union([...strips, ...edgeStrips].flat(), []);
      const rest = taken.length ? difference(sb.geometry.footprint, taken) : sb.geometry.footprint;
      // Crumbs where a strip's end meets an arterial at a slant join the strip, not a block.
      const pieces: MultiPolygon[] = [];
      for (const poly of rest) {
        if (area([poly]) < CRUMB && strips.length) strips[0] = union(strips[0], [poly]);
        else if (area([poly]) < CRUMB && edgeStrips.length) edgeStrips[0] = union(edgeStrips[0], [poly]);
        else pieces.push([poly]);
      }
      borders.set(sb.id, { lines, strips, edges, edgeStrips, pieces, open });
    }

    // 2. Divide every sub-district in one queue, each piece by its own sub-district's context, so
    //    streets can carry on from one into the next.
    const junctions = new Junctions();
    const fields = new Map<string, ReturnType<typeof makeField>>();
    const items: Item[] = [];
    // Each sub-district's settings: set on it or above it (Block size for one district), else the site's.
    const own = new Map(superblocks.map(sb => [sb.id, settingsAt(k => attr(sb, k), BLOCKS_NAMES, s) as Settings & BlockSettings]));
    for (const sb of superblocks) {
      const type = attr(sb, 'district.type') as Developed, family = familyOf(type);
      const step = Number(sb.attrs['subdistrict.step']), mine = own.get(sb.id)!;
      const fieldKey = `${family}|${mine.localGrade}`;
      if (!fields.has(fieldKey)) fields.set(fieldKey, makeField(height, family, mine.localGrade / 100, (HARD_GRADE * mine.localGrade) / 100));
      // A block must hold one lot of its district's smallest zone (the lots stage's table).
      const lot = smallestLot(type, step);
      const open = borders.get(sb.id)!.open;
      const ctx: DivideCtx = {
        family, step, s: mine, minBlockArea: lot.area, minDepth: lot.depth, rng, roads, junctions,
        field: fields.get(fieldKey), height, openAt: p => !!open.at(p),
      };
      for (const piece of borders.get(sb.id)!.pieces) items.push({ owner: sb.id, piece, ctx });
    }
    const divided = divideAll(items);
    for (const [k, v] of Object.entries(divided.stats)) stats[k] = (stats[k] ?? 0) + v;

    for (const sb of superblocks) {
      const type = attr(sb, 'district.type') as Developed;
      const border = borders.get(sb.id)!;
      const out = divided.byOwner.get(sb.id) ?? { streets: [], strips: [], blocks: [] };
      stats.subdistricts++;
      // A superblock no cut fits is still a block (one child), so it gets a zone like any other.
      const kids: RegionNode[] = [];
      const node = (name: string, kind: string, footprint: MultiPolygon, attrs: Settings): RegionNode =>
        ({ id: childId(sb.id, name), name, kind, stage: 'blocks', geometry: makeSlab(footprint), attrs, children: [] });
      const count = { collector: 0, local: 0 };
      // Streets are numbered within the sub-district that made them, so those of others keep their ids.
      const mine = `st:${digest(sb.id).slice(0, 6)}`;
      let made = 0;
      const addStreet = (st: Street, strip: MultiPolygon, record: boolean, extra: Settings = {}) => {
        const kind = st.category === 'C' ? 'collector' : 'local';
        // A shared border street keeps the id it was first recorded under.
        const id = record ? `${mine}:${made++}` : streetIds.get(key(st.points)) ?? `${mine}:${made++}`;
        if (record) {
          // A route is named by its first recorded segment.
          let route: string | undefined;
          if (st.route) { route = routeIds.get(st.route) ?? id; routeIds.set(st.route, route); }
          streets.push({ id, points: st.points, category: st.category, width: st.width, ...(route ? { route } : {}) });
          const stem = attr(sb, 'nameStem');
          toName.push({ id, route, category: st.category, points: st.points, type, stem: typeof stem === 'string' && stem ? stem : undefined });
          streetIds.set(key(st.points), id);
        }
        kids.push(node(`${kind}:${count[kind]++}`, kind, strip, { road: id, width: st.width, ...extra }));
      };
      border.lines.forEach((line, i) => {
        // A strip earlier strips took all of (or that missed the footprint) makes no region.
        if (!border.strips[i] || area(border.strips[i]) <= 0) return;
        const k = key(line), first = !seen.has(k);
        seen.add(k);
        if (first) { stats.borderStreets++; stats.collectors++; }
        addStreet({ points: line, category: 'C', width: s.collectorWidth }, border.strips[i], first);
      });
      border.edges.forEach((line, i) => {
        stats.edgeStreets++; stats.collectors++;
        addStreet({ points: line, category: 'C', width: s.collectorWidth }, border.edgeStrips[i], true, { edge: true });
      });
      out.streets.forEach((st, i) => {
        addStreet(st, out.strips[i], true);
        stats[st.category === 'C' ? 'collectors' : 'locals']++;
      });
      if (out.streets.some(st => st.category === 'C')) stats.withCollectors++;
      out.blocks.forEach((b, i) => {
        kids.push(node(`block:${i}`, 'block', b, {}));
      });
      stats.blocks += out.blocks.length;
      children.set(sb.id, kids);
    }
    // Routes for names and addresses: a cut's carried-on segments, plus streets lined up across a
    // junction (crossroad favouritism lines them up, but they were cut separately) or meeting end to
    // end. A route is known by its first recorded segment. Names go as far as they can (the owner,
    // 2026-12-04): a street turning up to 60° across a road, or jogging up to a lot's width (25 m)
    // sideways, or turning a lone corner at any angle, keeps its name.
    const byStreet = new Map(streets.map((st, i) => [st.id, { st, i }]));
    const chained = chainRoutes(streets, { maxTurn: STREET_TURN, maxGap: 2 * arterialHalf + s.localWidth, lateral: STREET_JOG, corners: true, group: id => byStreet.get(id)!.st.route });
    const merged = new Map<string, string>();
    for (const c of chained) if (c.ids.length > 1) {
      const first = c.ids.reduce((a, b) => (byStreet.get(a)!.i <= byStreet.get(b)!.i ? a : b));
      for (const id of c.ids) merged.set(id, first);
    }
    for (const st of streets) { const r = merged.get(st.id); if (r) st.route = r; else delete st.route; }
    for (const t of toName) t.route = merged.get(t.id);
    // Names, one per route, after every street is known (a route crosses sub-districts).
    const names = nameStreets(toName, (tree.data?.roads ?? []).flatMap(r => (r.name ? [r.name] : [])), (x, z) => height.at(x, z), naming);
    const routeOf = new Map(streets.map(st => [st.id, st.route ?? st.id]));
    for (const st of streets) st.name = names.get(st.id);
    for (const kids of children.values()) for (const k of kids) {
      if ((k.kind !== 'collector' && k.kind !== 'local') || typeof k.attrs.road !== 'string') continue;
      const name = names.get(k.attrs.road);
      if (name) { k.attrs.roadName = name; k.attrs.route = routeOf.get(k.attrs.road)!; }
    }
    // What each block faces, now every street is laid and its route known; then its zone, from that.
    const laid = new RoadIndex(), { lines, rankOf } = rankedRoads({ roads: tree.data?.roads, streets }, arterialHalf);
    for (const r of lines) laid.add(r);
    for (const sb of superblocks) for (const block of children.get(sb.id)!) {
      if (block.kind !== 'block') continue;
      block.data = { sides: sidesOf(block.geometry.footprint, laid, rankOf) };
      block.dataStage = { sides: 'blocks' };
      block.attrs = zoned(block, { ...input, kernel }, sb);
      const zone = block.attrs['block.zone'];
      if (zone) stats[`zone:${zone}`] = (stats[`zone:${zone}`] ?? 0) + 1;
      else stats.unzoned++;
      if (zoneCandidates(attr(sb, 'district.type') as Developed, facesOn(block)).restricted) stats.zoneRestricted++;
    }
    stats.ms = Math.round(performance.now() - t0);
    return { children, data: new Map([[tree.id, { streets, blockStats: stats }]]) };
  },
};
