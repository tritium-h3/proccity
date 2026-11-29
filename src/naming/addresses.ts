// Addresses: a lot's number on the route it fronts. Numbers count up from the route's end nearer the
// main centre, odd on one side and even on the other. In town each stretch between cross streets
// gets its own hundred (1–99, 100–199, …); in the countryside numbers go by distance, about one per
// 5 m (4410 Mitchell Road is some 11 km out).

import type { Point2 } from '../doc/types.js';

export interface RouteGeom {
  id: string;
  /** the route's line, end to end */
  points: Point2[];
  /** distances along `points` where other roads meet or cross it */
  crossings: number[];
  rural: boolean;
}

const RURAL_STEP = 5; // m a number

/** A route's segments (a cut carried on across roads makes several) as one line: chained from an
 *  end, each next segment the one whose nearer end is closest, flipped to run on. Gaps (the road
 *  crossed between segments) stay as straight steps. */
export function stitch(segments: Point2[][]): Point2[] {
  const segs = segments.filter(s => s.length >= 2);
  if (!segs.length) return [];
  const d = (a: Point2, b: Point2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  // Start at the segment end farthest from every other segment: a route end.
  let best = { i: 0, rev: false, score: -1 };
  segs.forEach((s, i) => {
    for (const rev of [false, true]) {
      const start = rev ? s[s.length - 1] : s[0];
      const score = Math.min(Infinity, ...segs.filter((_, j) => j !== i).flatMap(o => [d(start, o[0]), d(start, o[o.length - 1])]));
      if (score > best.score) best = { i, rev, score };
    }
  });
  const left = new Set(segs.map((_, i) => i));
  const line: Point2[] = [];
  let cur = best.i, rev = best.rev;
  for (;;) {
    left.delete(cur);
    const s = rev ? [...segs[cur]].reverse() : segs[cur];
    line.push(...s);
    if (!left.size) break;
    const tail = line[line.length - 1];
    let next = { i: -1, rev: false, dist: Infinity };
    for (const j of left) {
      const a = d(tail, segs[j][0]), b = d(tail, segs[j][segs[j].length - 1]);
      if (a < next.dist) next = { i: j, rev: false, dist: a };
      if (b < next.dist) next = { i: j, rev: true, dist: b };
    }
    cur = next.i; rev = next.rev;
  }
  return line;
}

/** Distance along the line of the point's foot, the line's length, and which side the point is on. */
export function project(points: Point2[], p: Point2): { along: number; total: number; left: boolean } {
  let best = { along: 0, dist: Infinity, left: true }, run = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
    if (L < 1e-9) continue;
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (L * L)));
    const fx = a[0] + dx * t, fz = a[1] + dz * t, dist = Math.hypot(p[0] - fx, p[1] - fz);
    if (dist < best.dist) best = { along: run + t * L, dist, left: dx * (p[1] - fz) - dz * (p[0] - fx) > 0 };
    run += L;
  }
  return { along: best.along, total: run, left: best.left };
}

export function addressOn(route: RouteGeom, p: Point2, origin: Point2): number {
  const { along, total, left: leftOfLine } = project(route.points, p);
  const a = route.points[0], b = route.points[route.points.length - 1];
  // Count from the end nearer the centre; walking the other way swaps the sides too.
  const flip = Math.hypot(b[0] - origin[0], b[1] - origin[1]) < Math.hypot(a[0] - origin[0], a[1] - origin[1]);
  const d = flip ? total - along : along;
  const left = flip ? !leftOfLine : leftOfLine;
  let n: number;
  if (route.rural) n = Math.max(1, Math.round(d / RURAL_STEP));
  else {
    const cuts = [...new Set(route.crossings.map(c => (flip ? total - c : c)))].filter(c => c > 1 && c < total - 1).sort((x, y) => x - y);
    const k = cuts.filter(c => c <= d).length;
    const start = k ? cuts[k - 1] : 0, end = k < cuts.length ? cuts[k] : total;
    const frac = end > start ? (d - start) / (end - start) : 0;
    n = 100 * k + Math.min(98, Math.max(1, Math.round(1 + frac * 97)));
  }
  // Odd on the left, even on the right.
  const want = left ? 1 : 0;
  // Stay within the stretch's hundred: 98 steps down rather than up into the next.
  if (n % 2 !== want) n += !route.rural && n % 100 >= 98 ? -1 : 1;
  return Math.max(want ? 1 : 2, n);
}
