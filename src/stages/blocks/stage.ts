// Blocks: stage 5. Each developed sub-district is divided by collectors, then local roads, by
// recursive cuts running from road to road, into blocks sized by its density step; each block
// gets a zone.
// Design: docs/superpowers/specs/2026-11-25-blocks-design.md (zones: docs/notes/zoningBlocks.md)

import { settingsAt, settingsFrom, type Names } from '../settings.js';
import { NAME_FIELD } from '../../naming/fields.js';
import { nameStreets, type StreetToName } from './names.js';
import { chainRoutes } from '../../naming/routes.js';
import { ancestry, childId, heldBy, walk } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode, Settings } from '../../doc/types.js';
import { area, bounds, centroid, containsPoint } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { TYPE_LABEL } from '../districts/rules.js';
import { digest } from '../../pipeline/seeds.js';
import type { SettingField, Stage, StageInput } from '../types.js';
import { STEP_BLOCKS, STEPS } from '../subdistricts/rules.js';
import { divideAll, HARD_GRADE, targets, type BlockSettings, type DivideCtx, type Divided, type Item } from './divide.js';
import { Junctions } from './junctions.js';
import { placeCrossings } from './crossings.js';
import { classifyBoundary, runsOf } from './edges.js';
import { makeField } from './field.js';
import { heightRaster } from './height.js';
import { obb } from './geometry.js';
import { RoadIndex } from './roads.js';
import { familyOf, smallestLot, ZONES, type Developed } from './rules.js';
import { rankedRoads } from './rank.js';
import { facesOn, sidesOf } from './sides.js';
import { numberSides, type NumberedRoute } from './numbers.js';
import { reliefOf } from './relief.js';
import { zoneCandidates } from './zones.js';
import { kernelOf } from '../kernel.js';
import { none } from '../../levels/decide.js';
import { joinStreets, streetScope } from '../streets/declared.js';
import { areaAt, areaOf, beyond, COLLECTOR_WIDTH, type Area } from '../subdistricts/borders.js';
import { STREET_JOG, STREET_TURN } from '../subdistricts/stage.js';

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
    { key: BLOCKS_NAMES.localWidth, label: 'Local road width', type: 'number', min: 8, max: 20, step: 1, default: 12, unit: 'm', help: 'Including verges' },
    { key: BLOCKS_NAMES.blockSize, label: 'Block size', type: 'number', min: 0.5, max: 2, step: 0.05, default: 1, unit: '×', help: 'Scales every step’s block depth, length and collector spacing' },
    { key: BLOCKS_NAMES.localGrade, label: 'Max grade', type: 'number', min: 4, max: 20, step: 1, default: 10, unit: '%', help: 'For collectors and local roads' },
    ...stepFields(),
  ],
  uses: [COLLECTOR_WIDTH],

  overridable: {
    collector: [NAME_FIELD], local: [NAME_FIELD],
  },
  overrideScope(node, keys) {
    return streetScope(node, keys);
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
    const routeIds = new Map<string, string>();
    const toName: StreetToName[] = [];
    const stats: Record<string, number> = { subdistricts: 0, blocks: 0, collectors: 0, locals: 0, withCollectors: 0, unzoned: 0, zoneRestricted: 0, roadless: 0, roadlessHa: 0 };
    const superblocks = leaves
      .filter(n => n.kind === 'subdistrict' && n.attrs['subdistrict.step'] !== 0)
      .sort((a, b) => a.id.localeCompare(b.id));

    // 1. The streets along the borders are laid already. What's open round each sub-district: water, the site's edge,
    //    Undeveloped land with no street beside it.
    const along = new Map<string, StreetData>(), names0 = new Set<string>();
    walk(tree, n => {
      if (n.kind !== 'collector') return;
      const route = String(n.attrs.route), name = String(n.attrs.roadName);
      for (const { road: id, points } of n.data?.along ?? []) if (points && !along.has(id)) along.set(id, { id, points, category: 'C', width: Number(n.attrs.width), route, name });
      names0.add(name);
    });
    for (const st of along.values()) { streets.push({ ...st }); roads.add({ points: st.points, category: 'C', half: st.width / 2 }); }
    const dists: (Area & { developed: boolean })[] = [], subs: (Area & { developed: boolean })[] = [];
    walk(tree, n => {
      if (n.kind === 'district') dists.push({ ...areaOf(n.geometry.footprint), developed: n.attrs['district.type'] !== 'undeveloped' });
      if (n.kind === 'subdistrict') subs.push({ ...areaOf(n.geometry.footprint), developed: n.attrs['subdistrict.step'] !== 0 });
    });
    const site = bounds(tree.geometry.footprint);
    const offSite = (p: Point2) => p[0] < site.minX || p[0] > site.maxX || p[1] < site.minZ || p[1] > site.maxZ;
    const water = tree.children.filter(n => ['sea', 'river', 'pond'].includes(n.kind)).map(n => n.geometry.footprint);
    const openRound = new Map<string, RoadIndex>();
    for (const sb of superblocks) {
      const runs = classifyBoundary(sb.geometry.footprint, (mid, out) => {
        if (roads.at(mid)) return 'road';
        const p = beyond(mid, out);
        if (offSite(p) || water.some(w => containsPoint(w, p))) return 'open';
        const land = areaAt(subs, p) ?? areaAt(dists, p);
        return land && !land.developed ? 'open' : 'none';
      });
      // No road anywhere round it (a district the arterials never reached): any road here would join
      // nothing, so it stays one block.
      if (!runs.flat().some(r => r.kind === 'road')) { stats.roadless++; stats.roadlessHa += Math.round(area(sb.geometry.footprint) / 1e4); }
      const open = new RoadIndex();
      for (const line of runsOf(runs, 'open')) open.add({ points: line, category: 'L', half: 0 });
      openRound.set(sb.id, open);
    }

    // 2. Place the crossings on the roads between sub-districts, then divide each on its own, handed those along it: what
    //    one does never depends on the next.
    const fields = new Map<string, ReturnType<typeof makeField>>();
    const plans: { sb: RegionNode; ctx: DivideCtx }[] = [];
    // Each sub-district's settings: set on it or above it (Block size for one district), else the site's.
    const own = new Map(superblocks.map(sb => [sb.id, settingsAt(k => attr(sb, k), BLOCKS_NAMES, s) as Settings & BlockSettings]));
    for (const sb of superblocks) {
      const type = attr(sb, 'district.type') as Developed, family = familyOf(type);
      const step = Number(sb.attrs['subdistrict.step']), mine = own.get(sb.id)!;
      const fieldKey = `${family}|${mine.localGrade}`;
      if (!fields.has(fieldKey)) fields.set(fieldKey, makeField(height, family, mine.localGrade / 100, (HARD_GRADE * mine.localGrade) / 100));
      // A block must hold one lot of its district's smallest zone (the lots stage's table).
      const lot = smallestLot(type, step);
      const open = openRound.get(sb.id)!;
      const ctx: DivideCtx = {
        family, step, s: mine, minBlockArea: lot.area, minDepth: lot.depth, rng, roads, junctions: new Junctions(),
        field: fields.get(fieldKey), height, openAt: p => !!open.at(p),
      };
      plans.push({ sb, ctx });
    }
    const between = [...(tree.data?.roads ?? []).map(r => ({ points: r.points, half: arterialHalf, category: 'A' as const })), ...[...along.values()].map(st => ({ points: st.points, half: st.width / 2, category: 'C' as const }))];
    const offers = placeCrossings(between, plans.map(({ sb, ctx }) => { const t = targets(ctx); return { id: sb.id, fp: sb.geometry.footprint, depth: t.depth, length: t.length, collectors: t.collectors, axis: obb(sb.geometry.footprint).axis }; }));
    const divided = new Map<string, Divided>();
    for (const { sb, ctx } of plans) {
      ctx.offers = offers.get(sb.id) ?? [];
      for (const o of ctx.offers) { const host = roads.at(o.across); if (host) ctx.junctions.add(host, o.across); }
      const out = divideAll(sb.geometry.footprint.map((poly): Item => ({ owner: sb.id, piece: [poly], ctx })));
      divided.set(sb.id, out.byOwner.get(sb.id)!);
      for (const [k, v] of Object.entries(out.stats)) stats[k] = (stats[k] ?? 0) + v;
    }

    // How the crossings were taken up: by both sides, one or neither.
    const ends = new Set([...divided.values()].flatMap(d => d.streets.flatMap(st => [st.points[0], st.points.at(-1)!].map(p => p.map(Math.round).join()))));
    const used = (p: Point2) => [-1, 0, 1].some(x => [-1, 0, 1].some(z => ends.has([Math.round(p[0]) + x, Math.round(p[1]) + z].join())));
    for (const l of offers.values()) for (const o of l) {
      const kind = o.category === 'C' ? 'Arterial' : o.major ? 'Major' : 'Minor', by = used(o.p) ? (used(o.across) ? 'both' : 'one') : used(o.across) ? 'one' : 'none';
      stats[`${by}${kind}`] = (stats[`${by}${kind}`] ?? 0) + 0.5;
    }

    for (const sb of superblocks) {
      const type = attr(sb, 'district.type') as Developed;
      const out = divided.get(sb.id) ?? { streets: [], strips: [], blocks: [] };
      stats.subdistricts++;
      // A superblock no cut fits is still a block (one child), so it gets a zone like any other.
      const kids: RegionNode[] = [];
      const node = (name: string, kind: string, footprint: MultiPolygon, attrs: Settings): RegionNode =>
        ({ id: childId(sb.id, name), name, kind, stage: 'blocks', geometry: makeSlab(footprint), attrs, children: [] });
      const count = { collector: 0, local: 0 };
      // Streets are numbered within the sub-district that made them, so those of others keep their ids.
      const mine = `st:${digest(sb.id).slice(0, 6)}`;
      let made = 0;
      out.streets.forEach((st, i) => {
        const kind = st.category === 'C' ? 'collector' : 'local', id = `${mine}:${made++}`;
        // A route is named by its first recorded segment.
        let route: string | undefined;
        if (st.route) { route = routeIds.get(st.route) ?? id; routeIds.set(st.route, route); }
        streets.push({ id, points: st.points, category: st.category, width: st.width, ...(route ? { route } : {}) });
        const stem = attr(sb, 'nameStem');
        toName.push({ id, route, category: st.category, points: st.points, type, stem: typeof stem === 'string' && stem ? stem : undefined });
        kids.push(node(`${kind}:${count[kind]++}`, kind, out.strips[i], { road: id, width: st.width }));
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
    // (one along a border has its name already, and a street lined up with it takes that)
    const merged = new Map<string, string>();
    for (const c of chained) if (c.ids.length > 1) {
      const first = c.ids.reduce((a, b) => (byStreet.get(a)!.i <= byStreet.get(b)!.i ? a : b)), route = along.get(first)?.route ?? first;
      for (const id of c.ids) if (!along.has(id)) merged.set(id, route);
    }
    for (const st of streets) if (!along.has(st.id)) { const r = merged.get(st.id); if (r) st.route = r; else delete st.route; }
    for (const t of toName) t.route = merged.get(t.id);
    const known = new Map([...along.values()].map(st => [st.route!, st.name!]));
    // Names, one per route, after every street is known (a route crosses sub-districts).
    const names = nameStreets(toName.filter(t => !known.has(t.route ?? t.id)), [...(tree.data?.roads ?? []).flatMap(r => (r.name ? [r.name] : [])), ...names0], (x, z) => height.at(x, z), naming);
    const routeOf = new Map(streets.map(st => [st.id, st.route ?? st.id]));
    for (const st of streets) st.name = known.get(st.route ?? st.id) ?? names.get(st.id);
    const nameOf = new Map(streets.map(st => [st.id, st.name]));
    for (const kids of children.values()) for (const k of kids) {
      if ((k.kind !== 'collector' && k.kind !== 'local') || typeof k.attrs.road !== 'string') continue;
      const name = nameOf.get(k.attrs.road);
      k.attrs.route = routeOf.get(k.attrs.road)!;
      if (name) k.attrs.roadName = name;
    }
    for (const [parent, kids] of children) children.set(parent, joinStreets(parent, kids));
    // What each block faces, now every street is laid and its route known; then its zone, from that.
    const laid = new RoadIndex(), { lines, rankOf } = rankedRoads({ roads: tree.data?.roads, streets }, arterialHalf);
    for (const r of lines) laid.add(r);
    for (const sb of superblocks) for (const block of children.get(sb.id)!) {
      if (block.kind !== 'block') continue;
      const relief = reliefOf(block.geometry.footprint, ancestry(tree, sb.id).find(n => n.data?.ground)?.data?.ground);
      block.data = { sides: sidesOf(block.geometry.footprint, laid, rankOf), ...(relief ? { relief } : {}) };
      block.dataStage = { sides: 'blocks', ...(relief ? { relief: 'blocks' } : {}) };
      block.attrs = zoned(block, { ...input, kernel }, sb);
      const zone = block.attrs['block.zone'];
      if (zone) stats[`zone:${zone}`] = (stats[`zone:${zone}`] ?? 0) + 1;
      else stats.unzoned++;
      if (zoneCandidates(attr(sb, 'district.type') as Developed, facesOn(block)).restricted) stats.zoneRestricted++;
    }
    // Their numbers, each street counted out from the main center: a country road's by distance.
    const counted = new Map<string, NumberedRoute>(), land = new Map<string, { all: number; rural: number }>(), typeOf = heldBy(tree, 'district', 'district.type');
    const strip = (n: RegionNode, under: string) => { const k = String(n.attrs.route), l = land.get(k) ?? { all: 0, rural: 0 }, a = area(n.geometry.footprint); l.all += a; if (typeOf(under) === 'rural') l.rural += a; land.set(k, l); };
    let center: Point2 = [0, 0];
    walk(tree, n => { if (n.kind === 'arterial' || n.kind === 'collector') strip(n, n.id); if (n.kind === 'district' && n.attrs.anchor === 'main') center = centroid(n.geometry.footprint); });
    for (const [under, kids] of children) for (const k of kids) if (k.kind === 'collector' || k.kind === 'local') strip(k, under);
    for (const r of lines) if (r.name && r.id) {
      const had = counted.get(r.id), l = land.get(r.id);
      if (had) had.segments.push(r.points); else counted.set(r.id, { id: r.id, name: r.name, segments: [r.points], half: r.half, rural: !!l && l.rural > 0.5 * l.all });
    }
    numberSides(superblocks.flatMap(sb => children.get(sb.id)!.flatMap(b => (b.kind === 'block' ? [b.data!.sides!] : []))), counted, center);
    stats.ms = Math.round(performance.now() - t0);
    return { children, data: new Map([[tree.id, { streets, blockStats: stats }]]) };
  },
};
