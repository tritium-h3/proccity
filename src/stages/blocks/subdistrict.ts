// The rule for one sub-district: its streets, and the blocks between them (2026-12-28-own-rules-design.md). What it's
// handed is all it knows: its shape, the roads round it, what's open beyond it, where streets may carry on across those
// roads, how the ground slopes, and its settings. Handed the same, it comes out the same, so it's kept.

import { STREET_KINDS } from '../streets/declared.js';
import { heldBy, walk } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode, Settings } from '../../doc/types.js';
import { bounds } from '../../grammar/polygon.js';
import { digest } from '../../pipeline/seeds.js';
import { settingsAt, settingsFrom } from '../settings.js';
import type { StageInput, SubdistrictRule } from '../types.js';
import { areaAt, areaOf, beyond, type Area } from '../subdistricts/borders.js';
import { spacing } from '../subdistricts/rules.js';
import { placeCrossings, type Offer } from './crossings.js';
import { divideAll, HARD_GRADE, type BlockSettings, type DivideCtx, type Divided, type Item } from './divide.js';
import { classifyBoundary, cornersOf, runsOf } from './edges.js';
import { makeField } from './field.js';
import { obb } from './geometry.js';
import { heightRaster, onSlope, type Slope } from './height.js';
import { Junctions } from './junctions.js';
import { BLOCKS_NAMES } from './settings.js';
import { nearStretches, RoadIndex, type RoadLine } from './roads.js';
import { DISTRICT_ZONES, familyOf, smallestLot, type Developed } from './rules.js';
import { lotScale, type Size } from '../lots/rules.js';
import { kernelOf } from '../kernel.js';
import type { CityKernel } from '../types.js';

export interface Handed {
  footprint: MultiPolygon;
  type: Developed;
  step: number;
  settings: BlockSettings;
  /** how much larger than usual the lots declared for it are */
  lots: Size;
  /** the arterials and collectors along it, as far as they run beside it */
  roads: RoadLine[];
  /** the stretches of its outline on open land: water, Undeveloped land, the site's edge */
  open: Point2[][];
  offers: Offer[];
  slope: Slope;
}
/** `counts`: how the cutting went. */
export type Cut = Divided & { counts: Record<string, number> };

/** The roads laid before it's divided: arterials, then the streets along sub-districts' borders. */
export interface BorderStreet { id: string; points: Point2[]; category: 'C'; width: number; route: string; name: string }
export function laidBefore(tree: RegionNode): { arterialHalf: number; along: Map<string, BorderStreet>; lines: RoadLine[] } {
  let arterialHalf = 12.5;
  const along = new Map<string, BorderStreet>();
  walk(tree, n => {
    if (n.kind === 'arterial' && typeof n.attrs.width === 'number') arterialHalf = n.attrs.width / 2;
    if (n.kind === 'collector' && n.stage === 'subdistricts') for (const { road: id, points } of n.data?.along ?? []) if (points && !along.has(id)) along.set(id, { id, points, category: 'C', width: Number(n.attrs.width), route: String(n.attrs.route), name: String(n.attrs.roadName) });
  });
  return { arterialHalf, along, lines: [...(tree.data?.roads ?? []).map((r): RoadLine => ({ points: r.points, category: 'A', half: arterialHalf })), ...[...along.values()].map((st): RoadLine => ({ points: st.points, category: 'C', half: st.width / 2 }))] };
}

/** The sub-districts with streets to lay, in order. */
export const developed = (leaves: RegionNode[]) => leaves.filter(n => n.kind === 'subdistrict' && n.attrs['subdistrict.step'] !== 0).sort((a, b) => a.id.localeCompare(b.id));
export const streetIds = (subdistrict: string) => `st:${digest(subdistrict).slice(0, 6)}`;

/** Its settings, with its blocks as deep and as long as the lots declared for it need, where that isn't declared itself: they
 *  keep their rows, and about as many lots. */
function forLots(n: RegionNode, type: Developed, step: number, s: Settings & BlockSettings, kernel: CityKernel): { settings: BlockSettings; lots: Size } {
  const { lotSize, ...own } = s, says = (name: string) => kernel.declared({ id: n.id, kind: n.kind, footprint: n.geometry.footprint }, name);
  const lots = lotScale(DISTRICT_ZONES[type], type, step, typeof lotSize === 'number' ? lotSize : 1, says), usual = spacing(step, { ...own, blockSize: 1 }), settings: Settings = { ...own };
  // (where a block's size is declared too, that holds, and its lots make do)
  if (says(`subdistrict.block-depth-${step}`) !== undefined) lots.depth = 1;
  if (says(`subdistrict.block-length-${step}`) !== undefined) lots.frontage = 1;
  if (lots.depth !== 1) settings[`depth${step}`] = usual.depth * lots.depth;
  if (lots.frontage !== 1) settings[`length${step}`] = usual.length * lots.frontage;
  return { settings: settings as Settings & BlockSettings, lots };
}

export const subdistrict: SubdistrictRule<Handed, Cut> = {
  hand(input: StageInput) {
    const { tree, leaves, settings, attr } = input, kernel = kernelOf(input);
    const subs = developed(leaves), { lines } = laidBefore(tree), roads = new RoadIndex(), s = settingsFrom(settings, BLOCKS_NAMES) as Settings & BlockSettings;
    for (const l of lines) roads.add(l);
    const site = bounds(tree.geometry.footprint), height = heightRaster(tree, (site.maxX - site.minX) / 500);
    // What's open round each: water, the site's edge, Undeveloped land with no street beside it.
    const lands: { district: (Area & { developed: boolean })[]; subdistrict: (Area & { developed: boolean })[] } = { district: [], subdistrict: [] };
    walk(tree, n => {
      if (n.kind === 'district') lands.district.push({ ...areaOf(n.geometry.footprint), developed: n.attrs['district.type'] !== 'undeveloped' });
      if (n.kind === 'subdistrict') lands.subdistrict.push({ ...areaOf(n.geometry.footprint), developed: n.attrs['subdistrict.step'] !== 0 });
    });
    const offSite = (p: Point2) => p[0] < site.minX || p[0] > site.maxX || p[1] < site.minZ || p[1] > site.maxZ;
    const water = tree.children.filter(n => ['sea', 'river', 'pond'].includes(n.kind)).map(n => areaOf(n.geometry.footprint));
    const corners = cornersOf([...lands.subdistrict, ...lands.district, ...water].map(l => l.fp));
    const openRound = (fp: MultiPolygon) => runsOf(classifyBoundary(fp, (mid, out) => {
      if (roads.at(mid)) return 'road';
      const p = beyond(mid, out);
      if (offSite(p) || areaAt(water, p)) return 'open';
      const land = areaAt(lands.subdistrict, p) ?? areaAt(lands.district, p);
      return land && !land.developed ? 'open' : 'none';
    }, corners), 'open');
    const typeOf = heldBy(tree, 'district', 'district.type');
    const each = subs.map(n => {
      const type = typeOf(n.id) as Developed, step = Number(n.attrs['subdistrict.step']);
      return { id: n.id, footprint: n.geometry.footprint, type, step, ...forLots(n, type, step, settingsAt(k => attr(n, k), BLOCKS_NAMES, s) as Settings & BlockSettings, kernel) };
    });
    const offers = placeCrossings(lines, each.map(x => ({ id: x.id, fp: x.footprint, ...spacing(x.step, x.settings), axis: obb(x.footprint).axis })));
    return new Map(each.map(({ id, ...x }) => [id, { ...x, roads: nearStretches(lines, x.footprint), open: openRound(x.footprint), offers: offers.get(id) ?? [], slope: height.slopeIn(bounds(x.footprint)) }]));
  },

  make({ footprint, type, step, settings: s, lots, roads: lines, open: edges, offers, slope }) {
    const family = familyOf(type), ground = onSlope(slope), roads = new RoadIndex(), open = new RoadIndex(), junctions = new Junctions();
    for (const l of lines) roads.add(l);
    for (const points of edges) open.add({ points, category: 'L', half: 0 });
    for (const o of offers) { const host = roads.at(o.across); if (host) junctions.add(host, o.across); }
    // A block must hold one lot of its district's smallest zone (the lots stage's table).
    const lot = smallestLot(type, step, lots), grade = s.localGrade / 100;
    const ctx: DivideCtx = { family, step, s, minBlockArea: lot.area, minDepth: lot.depth, roads, junctions, offers, field: makeField(ground, family, grade, HARD_GRADE * grade), height: ground, openAt: p => !!open.at(p) };
    const { byOwner, stats } = divideAll(footprint.map((poly): Item => ({ owner: '', piece: [poly], ctx }))), out = byOwner.get('')!;
    const collectors = out.streets.filter(st => st.category === 'C').length;
    return { ...out, counts: { ...stats, subdistricts: 1, blocks: out.blocks.length, collectors, locals: out.streets.length - collectors, withCollectors: Number(collectors > 0) } };
  },

  // (nothing's stored for this: the streets and blocks are in the tree)
  made(tree) {
    const out = new Map<string, Cut>(), laid = new Map((tree.data?.streets ?? []).map(st => [st.id, st]));
    walk(tree, n => {
      if (n.kind !== 'subdistrict' || !n.children.length) return;
      const strips = new Map<string, MultiPolygon>(), blocks: MultiPolygon[] = [], mine = streetIds(n.id);
      for (const c of n.children) {
        if (c.kind === 'block') blocks[Number(c.name.slice(c.name.indexOf(':') + 1))] = c.geometry.footprint;
        else if (STREET_KINDS.has(c.kind)) { let at = 0; for (const { road, polys } of c.data?.along ?? []) { strips.set(road, c.geometry.footprint.slice(at, at + polys)); at += polys; } }
      }
      const streets = Array.from({ length: strips.size }, (_, i) => laid.get(`${mine}:${i}`)!);
      if (streets.some(st => !st)) return;
      out.set(n.id, {
        streets: streets.map(({ points, category, width, cut }) => ({ points, category, width, ...(cut ? { route: cut } : {}) })),
        strips: streets.map(st => strips.get(st.id)!), blocks, counts: n.data?.report?.blocks?.counts ?? {},
      });
    });
    return out;
  },
};
