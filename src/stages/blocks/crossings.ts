// Crossings: where streets may carry on across the road between two sub-districts
// (2026-12-28-streets-in-the-tree-design.md). They're placed on the road before either side is divided, as far
// apart as the sparser side's blocks are deep, every few of them major, a block's length apart, and each side is
// handed those along it. Two sides whose blocks lie different ways still meet at some. A crossing also has a heading,
// between the two sides' grids, so a street doesn't bend there. A crossing is an
// offer: a side that can't use one leaves the other's street ending there.

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { bounds, containsPoint } from '../../grammar/polygon.js';
import type { Category } from './rules.js';

export interface Offer {
  /** on the edge of the road, on this side of it */
  p: Point2;
  /** across the road from it, where the other side's street would end */
  across: Point2;
  /** which way the street heads there, into this side: the same line on both */
  heading: Point2;
  category: 'C' | 'L';
  /** those about a block's length apart, for streets that come seldom; the rest are its depth apart */
  major: boolean;
}
export interface Side { id: string; fp: MultiPolygon; /** how far apart its streets are, m */ depth: number; length: number; collectors: number; /** radians, which way its streets run (or square to it) */ axis: number }
interface Road { points: Point2[]; half: number; category: Category }

const STEP = 10; // m between looks along a road
const PROBE = 3; // m past its edge
// Of the collectors' spacing. (Measured: at their full spacing fewer streets carried on over arterials than before,
// and local roads met them instead.)
const OVER_ARTERIAL = 0.5;
const MOST_TILT = Math.PI / 6; // off square to the road

/** How far a grid's nearer line is from a direction, in [-π/4, π/4]. */
const tiltOf = (axis: number, dir: number) => { const q = Math.PI / 2, d = (((axis - dir) % q) + q) % q; return d > q / 2 ? d - q : d; };

/** The offers handed to each side, by its id. */
export function placeCrossings(roads: Road[], sides: Side[]): Map<string, Offer[]> {
  const boxes = sides.map(s => ({ s, b: bounds(s.fp) })), out = new Map<string, Offer[]>();
  const at = (p: Point2) => boxes.find(({ s, b }) => p[0] >= b.minX && p[0] <= b.maxX && p[1] >= b.minZ && p[1] <= b.maxZ && containsPoint(s.fp, p))?.s;
  const give = (s: Side, o: Offer) => { const l = out.get(s.id); if (l) l.push(o); else out.set(s.id, [o]); };
  for (const road of roads) {
    // Stretches with the same two sub-districts, one on each side.
    const spots: { t: number; p: Point2; n: Point2; a?: Side; b?: Side }[] = [];
    let t = 0;
    for (let i = 0; i + 1 < road.points.length; i++) {
      const p = road.points[i], q = road.points[i + 1], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (!L) continue;
      const n: Point2 = [-(q[1] - p[1]) / L, (q[0] - p[0]) / L], k = Math.max(1, Math.round(L / STEP)), off = road.half + PROBE;
      for (let j = 0; j < k; j++) {
        const u = (j + 0.5) / k, c: Point2 = [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u];
        spots.push({ t: t + L * u, p: c, n, a: at([c[0] + n[0] * off, c[1] + n[1] * off]), b: at([c[0] - n[0] * off, c[1] - n[1] * off]) });
      }
      t += L;
    }
    for (let i = 0; i < spots.length;) {
      const { a, b } = spots[i];
      let j = i;
      while (j < spots.length && spots[j].a === a && spots[j].b === b) j++;
      if (a && b && a !== b) {
        const from = spots[i].t, long = spots[j - 1].t - from, category = road.category === 'A' ? 'C' as const : 'L' as const;
        const apart = category === 'C' ? OVER_ARTERIAL * Math.max(a.collectors, b.collectors) : Math.max(a.depth, b.depth), k = Math.round(long / apart);
        const every = category === 'C' ? 1 : Math.max(1, Math.round(Math.max(a.length, b.length) / apart));
        // (a long enough stretch has one, though it's under its target)
        const where = k >= 2 ? Array.from({ length: k - 1 }, (_, m) => ((m + 1) * long) / k) : long > 0.8 * apart ? [long / 2] : [];
        for (const [m, w] of where.entries()) {
          const major = (m + 1 - Math.round(k / 2)) % every === 0;
          const x = spots.slice(i, j).reduce((u, v) => (Math.abs(v.t - from - w) < Math.abs(u.t - from - w) ? v : u)), h = road.half;
          const l: Point2 = [x.p[0] + x.n[0] * h, x.p[1] + x.n[1] * h], r: Point2 = [x.p[0] - x.n[0] * h, x.p[1] - x.n[1] * h];
          // between the two sides' own grids, so neither has far to turn
          const square = Math.atan2(x.n[1], x.n[0]), tilt = (tiltOf(a.axis, square) + tiltOf(b.axis, square)) / 2, most = Math.min(MOST_TILT, Math.max(-MOST_TILT, tilt)), into: Point2 = [Math.cos(square + most), Math.sin(square + most)];
          give(a, { p: l, heading: into, across: r, category, major });
          give(b, { p: r, heading: [-into[0], -into[1]], across: l, category, major });
        }
      }
      i = j;
    }
  }
  return out;
}
