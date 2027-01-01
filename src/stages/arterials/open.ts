// Opening loops round one or two districts.

import { footOn, lengthOf, pointAt } from '../../grammar/line.js';
import { bounds } from '../../grammar/polygon.js';
import { cutPiece, districtsIn, junctions, loopsOf } from './loops.js';
import type { Land } from './land.js';
import { type Network, type Road, LAID_ORDER, LOOP_DISTRICTS } from './network.js';

/** Loops that take in too few districts (the owner wants them only through several). */
export const localLoopsOf = ({ dists, s }: Land, { roads }: Network) => {
  const footprints = dists.map(d => d.geometry.footprint);
  return loopsOf(roads.map(r => r.points), s.roadWidth).filter(h => districtsIn(h, footprints, s.usableWidth).length < LOOP_DISTRICTS);
};

/** Opens the local loops (2026-11-24-arterial-loops-design.md): each loses one piece of road along its edge (a stretch between junctions),
 *  merging it with the area beside it. Joins and tees go first, through roads last; never a bridge or an exit's piece at the site edge,
 *  and never a removal that leaves a dead end, splits the network or leaves a district with no road. */
export function openLoops(land: Land, net: Network): { localLoops: number; opened: number } {
  const { s, edgeDist } = land, { roads, newId, deadAt, pieces, served } = net;
  let localLoops = 0, opened = 0;
  type Piece = { r: Road; from: number; to: number };
  for (let guard = 0; guard < 60; guard++) {
    const local = localLoopsOf(land, net);
    localLoops = local.length;
    if (!local.length) break;
    const before = pieces(roads), servedBefore = served(roads);
    const cutsOf = new Map<Road, number[]>();
    const cuts = (r: Road) => {
      let c = cutsOf.get(r);
      if (!c) { c = [0, ...junctions(r.points, roads.filter(o => o !== r).map(o => o.points), s.roadWidth), lengthOf(r.points)]; cutsOf.set(r, c); }
      return c;
    };
    const removable = (r: Road, from: number, to: number) => {
      if (r.how === 'bridge') return false;
      const L = cuts(r)[cuts(r).length - 1];
      return !((from === 0 && edgeDist(r.points[0]) < 1) || (to === L && edgeDist(r.points[r.points.length - 1]) < 1));
    };
    // Remove a set of pieces (at most one per road), or say why not: the dead ends it leaves.
    const attempt = (set: Piece[]) => {
      const made = new Map<Road, Road[]>();
      for (const c of set) made.set(c.r, cutPiece(c.r.points, c.from, c.to).filter(pt => lengthOf(pt) > 1).map(pt => ({ ...c.r, points: pt })));
      const trial = [...roads.filter(r => !made.has(r)), ...[...made.values()].flat()];
      const fresh = new Set([...made.values()].flat());
      // A dead end can only appear at an end that met a removed piece, or at a cut.
      const dead = trial.flatMap(r => [r.points[0], r.points[r.points.length - 1]].map(p => ({ r, p })))
        .filter(e => (fresh.has(e.r) || set.some(c => footOn(c.r.points, e.p).d < s.roadWidth)) && deadAt(e.p, e.r, trial));
      return { made, trial, dead };
    };
    let done = false;
    for (const h of local) {
      const hb = bounds([[h]]);
      const borders = (r: Road, from: number, to: number) => footOn([...h, h[0]], pointAt(r.points, (from + to) / 2)).d <= s.roadWidth / 2 + 2;
      const near = roads.filter(r => {
        const rb = r.points.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
        return !(rb[0] > hb.maxX + s.roadWidth || rb[2] < hb.minX - s.roadWidth || rb[1] > hb.maxZ + s.roadWidth || rb[3] < hb.minZ - s.roadWidth);
      });
      const cands: Piece[] = [];
      for (const r of near) {
        const c = cuts(r);
        for (let q = 0; q + 1 < c.length; q++) if (removable(r, c[q], c[q + 1]) && borders(r, c[q], c[q + 1])) cands.push({ r, from: c[q], to: c[q + 1] });
      }
      cands.sort((x, y) => LAID_ORDER.indexOf(x.r.how) - LAID_ORDER.indexOf(y.r.how) || (x.to - x.from) - (y.to - y.from));
      for (const c0 of cands) {
        // Where the loop's edge runs through a point where two roads merely meet end to end (a
        // gateway), removing one side's piece leaves the other's end dangling: take that road's
        // end piece along too, as long as it also borders this loop.
        const set: Piece[] = [c0];
        let res = attempt(set);
        for (let grow = 0; grow < 4 && res.dead.length; grow++) {
          const e = res.dead.find(d => !set.some(c => c.r === d.r) && !res.made.has(d.r));
          if (!e) break;
          const c = cuts(e.r), atStart = Math.hypot(e.p[0] - e.r.points[0][0], e.p[1] - e.r.points[0][1]) < 1e-6;
          const [from, to] = atStart ? [0, c[1]] : [c[c.length - 2], c[c.length - 1]];
          if (!removable(e.r, from, to) || !borders(e.r, from, to)) break;
          set.push({ r: e.r, from, to });
          res = attempt(set);
        }
        if (res.dead.length || pieces(res.trial) > before) continue;
        const servedAfter = served(res.trial);
        if ([...servedBefore].some(k => !servedAfter.has(k))) continue;
        for (const [r, parts] of res.made) roads.splice(roads.indexOf(r), 1, ...parts.map((m, q) => ({ ...m, id: q === 0 ? r.id : newId() })));
        opened++;
        done = true;
        break;
      }
      if (done) break;
    }
    if (!done) break;
  }
  return { localLoops, opened };
}
