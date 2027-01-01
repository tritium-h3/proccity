// Every link there could be between two districts, over a border or the river, or off the site, and what each would cost.
// Design: docs/superpowers/specs/2026-11-23-arterial-gateways-design.md

import type { Point2 } from '../../doc/types.js';
import { footOn, lengthOf, pointAt } from '../../grammar/line.js';
import { area, containsPoint } from '../../grammar/polygon.js';
import { sharedBorder } from './gateways.js';
import type { LinkCand } from './links.js';
import type { Land } from './land.js';

// Links touching Countryside land cost this much more: a road there only passes through.
const WILD_LINK = 3;
const SQUARE = Math.SQRT1_2; // the cosine of how far off square to a bank a bridge may leave it (45°)

export interface Cand extends LinkCand { line?: Point2[]; bridge?: [Point2, Point2] }

/** The candidates, and the order to try the exits in. */
export function candidates({ tree, dists, s, g, river, n, developed, boxes, centers, estimate }: Land): { cands: Cand[]; exitOrder: number[] } {
  const minBorder = 2 * s.usableWidth + s.roadWidth;
  const cands: Cand[] = [];
  // Border links: districts sharing a border long enough to hold a gateway.
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const a = boxes[i], b = boxes[j];
    if (a.minX > b.maxX + 1 || b.minX > a.maxX + 1 || a.minZ > b.maxZ + 1 || b.minZ > a.maxZ + 1) continue;
    const line = sharedBorder(dists[i].geometry.footprint, dists[j].geometry.footprint, 1)[0];
    // A shorter border (down to four road widths) is a spare: only to give a district that
    // would otherwise be a leaf its second link.
    if (!line || lengthOf(line) < 4 * s.roadWidth) continue;
    const mid = pointAt(line, lengthOf(line) / 2);
    cands.push({ a: i, b: j, kind: 'border', line, spare: lengthOf(line) < minBorder, cost: estimate(centers[i], mid) + estimate(mid, centers[j]) });
  }
  // River links: districts facing each other across the river, joined by the shortest bridge
  // between their banks that crosses only river, near enough square to both.
  if (river) {
    const rfp = river.geometry.footprint;
    const riverWidth = (2 * area(rfp)) / Math.max(1, rfp.flat().reduce((t, r) => t + lengthOf([...r, r[0]]), 0));
    const banks = dists.map(d => sharedBorder(d.geometry.footprint, rfp, 1).flatMap(l => {
      const L = lengthOf(l), out: { at: Point2; /** out over the river, square to the bank */ over: Point2 }[] = [];
      for (let t = s.usableWidth; t <= L - s.usableWidth; t += g.cell / 2) {
        const at = pointAt(l, t), a = pointAt(l, t - s.roadWidth), b = pointAt(l, t + s.roadWidth), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, m: Point2 = [(b[1] - a[1]) / d, (a[0] - b[0]) / d];
        out.push({ at, over: containsPoint(rfp, [at[0] + m[0] * 5, at[1] + m[1] * 5]) ? m : [-m[0], -m[1]] });
      }
      return out;
    }));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (!banks[i].length || !banks[j].length) continue;
      let best: [Point2, Point2] | null = null, bd = 4 * riverWidth;
      for (const { at: p, over: m } of banks[i]) for (const { at: q, over: o } of banks[j]) {
        const x = q[0] - p[0], z = q[1] - p[1], d = Math.hypot(x, z);
        if (d >= bd) continue;
        // Across, not along: on the inside of a bend, the shortest way over water was to the same bank.
        if (Math.min(x * m[0] + z * m[1], -x * o[0] - z * o[1]) < SQUARE * d) continue;
        // Only river between: three points along it are all in the river.
        if (![0.25, 0.5, 0.75].every(t => containsPoint(rfp, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]))) continue;
        bd = d; best = [p, q];
      }
      if (best) cands.push({ a: i, b: j, kind: 'river', bridge: best, cost: estimate(centers[i], best[0]) + estimate(best[0], best[1]) + estimate(best[1], centers[j]) });
    }
  }
  // A road through Countryside land is only for passing through: links touching it cost more
  // (WILD_LINK), so the tree goes round where it reasonably can (at 1× a tenth of the network
  // ran through the wilds).
  for (const c of cands) if (!developed[c.a] || !developed[c.b]) c.cost *= WILD_LINK;
  // Exit links: developed districts with enough land on the site edge.
  const siteFp = tree.geometry.footprint;
  for (let i = 0; i < n; i++) {
    if (!developed[i]) continue;
    const line = sharedBorder(dists[i].geometry.footprint, siteFp, 1).find(l => lengthOf(l) >= minBorder);
    if (!line) continue;
    const mid = pointAt(line, lengthOf(line) / 2);
    cands.push({ a: i, b: n, kind: 'exit', line, cost: estimate(centers[i], mid) });
  }
  // Exits spread along the boundary: the cheapest first, then each farthest (around the
  // perimeter) from those already in the order.
  const ring = siteFp[0][0], ringLen = lengthOf([...ring, ring[0]]);
  const exitCands = cands.map((c, i) => i).filter(i => cands[i].kind === 'exit');
  const exitPos = new Map(exitCands.map(i => [i, footOn([...ring, ring[0]], pointAt(cands[i].line!, lengthOf(cands[i].line!) / 2)).t]));
  const exitOrder: number[] = [];
  {
    const left = [...exitCands].sort((x, y) => cands[x].cost - cands[y].cost);
    while (left.length) {
      let pick = 0;
      if (exitOrder.length) {
        let far = -1;
        left.forEach((c, k) => {
          const d = Math.min(...exitOrder.map(o => { const dd = Math.abs(exitPos.get(c)! - exitPos.get(o)!); return Math.min(dd, ringLen - dd); }));
          if (d > far) { far = d; pick = k; }
        });
      }
      exitOrder.push(left.splice(pick, 1)[0]);
    }
  }
  return { cands, exitOrder };
}
