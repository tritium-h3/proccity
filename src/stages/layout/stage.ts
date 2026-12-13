// Lot layout: stage 7 (2026-12-06-structures-catalog-design.md). Every zoned lot is laid out by the
// grammar's `layout` level: its building footprints, yards and gardens, drives, paths, parking and
// fences become the lot's children. The block's decisions (a row's party walls, setback, depth and
// height) and anything else named `layout.value` above the lot reach it as decisions made above; a
// vacant lot mandates `lot.empty`. Each lot draws from its own stream, so a layout is local to its
// lot. Buildings are drawn as massing boxes until the buildings stage: a building's region is its
// footprint, open to the sky, with its box's height as an attribute (the column above belongs to it).

import { childId, walk } from '../../doc/tree.js';
import type { MultiPolygon, RegionData, RegionNode, Settings } from '../../doc/types.js';
import { difference, intersect, offsetPolygons, union } from '../../grammar/clipper.js';
import { area } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { derive, Refusal, type DerivationNode } from '../../levels/derive.js';
import { checkConvexFootprint } from '../../levels/footprint.js';
import { lotFromCity } from '../../levels/fromCity.js';
import { givenFrom } from '../../levels/given.js';
import { GROUND_LEVELS } from '../../levels/layout.js';
import { partsOf } from '../../levels/shape.js';
import type { Decisions, P2, Shape } from '../../levels/types.js';
import { blockStream } from '../blocks/layout.js';
import type { Stage } from '../types.js';

/** the volume a layout may fill: above any building's height range */
const VOLUME = 200;
/** pieces narrower than this (m²) are folded into the yard */
const CRUMB = 0.05;

/** What a layout made, in the city's coordinates: building footprints, and the rest by kind. */
export interface Laid {
  /** each with its shape as the layout made it, in the lot's own frame (`origin` is its zero): what it
   *  faces and how far, and its doors, for the buildings stage */
  buildings: { footprint: MultiPolygon; height: number; role: string; shape: Shape }[];
  origin: P2;
  barriers: MultiPolygon;
  ground: Record<string, MultiPolygon>;
  decisions: Decisions;
}

/** A level's pieces as city polygons: footprint order runs the other way, so rings are reversed. */
const toCity = (polys: P2[][], origin: P2): MultiPolygon => polys.map(p => [p.map(([x, z]) => [x + origin[0], z + origin[1]] as [number, number]).reverse()]);

/** Lays out one lot, drawing from its own stream, or rebuilding from its stored decisions: null if
 *  the lot gives the grammar nothing to work with. */
export function layLot(lot: RegionNode, ancestry: RegionNode[], seed: number, stored?: Decisions): Laid | null {
  const ring = lot.geometry.footprint[0]?.[0];
  if (!ring) return null;
  const input = lotFromCity(ring as P2[], String(lot.attrs.edges ?? ''), lot.attrs.front as string | undefined);
  if (!input || checkConvexFootprint(input.footprint)) return null;
  // The block's zone (`block.zone`) and anything else made above come down through `givenFrom`.
  const given: Decisions = givenFrom([...ancestry, lot]);
  if (input.front !== undefined) given['layout.front'] = input.front;
  const r = derive('lot', { footprint: input.footprint, context: input.context, height: VOLUME, plinth: 0, given, ...(stored ? { decisions: stored } : { rng: blockStream(seed, lot.id) }) });
  const out: Laid = { buildings: [], barriers: [], ground: {}, decisions: r.decisions, origin: input.origin };
  const barriers: P2[][] = [], ground: Record<string, P2[][]> = {};
  const visit = (n: DerivationNode) => {
    if (n.rule === 'massing') {
      out.buildings.push({ footprint: toCity(partsOf(n.shape).map(p => p.poly), input.origin), height: n.shape.high, role: String(n.attrs['layout.role'] ?? 'main'), shape: n.shape });
      return;
    }
    if (n.rule === 'barrier') { barriers.push(...partsOf(n.shape).map(p => p.poly)); return; }
    if ((GROUND_LEVELS as readonly string[]).includes(n.rule)) { (ground[n.rule] ??= []).push(...partsOf(n.shape).map(p => p.poly)); return; }
    for (const c of n.children) visit(c);
  };
  for (const n of r.tree.children) visit(n);
  out.barriers = toCity(barriers, input.origin);
  for (const [k, v] of Object.entries(ground)) out.ground[k] = toCity(v, input.origin);
  return out;
}

/** The lot's children: each piece clipped to the lot and to what came before it, so they partition
 *  it exactly; the yard takes what's left (a concave lot's other parts, straightened corners). */
export function piecesOf(lot: RegionNode, laid: Laid | null): RegionNode[] {
  const fp = lot.geometry.footprint;
  let left: MultiPolygon = fp;
  const out: RegionNode[] = [];
  const add = (name: string, kind: string, piece: MultiPolygon, attrs: Settings = {}) => {
    // slivers left by clipping (a piece's edge against its neighbor's) stay with the yard
    const own = intersect(union(piece, []), left).filter(p => area([p]) >= CRUMB);
    if (!own.length) return;
    left = difference(left, own);
    out.push({ id: childId(lot.id, name), name, kind, stage: 'layout', geometry: makeSlab(own), attrs, children: [] });
  };
  if (laid) {
    laid.buildings.forEach((b, i) => add(`building:${i}`, 'building', b.footprint, { height: b.height, role: b.role }));
    add('barrier', 'barrier', laid.barriers, { height: 2.2 });
    for (const kind of ['parking', 'drive', 'path', 'garden', 'plaza'] as const) if (laid.ground[kind]) add(kind, kind, laid.ground[kind]);
  }
  // Slivers of what's left, narrower than 0.9 m (the layout straightens a lot's corners under 3°, so its
  // edge can run a little inside a gently bending street), join the ground piece beside them: parking
  // and drives meet the street. Only where there are any (the offsets cost time).
  if (out.some(o => o.kind === 'parking' || o.kind === 'drive')) {
    const thin = difference(left, offsetPolygons(offsetPolygons(left, -0.45), 0.45));
    for (const poly of thin) {
      const size = area([poly]);
      if (size < CRUMB) continue;
      const grown = offsetPolygons([poly], 0.05);
      let best: RegionNode | null = null, most = 1e-4;
      for (const o of out) if (o.kind !== 'building' && o.kind !== 'barrier') { const a = area(intersect(grown, o.geometry.footprint)); if (a > most) { best = o; most = a; } }
      if (!best) continue;
      // Clipping a sliver that touches a hole can lose the hole: keep the merge only if the areas add up.
      const rest = difference(left, [poly]), joined = union(best.geometry.footprint, [poly]);
      // (millimeter rounding along a long sliver's edges is allowed for; a lost hole is a whole piece)
      const tol = Math.max(0.05, 0.005 * size);
      if (Math.abs(area(left) - size - area(rest)) > tol || Math.abs(area(best.geometry.footprint) + size - area(joined)) > tol) continue;
      best.geometry = makeSlab(joined); left = rest;
    }
  }
  if (area(left) >= CRUMB || !out.length) out.push({ id: childId(lot.id, 'yard'), name: 'yard', kind: 'yard', stage: 'layout', geometry: makeSlab(left), attrs: {}, children: [] });
  else if (area(left) > 0) {
    // A crumb too small to be a yard joins the biggest piece, so nothing is left uncovered.
    const big = out.reduce((a, b) => (area(b.geometry.footprint) > area(a.geometry.footprint) ? b : a));
    big.geometry = makeSlab(union(big.geometry.footprint, left));
  }
  return out;
}

export const layout: Stage = {
  id: 'layout',
  title: 'Lot layout',
  settings: [],

  run({ tree, leaves, rng }) {
    const t0 = performance.now();
    const seed = Math.floor(rng() * 2 ** 32);
    const parent = new Map<string, RegionNode>();
    walk(tree, n => { for (const c of n.children) parent.set(c.id, n); });
    const ancestry = (n: RegionNode) => { const out: RegionNode[] = []; for (let p = parent.get(n.id); p; p = parent.get(p.id)) out.unshift(p); return out; };
    const children = new Map<string, RegionNode[]>(), data = new Map<string, RegionData>();
    const stats: Record<string, number> = { lots: 0, built: 0, empty: 0, vacant: 0, unusable: 0, buildings: 0, threw: 0 };
    for (const lot of leaves.filter(n => n.kind === 'lot').sort((a, b) => a.id.localeCompare(b.id))) {
      const block = parent.get(lot.id), zone = block?.attrs['block.zone'];
      if (typeof zone !== 'string') continue;
      stats.lots++;
      let laid: Laid | null = null;
      try { laid = layLot(lot, ancestry(lot), seed); }
      catch (e) { if (!(e instanceof Refusal) && !(e instanceof Error && /derivation|gave up/.test(e.message))) throw e; stats.threw++; }
      if (!laid) stats.unusable++;
      else {
        data.set(lot.id, { layout: laid.decisions });
        if (lot.attrs['lot.empty'] === 'yes') stats.vacant++;
        else if (laid.decisions['lot.empty'] === 'yes') { stats.empty++; stats[`empty:${zone}`] = (stats[`empty:${zone}`] ?? 0) + 1; }
        else stats.built++;
        stats.buildings += laid.buildings.length;
      }
      children.set(lot.id, piecesOf(lot, laid));
    }
    stats.ms = Math.round(performance.now() - t0);
    data.set(tree.id, { layoutStats: stats });
    return { children, data };
  },
};
