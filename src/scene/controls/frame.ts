// A good view of a piece: where to stand to have it whole and clear, and how to get there. Pure.
// (2027-01-01-working-through-stages-design.md, "The camera")

import type { Point2 } from '../../doc/types.js';
import { rayGround, type GroundAt, type Vec3 } from './maths.js';

/** What's looked at: points round it that must all be in view, its middle, and how far they reach from that. */
export interface Subject { points: Vec3[]; center: Vec3; radius: number; /** it has height of its own */ stands?: boolean; /** the heading it's seen from in front, for what has one (a wall) */ facing?: number }
export interface Pose { at: Vec3; yaw: number; pitch: number }
/** half the view's height and width at a meter off */
export interface Lens { up: number; side: number }
/** What may stand in the way: an outline between two heights. */
export interface Solid { ring: Point2[]; low: number; high: number }
export interface Scenery { solids: Solid[]; ground: GroundAt }

/** how much of the view a piece takes up */
const FILL = 0.6;
/** never nearer than this, m */
const NEAREST = 12;
const TILT = -0.6, TILTS = [TILT, -0.9, -1.25], FRONT_TILTS = [-0.25, -0.6, -0.9];
/** how far round the heading is tried, nearest first */
const TURNS = [0, 0.4, -0.4, 0.8, -0.8, 1.2, -1.2, 1.6, -1.6, 2.2, -2.2, Math.PI], FRONT_TURNS = [0, 0.35, -0.35, 0.7, -0.7];
/** enough of a piece seen to take a view at once, or once no heading is better; and to stay in one */
const CLEAR = 0.85, MOSTLY = 0.65, STAY = 0.65;
/** steeper than this, what stands on the ground shows only its roof */
const STEEP = -1.1;

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const less = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
/** A camera's own right, up and ahead. */
export function axesOf(yaw: number, pitch: number): { right: Vec3; up: Vec3; ahead: Vec3 } {
  const s = Math.sin(yaw), c = Math.cos(yaw), sp = Math.sin(pitch), cp = Math.cos(pitch);
  return { right: [c, 0, -s], up: [s * sp, cp, c * sp], ahead: [-s * cp, sp, -c * cp] };
}
export const along = (a: Vec3, d: Vec3, t: number): Vec3 => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];

export function subjectOf(points: Vec3[], facing?: number): Subject {
  const mid = (k: number) => { let lo = Infinity, hi = -Infinity; for (const p of points) { lo = Math.min(lo, p[k]); hi = Math.max(hi, p[k]); } return (lo + hi) / 2; };
  const center: Vec3 = [mid(0), mid(1), mid(2)];
  return { points, center, radius: Math.max(0, ...points.map(p => Math.hypot(...less(p, center)))), ...(facing === undefined ? {} : { facing }) };
}

/** Whether something stands between two points. */
export function hidden(from: Vec3, to: Vec3, { solids, ground }: Scenery): boolean {
  const d = less(to, from), at = (t: number) => from[1] + d[1] * t;
  for (let k = 1; k < 24; k++) { const t = (0.97 * k) / 24, p = along(from, d, t); if (ground(p[0], p[2]) > p[1] + 0.5) return true; }
  for (const { ring, low, high } of solids) {
    // where the line, seen from above, goes in and out of the outline
    const cuts: number[] = [];
    let inside = false;
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length], ex = b[0] - a[0], ez = b[1] - a[1], den = d[0] * ez - d[2] * ex;
      if (a[1] > from[2] !== b[1] > from[2] && from[0] < a[0] + (ex * (from[2] - a[1])) / ez) inside = !inside;
      if (Math.abs(den) < 1e-12) return;
      const t = ((a[0] - from[0]) * ez - (a[1] - from[2]) * ex) / den, s = ((a[0] - from[0]) * d[2] - (a[1] - from[2]) * d[0]) / den;
      if (t > 0 && t < 1 && s >= 0 && s < 1) cuts.push(t);
    });
    cuts.sort((a, b) => a - b);
    if (inside) cuts.unshift(0);
    if (cuts.length % 2) cuts.push(1);
    for (let i = 0; i + 1 < cuts.length; i += 2) if (Math.min(at(cuts[i]), at(cuts[i + 1])) < high && Math.max(at(cuts[i]), at(cuts[i + 1])) > low) return true;
  }
  return false;
}

/** How much of a subject is seen from a point, 0 to 1. */
export function seen({ points, center }: Subject, from: Vec3, scenery: Scenery): number {
  const step = Math.max(1, Math.ceil(points.length / 12)), some = points.filter((_, i) => i % step === 0);
  // (a little inside it: its corners may be its neighbors' too)
  const at = [center, ...some.map(p => along(p, less(center, p), 0.12))].map((p): Vec3 => [p[0], Math.max(p[1], scenery.ground(p[0], p[2]) + 0.5), p[2]]);
  return at.filter(p => !hidden(from, p, scenery)).length / at.length;
}

/** How far back to stand for the subject to take up `fill` of the view. */
export function distanceFor({ points, center }: Subject, { up, side }: Lens, yaw: number, pitch: number, fill = FILL): number {
  const a = axesOf(yaw, pitch);
  let d = NEAREST;
  for (const p of points) { const v = less(p, center); d = Math.max(d, Math.abs(dot(v, a.right)) / (fill * side) - dot(v, a.ahead), Math.abs(dot(v, a.up)) / (fill * up) - dot(v, a.ahead)); }
  return d;
}

/** Where to see a subject from: its front, or else the heading there is now, unless something's in the way; then the nearest heading
 *  it's clear from, and after those from higher up. */
export function framing(s: Subject, lens: Lens, yaw: number, scenery: Scenery, fill = FILL): Pose {
  let best: Pose | undefined, most = -1;
  for (const pitch of s.facing === undefined ? TILTS : FRONT_TILTS) {
    for (const turn of s.facing === undefined ? TURNS : FRONT_TURNS) {
      const to = (s.facing ?? yaw) + turn, at = along(s.center, axesOf(to, pitch).ahead, -distanceFor(s, lens, to, pitch, fill));
      const clear = at[1] < scenery.ground(at[0], at[2]) + 2 ? 0 : seen(s, at, scenery);
      if (clear > most + 1e-9) { most = clear; best = { at, yaw: to, pitch }; }
      if (clear >= CLEAR) return best!;
    }
    // (a yard always has its own house in the way of some of it)
    if (most >= MOSTLY) break;
  }
  return best!;
}

/** Whether a subject is in view already, big enough and clear enough to leave the camera where it is. */
export function wellFramed(s: Subject, { at, yaw, pitch }: Pose, lens: Lens, scenery: Scenery): boolean {
  const a = axesOf(yaw, pitch);
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of s.points) {
    const v = less(p, at), z = dot(v, a.ahead);
    if (z <= 0) return false;
    const x = dot(v, a.right) / (z * lens.side), y = dot(v, a.up) / (z * lens.up);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  if (x0 < -0.95 || x1 > 0.95 || y0 < -0.95 || y1 > 0.95 || Math.max(x1 - x0, y1 - y0) < 0.4) return false;
  if (pitch < STEEP && s.stands) return false;
  if (s.facing !== undefined && Math.cos(yaw - s.facing) < 0.5) return false; // seen from behind
  return seen(s, at, scenery) >= STAY;
}

/** The camera turned about a point, which stays where it is in the view. */
export function orbited({ at, yaw, pitch }: Pose, pivot: Vec3, toYaw: number, toPitch: number): Pose {
  const v = less(at, pivot), a = axesOf(yaw, pitch), b = axesOf(toYaw, toPitch), x = dot(v, a.right), y = dot(v, a.up), z = dot(v, a.ahead);
  return { at: [0, 1, 2].map(k => pivot[k] + b.right[k] * x + b.up[k] * y + b.ahead[k] * z) as Vec3, yaw: toYaw, pitch: toPitch };
}

/** What a camera looks at: the ground, or as far off as `otherwise` where it sees none. */
export function focusOf({ at, yaw, pitch }: Pose, ground: GroundAt, far: number, otherwise: number): { on: Vec3; d: number } {
  const { ahead } = axesOf(yaw, pitch), hit = rayGround(at, ahead, ground, far), d = hit ? Math.max(1, Math.hypot(...less(hit, at))) : otherwise;
  return { on: along(at, ahead, d), d };
}

/** The way from one view to another: what's looked at moves across while the camera nears or backs away, rising on a long way, so
 *  it's always plain where it goes. `t`: 0 to 1. */
export function glide(a: Pose, b: Pose, from: { on: Vec3; d: number }, to: { on: Vec3; d: number }): { ms: number; at(t: number): Pose } {
  const way = Math.hypot(...less(to.on, from.on)), rise = Math.max(0, 0.6 * way - Math.max(from.d, to.d)), turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  return {
    ms: 600 + 600 * Math.min(1, rise / (from.d + to.d)),
    at(t) {
      if (t >= 1) return b;
      const e = t * t * (3 - 2 * t), yaw = a.yaw + turn * e, pitch = a.pitch + (b.pitch - a.pitch) * e;
      const d = Math.exp(Math.log(from.d) * (1 - e) + Math.log(to.d) * e) + rise * Math.sin(Math.PI * e);
      return { at: along(along(from.on, less(to.on, from.on), e), axesOf(yaw, pitch).ahead, -d), yaw, pitch };
    },
  };
}
