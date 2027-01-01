// The roads inside each district, joining its gateways in pairs, to its center or to the nearest road.

import type { Point2, RegionNode } from '../../doc/types.js';
import { footOn, lengthOf, pointAt, slice, toSegment } from '../../grammar/line.js';
import { cellOf, centerOf, remarkRoads } from './grid.js';
import { pairGateways } from './inside.js';
import { junctions } from './loops.js';
import { samples } from './checks.js';
import type { Land } from './land.js';
import type { Cand } from './candidates.js';
import type { Gates } from './gates.js';
import type { Network, Road } from './network.js';
import { type District, districtAt, STUB } from './district.js';

// A through road this many times longer than the straight line between its gateways has detoured
// to arrive square; a route arriving at an angle is tried instead.
const DETOUR = 2;

export const BORDER_ROADS = 'district.border-roads';

type Pairing = ReturnType<typeof pairGateways>;
interface Counts { through: number; borderRoads: number; directs: number; tees: number; stars: number; askew: number; merged: number; unreachable: number }

/** Perimeter neighbors joined along the border. */
function layBorders(land: Land, net: Network, d: District, pr: Pairing, counts: Counts) {
  const { s } = land;
  const { lay, overlap, uncovered } = net;
  const { req, borderBetween, markUsed } = d;
  for (const [i, j] of pr.border) {
    const line = borderBetween(i, j), o = overlap(line);
    // Mostly on a road already: lay only the stretches that aren't. Skipping it whole left a
    // gateway with a dead end where the neighbor's border road stopped 300 m short of it.
    if (o.share > 0.5) {
      for (const gap of uncovered(line)) { lay(gap, false, req(i) || req(j), 'border', false); counts.borderRoads++; }
      markUsed(i, j);
      continue;
    }
    // Partly on a road already (the neighbor's border road, or a through road along this
    // border): route it across the district instead.
    if (o.meters > s.usableWidth) { pr.through.push([i, j]); continue; }
    lay(line, false, req(i) || req(j), 'border', false);
    markUsed(i, j);
    counts.borderRoads++;
  }
}

/** A through road meeting a neighbor's road head-on at a gateway, but running beside it on the way there (both districts' other gateways
 *  lay the same way, so each ran along its side of the border for a kilometer or more): joins the neighbor's road where they come close
 *  instead, and cuts its stretch beyond the junction (it only led to the gateway). The owner doesn't want two arterials running parallel.
 *  Checked at both ends of the road. */
function mergeParallel(land: Land, net: Network, d: District, own: Road[], line: Point2[], i: number, j: number): boolean {
  const { s, g } = land;
  const { roads, lay, joinTo } = net;
  const { gateInfo, isExit, req, routeBetween } = d;
  const ends = ([[i, j], [j, i]] as const).map(([from, to]) => {
    const G = gateInfo[to].at;
    const atG = (p: Point2) => Math.hypot(p[0] - G[0], p[1] - G[1]) < 2 * s.roadWidth;
    const R = roads.find(r => r.how !== 'bridge' && !own.includes(r) && (atG(r.points[0]) || atG(r.points[r.points.length - 1])));
    if (!R || isExit(from) || isExit(to)) return null;
    // The run beside R (within two Usable widths: 370 m apart still read as parallel to the
    // owner), walking back from G past the stubs (both roads must converge there).
    const ours = to === j ? line : [...line].reverse();
    const L = lengthOf(ours), step = 25;
    let run = 0, best = 0;
    for (let d = (2 * STUB) * g.cell; d < L; d += step) {
      if (footOn(R.points, pointAt(ours, L - d)).d < 2 * s.usableWidth) { run += step; best = Math.max(best, run); } else run = 0;
    }
    return best > s.usableWidth ? { from, G, atG, R, best } : null;
  }).filter(e => e !== null).sort((a, b) => b.best - a.best);
  // A road can merge at one end only (it starts from a gateway): the longer run beside goes
  // first. Merging whichever end came first left a 1.7 km run at the other.
  for (const { from, G, atG, R } of ends) {
    // R's tail: from its last junction to G. Only that stretch may be cut.
    const rEnd = atG(R.points[R.points.length - 1]);
    const rLine = rEnd ? R.points : [...R.points].reverse();
    const rL = lengthOf(rLine);
    const js = junctions(rLine, roads.filter(o => o !== R).map(o => o.points), s.roadWidth);
    const tailFrom = js.length ? js[js.length - 1] + s.roadWidth : 0;
    const tailCells = new Set<number>();
    for (let d = tailFrom; d <= rL; d += g.cell / 2) { const p = pointAt(rLine, d); tailCells.add(cellOf(g, p[0], p[1])); }
    const path = routeBetween(from, { touches: c => tailCells.has(c) }, G, false);
    if (!path) continue;
    const joined = joinTo(path, [R]);
    const T = joined[joined.length - 1], at = footOn(rLine, T).t;
    if (at < tailFrom - s.roadWidth || at < 1) continue;
    const kept = slice(rLine, 0, at);
    R.points = rEnd ? kept : [...kept].reverse();
    // The grid still held the cut stretch: a later tee aimed at it and ended in open ground.
    remarkRoads(g, roads.map(r => r.points));
    lay(joined, isExit(from), req(i) || req(j), 'through', true, 'start');
    return true;
  }
  return false;
}

/** The rest, paired across the district. */
function layThrough(land: Land, net: Network, d: District, own: Road[], pr: Pairing, counts: Counts) {
  const { s, g, usable, wetAt, wetSide } = land;
  const { lay, covered } = net;
  const { gateInfo, isExit, req, routeBetween, borderBetween, markUsed, isBridge } = d;
  for (const [i, j] of pr.through) {
    markUsed(i, j);
    const a = gateInfo[i].at, b = gateInfo[j].at, gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
    // Gateways too close for two square stubs and a turn between them, or with no route that
    // doesn't loop: join them directly, straight if that stays in the district, else along
    // the border the shorter way round (never along water).
    const direct = () => {
      // Straight over land (it may clip a neighboring district: it's short).
      const steps = Math.max(2, Math.ceil(gap / (g.cell / 2)));
      const straight = Array.from({ length: steps - 1 }, (_, q) => (q + 1) / steps).every(t => { const c = cellOf(g, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t); return usable(c); });
      const fwd = borderBetween(i, j), back = borderBetween(j, i);
      const line = straight ? [a, b] : lengthOf(fwd) <= lengthOf(back) ? fwd : back;
      if (line.slice(1).some((q, v) => wetSide(line[v], q))) return false;
      if (covered(line)) return true;
      lay(line, isExit(i) || isExit(j), req(i) || req(j), 'direct', false);
      counts.directs++;
      return true;
    };
    // Not first for an exit: it must leave the site square-on.
    if (gap < (2 * STUB + 4) * g.cell && !isExit(i) && !isExit(j) && direct()) continue;
    // Aim a stub's length inside gateway j, shortened where that lands off usable ground (in a
    // pond behind a bridge's bank, the route had no goal at all and the road wasn't laid).
    const gj = gateInfo[j];
    let stub = STUB;
    while (stub > 0 && !usable(cellOf(g, gj.at[0] + gj.inward[0] * stub * g.cell, gj.at[1] + gj.inward[1] * stub * g.cell))) stub -= 0.5;
    const target: Point2 = [gj.at[0] + gj.inward[0] * stub * g.cell, gj.at[1] + gj.inward[1] * stub * g.cell];
    // Arrive heading into gateway j, so the stub into it carries straight on.
    let path = stub > 0 ? routeBetween(i, { cell: cellOf(g, target[0], target[1]) }, target, true, Math.atan2(-gj.inward[1], -gj.inward[0]), gj.at) : null;
    if (path) {
      // Finish along gateway j's exact stub: the route ends at the target cell's center.
      // Laid from its square end: `keep` holds that end's stub unsmoothed (both ends, normally).
      let line = [...path.slice(0, -1), target, gj.at];
      let keep: 'start' | 'both' = 'both', [a0, b0] = [i, j];
      // Arriving square can cost a detour: in a district too tight to turn in, the road
      // swung right round (a C 3.2× the gap, a hook 2.3×) to come into the gateway square.
      // Then try arriving at an angle, from either end, and take it if it's much shorter.
      // Never into a bridge: a road meets a deck square.
      if (lengthOf(line) > DETOUR * gap) {
        // (one went over the river and back to turn round)
        if (gap < s.spacing && samples(line, g.cell / 4).some(wetAt) && direct()) continue;
          let best: { line: Point2[]; from: number; to: number } | null = null;
        for (const [from, to] of [[i, j], [j, i]] as const) {
          if (isBridge(to) || isExit(to)) continue;
          const at = gateInfo[to].at, p = routeBetween(from, { cell: cellOf(g, at[0], at[1]) }, at, true);
          if (p && (!best || lengthOf(p) + 1 < lengthOf(best.line))) best = { line: [...p.slice(0, -1), at], from, to };
        }
        if (best && lengthOf(best.line) < 0.75 * lengthOf(line)) { line = best.line; [a0, b0] = [best.from, best.to]; keep = 'start'; counts.askew++; }
      }
      if (mergeParallel(land, net, d, own, line, a0, b0)) { counts.through++; counts.merged++; continue; }
      lay(line, isExit(i) || isExit(j), req(i) || req(j), 'through', true, keep);
      counts.through++;
      continue;
    }
    if (gap < s.spacing && direct()) continue;
    // No square approach (a gateway by the site edge, among hills: every route came at it
    // from behind, a U-turn): route to the gateway itself and arrive at an angle. Leaving the
    // road out left dead ends on both sides of the gateway.
    // From an exit, which leaves the site square, to the other end, unless that swings right round.
    const angled = (from: number, to: number) => { const end = gateInfo[to].at, p = routeBetween(from, { cell: cellOf(g, end[0], end[1]) }, end, true); return p && [...p.slice(0, -1), end]; };
    path = isExit(j) && !isExit(i) ? angled(j, i) : null;
    if (!path || lengthOf(path) > DETOUR * gap) path = angled(i, j);
    if (!path) { counts.unreachable++; continue; }
    lay(path, isExit(i) || isExit(j), req(i) || req(j), 'through', true, 'start');
    counts.through++;
    counts.askew++;
  }
}

/** Spokes to a town center: the first reaches the center; each later one joins the center or a spoke already laid, whichever comes first.
 *  Routed separately they converged on the same corridor and lay on top of each other for kilometers. */
function laySpokes(land: Land, net: Network, d: District, pr: Pairing, counts: Counts) {
  const { g, masks, centers } = land;
  const { roads, lay, meets, joinTo, cellsOf } = net;
  const { k, gateInfo, isExit, req, routeBetween, isUsed, markUsed } = d;
  const spokes: Road[] = [];
  const centerCell = cellOf(g, centers[k][0], centers[k][1]);
  const spokeCells = new Set<number>();
  for (const i of pr.star) {
    if (isUsed(i)) continue;
    const nearGate = (c: number) => { const [cx, cz] = centerOf(g, c); return Math.hypot(cx - gateInfo[i].at[0], cz - gateInfo[i].at[1]) < 3 * g.cell; };
    // Any road already in the district counts too (a border road can pass the center).
    const own = roads.filter(r => cellsOf(r).has(centerCell) || spokes.includes(r) || (r.how === 'border' && [...cellsOf(r)].some(c => masks[k].own.has(c))));
    const ownCells = new Set([...spokeCells, ...own.flatMap(r => [...cellsOf(r)])]);
    const goal = ownCells.size ? { touches: (c: number) => c === centerCell || (ownCells.has(c) && !nearGate(c)) } : { cell: centerCell };
    let path = routeBetween(i, goal, centers[k]);
    if (!path) { counts.unreachable++; continue; }
    if (own.length) path = joinTo(path, own);
    lay(path, isExit(i), req(i), 'star', true, 'start');
    markUsed(i);
    const laid = roads[roads.length - 1];
    spokes.push(laid);
    for (const c of cellsOf(laid)) spokeCells.add(c);
    counts.stars++;
  }
  // A later spoke joining the first short of the center leaves the first's last stretch a
  // stub: cut it back to the farthest joint along it, unless something else meets its end.
  if (spokes.length >= 2) {
    const first = spokes[0], end = first.points[first.points.length - 1];
    if (!roads.some(r => r !== first && meets(end, r))) {
      let cut = -1, cutAt: Point2 | null = null;
      for (const sp of spokes.slice(1)) {
        const j = sp.points[sp.points.length - 1];
        if (!meets(j, first)) continue; // (it joined another road)
        const at = footOn(first.points, j).t;
        if (at > cut) { cut = at; cutAt = j; }
      }
      if (cutAt && cut > 0) {
        const kept: Point2[] = [];
        let run = 0;
        for (let v = 0; v < first.points.length; v++) {
          if (v > 0) run += Math.hypot(first.points[v][0] - first.points[v - 1][0], first.points[v][1] - first.points[v - 1][1]);
          if (run >= cut) break;
          kept.push(first.points[v]);
        }
        first.points = [...kept, cutAt];
      }
    }
  }
}

/** A gateway left over joins the nearest road. */
function layTee(land: Land, net: Network, d: District, own: Road[], i: number, counts: Counts) {
  const { s, g, centers } = land;
  const { roads, lay, meets, onRoad, joinTo } = net;
  const { k, gateInfo, isExit, req, routeBetween, isUsed } = d;
  // A road already runs through this gateway (a border road past it): nothing to join.
  // Not one that merely ends here: that's the neighbor's road, waiting for this one.
  const at = gateInfo[i].at;
  const endsHere = (r: Road) => [r.points[0], r.points[r.points.length - 1]].some(p => Math.hypot(p[0] - at[0], p[1] - at[1]) < 2 * s.roadWidth);
  if (roads.some(r => meets(at, r) && !endsHere(r))) return;
  // This district already has a road out of this point (a coincident gateway).
  if (isUsed(i)) return;
  // Any road counts, in this district or not: a tee that may only join its own district's
  // roads crossed a neighbor's road to reach one just beyond it, closing a small ring.
  // Except a road ending at this same gateway (the neighbor's, waiting for this one):
  // joining it anywhere closes a ring back through the gateway, as big as how far along it
  // joins. It was excluded only within 3 cells, and tees joined it 300 m out instead.
  const thr = Math.max(s.roadWidth / 2, 0.75 * g.cell);
  const dist = (p: Point2, rs: Road[]) => Math.min(Infinity, ...rs.flatMap(r => r.points.slice(1).map((q, j) => toSegment(p, r.points[j], q))));
  const enders = roads.filter(endsHere), others = roads.filter(r => !endsHere(r));
  const ownEnd = (c: number) => {
    const p = centerOf(g, c);
    return dist(p, enders) <= thr && dist(p, others) > thr;
  };
  const path = routeBetween(i, { touches: c => onRoad(c) && !ownEnd(c) }, centers[k], false);
  if (!path) { counts.unreachable++; return; }
  lay(joinTo(path, roads), isExit(i), req(i), 'tee', true, 'start');
  own.push(roads[roads.length - 1]);
  counts.tees++;
}

/** Each district's roads, and how many of each sort. */
export function layRoads(land: Land, net: Network, placed: Gates, cands: Cand[], attr: (node: RegionNode, key: string) => unknown, rng: () => number) {
  const { dists, s, n, developed, centers } = land, { roads, lay } = net;
  const counts = { through: 0, borderRoads: 0, directs: 0, tees: 0, stars: 0, askew: 0, merged: 0, unreachable: 0 };
  // Bridges first: each joins its two bank gateways straight across.
  for (const ci of placed.links.chosen) {
    const c = cands[ci];
    if (c.kind === 'river') lay([c.bridge![0], c.bridge![1]], false, placed.links.tree.has(ci), 'bridge', false);
  }
  // Each district's own roads, so its gateways can be checked for being joined up inside it.
  const ownRoads: Road[][] = dists.map(() => []);
  const late: (() => void)[] = [];
  for (let k = 0; k < n; k++) {
    if (!placed.gates[k].length) continue;
    const first = roads.length, own = ownRoads[k], d = districtAt(land, placed, cands, k);
    const star = developed[k] && (dists[k].attrs.anchor === 'main' || dists[k].attrs.anchor === 'minor');
    const pr = pairGateways(d.gateInfo, centers[k], d.perimeter, { borderShare: developed[k] ? Number(attr(dists[k], BORDER_ROADS) ?? s.borderRoads) : 0, eligible: d.eligible, rng, star });
    layBorders(land, net, d, pr, counts);
    layThrough(land, net, d, own, pr, counts);
    laySpokes(land, net, d, pr, counts);
    own.push(...roads.slice(first));
    // Tees join a road once every district's roads are down.
    for (const i of pr.tees) late.push(() => layTee(land, net, d, own, i, counts));
  }
  for (const tee of late) tee();
  return { ownRoads, counts };
}
