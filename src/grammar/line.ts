// Lines and outlines: how far a point is from one, where along it, and pieces of it. Pure.

import type { MultiPolygon, Point2 } from '../doc/types.js';

/** How far along a segment its point nearest p is, as a share of its length (0–1). */
export function shareAlong(p: Point2, a: Point2, b: Point2): number {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
  return L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0;
}
/** How far a point is from a segment, m. */
export function toSegment(p: Point2, a: Point2, b: Point2): number {
  const t = shareAlong(p, a, b);
  return Math.hypot(a[0] + (b[0] - a[0]) * t - p[0], a[1] + (b[1] - a[1]) * t - p[1]);
}
/** The point a share of the way from a to b. */
export const lerp = (a: Point2, b: Point2, t: number): Point2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

export function lengthOf(line: Point2[]): number {
  let t = 0;
  for (let i = 0; i + 1 < line.length; i++) t += Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
  return t;
}
/** The point `t` meters along a line: exactly its end at its length, or past it. */
export function pointAt(line: Point2[], t: number): Point2 {
  let at = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const next = at + Math.hypot(line[i + 1][0] - line[i][0], line[i + 1][1] - line[i][1]);
    if (t < next) return lerp(line[i], line[i + 1], Math.max(0, (t - at) / (next - at)));
    at = next;
  }
  return line[line.length - 1];
}
/** The stretch of a line from `from` to `to` meters along it. */
export function slice(line: Point2[], from: number, to: number): Point2[] {
  const out = [pointAt(line, from)];
  let at = 0;
  for (let i = 1; i + 1 < line.length; i++) {
    at += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
    if (at > from + 1e-6 && at < to - 1e-6) out.push(line[i]);
  }
  out.push(pointAt(line, to));
  return out;
}

export interface Foot { /** m from the line */ d: number; /** m along it */ t: number; /** the point itself */ on: Point2; /** the line's direction there */ dir: Point2; /** which side the point is on: 1 left, -1 right, 0 on it */ side: number }
/** A line's point nearest p: how far off it is, and how far along. */
export function footOn(line: Point2[], p: Point2): Foot {
  let d = Infinity, t = 0, at = 0, seg = 0, share = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], k = shareAlong(p, a, b), dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    const off = Math.hypot(a[0] + dx * k - p[0], a[1] + dz * k - p[1]);
    if (off < d) { d = off; t = at + l * k; seg = i; share = k; }
    at += l;
  }
  if (line.length < 2) return { d, t, on: line[0] ?? p, dir: [1, 0], side: 0 };
  const a = line[seg], b = line[seg + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
  return { d, t, on: lerp(a, b, share), dir: [dx / l, dz / l], side: Math.sign(dx * (p[1] - a[1]) - dz * (p[0] - a[0])) };
}

/** How far a point is from the outline of a footprint, inside it or out. */
export function toOutline(fp: MultiPolygon, p: Point2): number {
  let best = Infinity;
  for (const poly of fp) for (const ring of poly) for (let i = 0; i < ring.length; i++) best = Math.min(best, toSegment(p, ring[i], ring[(i + 1) % ring.length]));
  return best;
}
