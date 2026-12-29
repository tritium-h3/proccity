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
export function project(points: Point2[], p: Point2): { along: number; total: number; left: boolean; /** m from the line */ off: number } {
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
  return { along: best.along, total: run, left: best.left, off: best.dist };
}

/** How a street counts: the number at each distance along it, and which way it's counted. */
export interface Counting { /** from its last end, not its first */ flip: boolean; at(d: number): number; total: number }

/** Counts from the end nearer the center: in town a new hundred at each cross street (and another every `HUNDRED`
 *  where none crosses for long), in the country by distance. `d` is along the way it's counted. */
export function counting(route: RouteGeom, origin: Point2): Counting {
  const a = route.points[0], b = route.points[route.points.length - 1], total = project(route.points, b).total;
  const flip = Math.hypot(b[0] - origin[0], b[1] - origin[1]) < Math.hypot(a[0] - origin[0], a[1] - origin[1]);
  if (route.rural) return { flip, total, at: d => Math.max(1, Math.round(d / RURAL_STEP)) };
  // (a street crossed has an end on each side of it, and streets jog: one crossing)
  const cuts: number[] = [0];
  for (const c of route.crossings.map(x => (flip ? total - x : x)).sort((x, y) => x - y)) if (c - cuts[cuts.length - 1] > JOG && c < total - JOG) cuts.push(c);
  const first: number[] = [0];
  cuts.forEach((c, i) => first.push(first[i] + 100 * Math.max(1, Math.ceil(((cuts[i + 1] ?? total) - c) / HUNDRED))));
  return {
    flip, total, at: d => {
      let k = cuts.length - 1;
      while (k > 0 && cuts[k] > d) k--;
      const end = cuts[k + 1] ?? total, share = end > cuts[k] ? Math.min(1, Math.max(0, (d - cuts[k]) / (end - cuts[k]))) : 0;
      return first[k] + 1 + Math.round(share * (first[k + 1] - first[k] - 3));
    },
  };
}
const JOG = 30, HUNDRED = 400; // m

/** The numbers of the lots along one stretch of street, from where each would fall in its range (`from` to `to`, of
 *  one parity): each its own, in order, or null for those there's no room for. */
export function numbersIn(from: number, to: number, wanted: number[]): (number | null)[] {
  const order = wanted.map((w, i) => ({ w, i })).sort((a, b) => a.w - b.w || a.i - b.i), out: (number | null)[] = wanted.map(() => null);
  const room = Math.floor((to - from) / 2) + 1, set = order.slice(0, room).map(x => from + 2 * Math.min(room - 1, Math.max(0, Math.round((x.w - from) / 2))));
  for (let k = 1; k < set.length; k++) set[k] = Math.max(set[k], set[k - 1] + 2);
  for (let k = set.length - 1, most = to; k >= 0; k--, most -= 2) { set[k] = Math.min(set[k], most); most = set[k]; }
  set.forEach((n, k) => { out[order[k].i] = n; });
  return out;
}
