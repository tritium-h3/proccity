// Blocks: stage 5. Each developed sub-district is divided by collectors, then local roads, by
// recursive cuts running from road to road, into blocks sized by its density step; each block
// gets a zone.
// Design: docs/superpowers/specs/2026-11-25-blocks-design.md (zones: docs/notes/zoningBlocks.md)

import { settingsAt, settingsFrom } from '../settings.js';
import { NAME_FIELD } from '../../naming/fields.js';
import { nameStreets, type StreetToName } from './names.js';
import { placeStems, type ToName } from '../../naming/places.js';
import { chainRoutes } from '../../naming/routes.js';
import { namerFor } from '../../naming/site.js';
import { ancestry, childId, heldBy, walk } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionData, RegionNode, Settings } from '../../doc/types.js';
import { obb } from './geometry.js';
import { area, bounds, centroid } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { TYPE_LABEL, type DistrictType } from '../districts/rules.js';
import type { BlockMade, BlockRule, SettingField, Stage } from '../types.js';
import { LARGE_PARK, STEP_BLOCKS, STEPS } from '../subdistricts/rules.js';
import type { BlockSettings } from './divide.js';
import { heightRaster } from './height.js';
import { laidBefore, streetIds, subdistrict, subdistrictsOf, type Cut, type Handed } from './subdistrict.js';
import { BLOCKS_NAMES, servicesField } from './settings.js';
import { RoadIndex } from './roads.js';
import { builtIn, smallestLot, ZONES, type Special, type Zone } from './rules.js';
import { BANK, setAside, type Plot } from './aside.js';
import { planServices, SERVICES, type Service, serviceSettings, type Place } from './services.js';
import { together } from './together.js';
import { areaAt, areaOf, beyond } from '../subdistricts/borders.js';
import { pieceStream } from '../../levels/decide.js';
import { lotScale } from '../lots/rules.js';
import type { Declared } from '../../levels/types.js';
import { LOT_DEPTH, LOT_FRONTAGE, LOT_SIZE, lotDecisions, lotSettings } from '../lots/settings.js';
import { steering, zoneKeeps } from './keeps.js';
import { rankedRoads } from './rank.js';
import { alongOf, facesOn, sidesOf } from './sides.js';
import { numberSides, type NumberedRoute } from './numbers.js';
import { heightOn, reliefOf } from './relief.js';
import { zoneCandidates } from './zones.js';
import { isSeveral, narrow, none } from '../../levels/decide.js';
import { CATEGORY, joinStreets, roadsOf, STREET_KINDS, streetScope } from '../streets/declared.js';
import { meetsOf } from '../streets/network.js';
import { COLLECTOR_WIDTH } from '../subdistricts/borders.js';
import { STREET_JOG, STREET_TURN } from '../subdistricts/stage.js';

/** Each density step's block depth, length and collector spacing, densest first, grouped per step
 *  (the panel folds each group away). Defaults: `STEP_BLOCKS`. */
function stepFields(): SettingField[] {
  const out: SettingField[] = [];
  for (let k = 9; k >= 0; k--) {
    const types = (Object.keys(STEPS) as DistrictType[]).filter(t => STEPS[t].includes(k)).map(t => TYPE_LABEL[t]);
    const group = `Step ${k} · ${types.join(' / ')}`, d = STEP_BLOCKS[k];
    out.push(
      { key: `subdistrict.block-depth-${k}`, group, label: 'Block depth', type: 'number', min: 30, max: 600, step: 5, default: d.depth, unit: 'm', help: 'Across a block, from street to street, at this density step' },
      { key: `subdistrict.block-length-${k}`, group, label: 'Block length', type: 'number', min: 50, max: 1500, step: 10, default: d.length, unit: 'm', help: 'Along a block, from one cross street to the next, at this density step' },
      { key: `subdistrict.collector-spacing-${k}`, group, label: 'Collector spacing', type: 'number', min: 200, max: 4000, step: 25, default: d.collectors, unit: 'm', help: 'From one collector to the next, at this density step' },
    );
  }
  return out;
}


export type StreetData = NonNullable<RegionData['streets']>[number];

const NONE: Settings = {};
/** Whether a block is a scrap: too small for any lot of its district (what's left where a road weaves along a border), however
 *  small its lots are declared. */
function isScrap(block: RegionNode, type: DistrictType, step: number, says: (name: string) => Declared | undefined): boolean {
  const size = says(LOT_SIZE), by = lotScale(builtIn(type), type, step, typeof size === 'number' ? size : 1, says);
  return area(block.geometry.footprint) < smallestLot(type, step, { frontage: Math.min(1, by.frontage), depth: Math.min(1, by.depth) }).area;
}
/** A block's zone: what its sub-district set it aside for, else one of its district's homes, shops and offices whose lots may
 *  face a road it borders. The user's holds only where its district allows it and it may face the roads there (set on a
 *  sub-district or above, it holds on the blocks that can take it). */
const zone: BlockRule = {
  settles: ['block.zone'],
  reads: ['district.type', 'subdistrict.step', LOT_SIZE, LOT_FRONTAGE, LOT_DEPTH],
  make(block, { attr, kernel }): BlockMade {
    const type = attr('district.type') as DistrictType, step = Number(attr('subdistrict.step')), piece = { id: block.id, kind: 'block', footprint: block.geometry.footprint };
    const sides = block.data?.sides ?? [], other: Special = facesOn(block).length ? 'PK' : 'OS';
    // A scrap is a pocket park (open space, with no road to it), unless the user zones it themselves.
    if (kernel.own(piece)['block.zone'] === undefined && isScrap(block, type, step, name => kernel.declared(piece, name))) return { attrs: { 'block.zone': other }, counts: { scraps: 1 } };
    let { candidates, restricted } = zoneCandidates(type, step, sides, block.data?.aside?.zone);
    // So is one where nothing else may face its roads.
    if (!('values' in candidates) || !candidates.values.some(v => !v.unusual)) ({ candidates, restricted } = zoneCandidates(type, step, sides, other));
    let z = none(candidates) ? null : kernel.decide(piece, 'block.zone', candidates);
    // What's declared on the block itself steers it: a zone that can't keep it is drawn again among those that can. (Not what's
    // declared above: two office stories on a district may only mean where there are offices.)
    const asked = z === null ? [] : steering(kernel.own(piece)), says = (name: string) => kernel.declared(piece, name), zoned = says('block.zone');
    const keeps = (x: unknown) => zoneKeeps(x as Zone, type, step, asked, says);
    if (asked.length && (zoned === undefined || isSeveral(zoned)) && !keeps(z)) {
      const left = zoned === undefined ? candidates : narrow(candidates, zoned), able = 'values' in left ? { values: left.values.filter(x => keeps(x.value)) } : left;
      if (!none(able)) z = kernel.decide(piece, 'block.zone', able);
    }
    return { attrs: z === null ? NONE : { 'block.zone': z }, counts: { [z === null ? 'unzoned' : `zone:${z}`]: 1, ...(restricted ? { zoneRestricted: 1 } : {}) },
      ...(z === null ? { gaveUp: [{ piece: block.id, what: `${attr('district.type')} block`, why: 'no zone of its district may face its roads', handed: { faces: facesOn(block).join('') } }] } : {}) };
  },
};

/** m: how far across its border a sub-district looks for parks */
const ACROSS = 500;
/** where addresses go by distance */
const FAR_OUT = new Set(['rural', 'countryside']);
const WATER = new Set(['sea', 'river', 'pond']);
/** What a sub-district's rule sees of a block when it sets land aside; which of its sides are on water is noted on them. */
/** From how much of its box a block fills (under 80%), and how narrow it is (under 45 m): the worse of the two. */
function awkwardness(fp: MultiPolygon): number {
  const box = obb(fp), of = (v: number, least: number, fine: number) => Math.min(1, Math.max(0, (fine - v) / (fine - least)));
  return Math.max(of(area(fp) / (box.long * box.short || 1), 0.5, 0.8), of(box.short, 20, 45));
}

function plotOf(block: RegionNode, wet: (p: Point2) => boolean): Plot {
  const { sides = [], relief } = block.data ?? {}, fp = block.geometry.footprint, a = area(fp), along = alongOf(sides), on = heightOn(relief), heights = relief ? fp.flat(2).map(p => on(...p)) : [0];
  let all = 0, open = 0, water = 0;
  for (const side of sides) {
    const { from, to, facing } = side, L = Math.hypot(to[0] - from[0], to[1] - from[1]);
    all += L;
    if (facing !== 'open' || !L) continue;
    open += L;
    // (rings keep the interior on their left)
    if (wet(beyond([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], [(to[1] - from[1]) / L, -(to[0] - from[0]) / L]))) { water += L; side.water = true; }
  }
  return { id: block.id, area: a, at: centroid(fp), along, water: water / (all || 1), open: open / (all || 1), awkward: awkwardness(fp), grade: (Math.max(...heights) - Math.min(...heights)) / Math.sqrt(a) };
}

export const blocks: Stage = {
  id: 'blocks',
  title: 'Blocks',
  settings: [
    { key: BLOCKS_NAMES.localWidth, label: 'Local road width', type: 'number', min: 8, max: 20, step: 1, default: 12, unit: 'm', help: 'Including verges' },
    { key: BLOCKS_NAMES.blockSize, label: 'Block size', type: 'number', min: 0.5, max: 2, step: 0.05, default: 1, unit: '×', help: 'Scales every step’s block depth, length and collector spacing' },
    { key: BLOCKS_NAMES.localGrade, label: 'Max grade', type: 'number', min: 4, max: 20, step: 1, default: 10, unit: '%', help: 'For collectors and local roads' },
    ...lotSettings,
    ...serviceSettings,
    ...stepFields(),
  ],
  uses: [COLLECTOR_WIDTH],

  overridable: {
    collector: [NAME_FIELD], local: [NAME_FIELD],
  },
  overrideScope(node, keys) {
    return streetScope(node, keys);
  },

  subdistrict,
  block: zone,
  decisions: [{ key: 'block.zone', label: 'Zone', type: 'choice', options: ZONES.map(z => ({ value: z, label: z })), help: 'What may be built on the block: its density (L, M, H, U) and its uses (R homes, C shops, O offices); or PK a park, CV civic, UT a utility, OS open space, AG farmland' }, ...lotDecisions],

  run(input) {
    // Each sub-district is divided already, by its own rule (`subdistrict.ts`). Here the streets are joined up across
    // them and named, and each block is handed what it faces.
    const { tree, leaves, settings, attr, naming } = input, divided = input.parts as Map<string, { handed: Handed; made: Cut }>;
    const t0 = performance.now();
    const s = settingsFrom(settings, BLOCKS_NAMES) as Settings & BlockSettings;
    const children = new Map<string, RegionNode[]>(), superblocks = subdistrictsOf(leaves);
    const site = bounds(tree.geometry.footprint), height = heightRaster(tree, (site.maxX - site.minX) / 500);
    const { arterialHalf, along } = laidBefore(tree), names0 = new Set([...along.values()].map(st => st.name));
    const streets: StreetData[] = [...along.values()].map(st => ({ ...st }));
    const routeIds = new Map<string, string>();
    const toName: StreetToName[] = [];
    const stats: Record<string, number> = { roadless: 0, roadlessHa: 0 };
    // No road anywhere round one (a district the arterials never reached): any road here would join nothing, so it
    // stays one block.
    for (const { handed: h } of divided.values()) if (!h.roads.length) { stats.roadless++; stats.roadlessHa += Math.round(area(h.footprint) / 1e4); }

    // How the crossings were taken up: by both sides, one or neither.
    const ends = new Set([...divided.values()].flatMap(({ made: d }) => d.streets.flatMap(st => [st.points[0], st.points.at(-1)!].map(p => p.map(Math.round).join()))));
    const used = (p: Point2) => [-1, 0, 1].some(x => [-1, 0, 1].some(z => ends.has([Math.round(p[0]) + x, Math.round(p[1]) + z].join())));
    for (const { handed: { offers } } of divided.values()) for (const o of offers) {
      const kind = o.category === 'C' ? 'Arterial' : o.major ? 'Major' : 'Minor', by = used(o.p) ? (used(o.across) ? 'both' : 'one') : used(o.across) ? 'one' : 'none';
      stats[`${by}${kind}`] = (stats[`${by}${kind}`] ?? 0) + 0.5;
    }

    for (const sb of superblocks) {
      const type = attr(sb, 'district.type') as DistrictType;
      const out = divided.get(sb.id)!.made;
      // A superblock no cut fits is still a block (one child), so it gets a zone like any other.
      const kids: RegionNode[] = [];
      const node = (name: string, kind: string, footprint: MultiPolygon, attrs: Settings): RegionNode =>
        ({ id: childId(sb.id, name), name, kind, stage: 'blocks', geometry: makeSlab(footprint), attrs, children: [] });
      const count = { collector: 0, local: 0 };
      // Streets are numbered within the sub-district that made them, so those of others keep their ids.
      const mine = streetIds(sb.id);
      let made = 0;
      out.streets.forEach((st, i) => {
        const kind = st.category === 'C' ? 'collector' : 'local', id = `${mine}:${made++}`;
        // A route is named by its first recorded segment.
        let route: string | undefined;
        if (st.route) { const cut = `${sb.id}|${st.route}`; route = routeIds.get(cut) ?? id; routeIds.set(cut, route); }
        streets.push({ id, points: st.points, category: st.category, width: st.width, ...(route ? { route, cut: route } : {}) });
        const stem = attr(sb, 'nameStem');
        toName.push({ id, route, category: st.category, points: st.points, type, stem: typeof stem === 'string' && stem ? stem : undefined });
        kids.push(node(`${kind}:${count[kind]++}`, kind, out.strips[i], { road: id, width: st.width }));
      });
      out.blocks.forEach((b, i) => {
        kids.push(node(`block:${i}`, 'block', b, {}));
      });
      children.set(sb.id, kids);
    }
    // Routes for names and addresses: a cut's carried-on segments, plus streets lined up across a
    // junction (crossroad favoritism lines them up, but they were cut separately) or meeting end to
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
    // What each road meets, now every one is laid: kept on the first of its street's pieces.
    const pieces: RegionNode[] = [], homeOf = new Map<string, RegionNode>(), lineOf = new Map([...(tree.data?.roads ?? []), ...streets].map(r => [r.id, r.points])), data = new Map<string, RegionData>();
    walk(tree, n => { if (STREET_KINDS.has(n.kind)) pieces.push(n); });
    for (const kids of children.values()) for (const k of kids) if (STREET_KINDS.has(k.kind)) pieces.push(k);
    for (const n of pieces) for (const id of roadsOf(n)) if (!homeOf.has(id) && (lineOf.get(id)?.length ?? 0) > 1) homeOf.set(id, n);
    for (const m of meetsOf([...homeOf].map(([id, n]) => ({ id, category: CATEGORY[n.kind], width: Number(n.attrs.width), line: lineOf.get(id)! })))) {
      const n = homeOf.get(m.road)!, had = data.get(n.id);
      if (had) had.meets!.push(m); else data.set(n.id, { meets: [m] });
    }
    // What each block faces, now every street is laid and its route known.
    const laid = new RoadIndex(), { lines, rankOf } = rankedRoads({ roads: tree.data?.roads, streets }, arterialHalf);
    for (const r of lines) laid.add(r);
    const water = tree.children.filter(n => WATER.has(n.kind)).map(n => areaOf(n.geometry.footprint));
    const seed = input.seed ?? 0, plotsOf = new Map<string, Plot[]>(), places: Place[] = [];
    for (const sb of superblocks) {
      const plots: Plot[] = [], mine = children.get(sb.id)!.filter(b => b.kind === 'block');
      for (const block of mine) {
        const relief = reliefOf(block.geometry.footprint, ancestry(tree, sb.id).find(n => n.data?.ground)?.data?.ground);
        block.data = { sides: sidesOf(block.geometry.footprint, laid, rankOf), ...(relief ? { relief } : {}) };
        block.dataStage = { sides: 'blocks', ...(relief ? { relief: 'blocks' } : {}) };
        plots.push(plotOf(block, p => !!areaAt(water, p)));
      }
      plotsOf.set(sb.id, plots);
      const type = attr(sb, 'district.type') as DistrictType, step = Number(sb.attrs['subdistrict.step']);
      for (const p of plots) places.push({ id: p.id, sub: sb.id, at: p.at, ha: p.area / 1e4, type, step, major: p.along.A + p.along.C > 0, able: p.water < BANK && p.along.A + p.along.C + p.along.L > 0, awkward: p.awkward });
    }
    const kinds = Object.keys(SERVICES) as Service[], perOf = new Map(superblocks.map(sb => {
      const own = settingsAt(k => attr(sb, k), BLOCKS_NAMES, s);
      return [sb.id, Object.fromEntries(kinds.map(x => [x, Number(own[servicesField(x)])])) as Record<Service, number>];
    }));
    // The city says which services each sub-district has; then each sets land aside, for those and for its parks.
    const wanted = planServices(places, (x, sub) => perOf.get(sub)![x], (id, what) => pieceStream(seed, id, what)());
    // One after another, in an order of their own: each knows the parks and shores of those settled before it, so no two put theirs side by side.
    const greens: Point2[] = [], order = new Map(superblocks.map(sb => [sb.id, pieceStream(seed, sb.id, 'parks in turn')()]));
    for (const sb of [...superblocks].sort((a, b) => order.get(a.id)! - order.get(b.id)!)) {
      const box = bounds(sb.geometry.footprint), near = greens.filter(([x, z]) => x > box.minX - ACROSS && x < box.maxX + ACROSS && z > box.minZ - ACROSS && z < box.maxZ + ACROSS), largePark = Number(sb.attrs[LARGE_PARK] ?? 0) * 1e4;
      const walkTo = sb.attrs['subdistrict.park-walk'];
      const aside = setAside(attr(sb, 'district.type') as DistrictType, Number(sb.attrs['subdistrict.step']), plotsOf.get(sb.id)!, pieceStream(seed, sb.id, 'aside'),
        { services: wanted.get(sb.id), greens: near, ...(largePark ? { largePark } : {}), ...(walkTo === undefined ? {} : { parkWalk: Number(walkTo) }) });
      for (const block of children.get(sb.id)!) { const z = aside.get(block.id); if (z) { block.data!.aside = z; block.dataStage!.aside = 'blocks'; } }
      for (const p of plotsOf.get(sb.id)!) if (aside.get(p.id)?.zone === 'PK' || (p.water >= BANK && aside.get(p.id)?.zone === 'OS')) greens.push(p.at);
    }
    // Their numbers, each street counted out from the main center: a country road's by distance.
    const counted = new Map<string, NumberedRoute>(), land = new Map<string, { all: number; rural: number }>(), typeOf = heldBy(tree, 'district', 'district.type');
    const strip = (n: RegionNode, under: string) => { const k = String(n.attrs.route), l = land.get(k) ?? { all: 0, rural: 0 }, a = area(n.geometry.footprint); l.all += a; if (FAR_OUT.has(String(typeOf(under)))) l.rural += a; land.set(k, l); };
    let center: Point2 = [0, 0];
    walk(tree, n => { if (n.kind === 'arterial' || n.kind === 'collector') strip(n, n.id); if (n.kind === 'district' && n.attrs.anchor === 'main') center = centroid(n.geometry.footprint); });
    for (const [under, kids] of children) for (const k of kids) if (k.kind === 'collector' || k.kind === 'local') strip(k, under);
    for (const r of lines) if (r.name && r.id) {
      const had = counted.get(r.id), l = land.get(r.id);
      if (had) had.segments.push(r.points); else counted.set(r.id, { id: r.id, name: r.name, segments: [r.points], half: r.half, rural: !!l && l.rural > 0.5 * l.all });
    }
    numberSides(superblocks.flatMap(sb => children.get(sb.id)!.flatMap(b => (b.kind === 'block' ? [b.data!.sides!] : []))), counted, center);
    // What each place is called after: large parks first, then by id. A sub-district's open land is one place where only streets part it.
    const toCall: ToName[] = [], calls = new Map<string, RegionData[]>();
    const openLand = new Map(superblocks.flatMap(sb => [...together(children.get(sb.id)!.filter(b => b.data?.aside?.zone === 'OS').map(b => ({ id: b.id, fp: b.geometry.footprint })))]));
    for (const sb of superblocks) for (const block of children.get(sb.id)!) {
      const aside = block.data?.aside;
      if (!aside || aside.zone === 'AG') continue;
      const key = openLand.get(block.id) ?? block.id, had = calls.get(key);
      if (had) { had.push(block.data!); continue; }
      calls.set(key, [block.data!]);
      const roads = (block.data!.sides ?? []).flatMap(d => d.street ?? []), district = attr(sb, 'districtName');
      toCall.push({ key, kind: aside.zone, ...(aside.zone === 'PK' ? { large: aside.use === 'park' } : aside.use ? { use: aside.use } : {}), ...(typeof district === 'string' ? { district } : {}), streets: [...new Set(roads)] });
    }
    const districts: string[] = [];
    walk(tree, n => { if (typeof n.attrs.districtName === 'string') districts.push(n.attrs.districtName); });
    toCall.sort((a, b) => Number(!!b.large) - Number(!!a.large) || (a.key < b.key ? -1 : 1));
    for (const [key, stem] of placeStems(toCall, namerFor(naming), districts)) for (const d of calls.get(key)!) d.aside!.stem = stem;
    stats.ms = Math.round(performance.now() - t0);
    return { children, data: data.set(tree.id, { streets, blockStats: stats }) };
  },
};
