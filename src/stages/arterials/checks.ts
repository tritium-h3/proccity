// What a road's line must not do, and whether two meet.

import type { Point2 } from '../../doc/types.js';
import { lengthOf, pointAt, toSegment } from '../../grammar/line.js';
import { junctions } from './loops.js';

interface Line { points: Point2[] }

/** Whether two polylines come within `tol` meters of each other anywhere (crossing counts). */
export function roadsTouch(a: Line, b: Line, tol: number): boolean {
  const box = (r: Line) => r.points.reduce((m, p) => [Math.min(m[0], p[0]), Math.min(m[1], p[1]), Math.max(m[2], p[0]), Math.max(m[3], p[1])], [Infinity, Infinity, -Infinity, -Infinity]);
  const A = box(a), B = box(b);
  if (A[0] > B[2] + tol || B[0] > A[2] + tol || A[1] > B[3] + tol || B[1] > A[3] + tol) return false;
  const cross = (o: Point2, p: Point2, q: Point2) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  for (let i = 0; i + 1 < a.points.length; i++) for (let j = 0; j + 1 < b.points.length; j++) {
    const [p, q] = [a.points[i], a.points[i + 1]], [r, t] = [b.points[j], b.points[j + 1]];
    if (cross(p, q, r) * cross(p, q, t) < 0 && cross(r, t, p) * cross(r, t, q) < 0) return true;
    if (Math.min(toSegment(p, r, t), toSegment(q, r, t), toSegment(r, p, q), toSegment(t, p, q)) <= tol) return true;
  }
  return false;
}

/** Points along a line, no more than `step` apart. */
export const samples = (line: Point2[], step: number) => { const L = lengthOf(line), m = Math.max(1, Math.ceil(L / step)); return Array.from({ length: m + 1 }, (_, q) => pointAt(line, (q * L) / m)); };

// A route that turns more than 270° all told has looped: cheaper, by the costs, than a tight
// turn beside a bank, but no road does that. The next, freer try is taken instead.
export const circles = (p: Point2[]) => {
  let net = 0;
  for (let i = 1; i + 1 < p.length; i++) {
    let d = Math.atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0]) - Math.atan2(p[i][1] - p[i - 1][1], p[i][0] - p[i - 1][0]);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    net += d;
    if (Math.abs(net) > 1.5 * Math.PI) return true;
  }
  return false;
};

// A route crossing itself closes a loop of one road (two did, at 30 km).
export const selfCrossing = (p: Point2[]) => junctions(p, [], 1).length > 0;

// A single turn over 120° (a U-turn onto a stub, or into the gateway at the end).
export const sharp = (p: Point2[]) => {
  for (let i = 1; i + 1 < p.length; i++) {
    const ux = p[i][0] - p[i - 1][0], uz = p[i][1] - p[i - 1][1], vx = p[i + 1][0] - p[i][0], vz = p[i + 1][1] - p[i][1];
    const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
    if (lu > 1e-6 && lv > 1e-6 && (ux * vx + uz * vz) / (lu * lv) < -0.5) return true;
  }
  return false;
};
