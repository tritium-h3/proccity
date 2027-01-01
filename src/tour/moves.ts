// How the camera moves through a view of the tour: round something, or along a line. Pure, as poses over time.

import type { MultiPolygon, Point2 } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import { along, axesOf, hidden, orbited, seen, type Lens, type Pose, type Scenery, type Subject } from '../scene/controls/frame.js';
import type { GroundAt, Vec3 } from '../scene/controls/maths.js';

/** One way to see something: where the camera is, from 0 to 1. `low`: down among the buildings. */
export interface Way { at(t: number): Pose; low?: boolean }

/** toward the sun, seen from above: what's seen with it behind the camera is lit */
const SUNNY = Math.atan2(-0.9, 1);
/** Headings to try, those with the sun behind first, turned a little at random. */
export function headings(random: () => number, n = 8): number[] {
  const off = (random() - 0.5) * (Math.PI / n);
  return Array.from({ length: n }, (_, k) => SUNNY + off + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * ((2 * Math.PI) / n));
}

/** Round a point, `sweep` radians in all. */
export function orbit(center: Vec3, distance: number, pitch: number, yaw: number, sweep: number): Way {
  const start: Pose = { at: along(center, axesOf(yaw - sweep / 2, pitch).ahead, -distance), yaw: yaw - sweep / 2, pitch };
  return { at: t => orbited(start, center, start.yaw + sweep * t, pitch) };
}

/** Straight from one pose to another. */
export function dolly(a: Pose, b: Pose, low = false): Way {
  return { at: t => ({ at: [0, 1, 2].map(k => a.at[k] + (b.at[k] - a.at[k]) * t) as Vec3, yaw: a.yaw + (b.yaw - a.yaw) * t, pitch: a.pitch + (b.pitch - a.pitch) * t }), ...(low ? { low } : {}) };
}

/** Along the ground from one point toward another, at eye level or as high as asked. */
export function strollFrom(from: Point2, to: Point2, far: number, high: number, pitch: number, ground: GroundAt): Way {
  const dx = to[0] - from[0], dz = to[1] - from[1], L = Math.hypot(dx, dz), d: Point2 = [dx / L, dz / L], end: Point2 = [from[0] + d[0] * far, from[1] + d[1] * far];
  const yaw = Math.atan2(-d[0], -d[1]), on = ([x, z]: Point2): Vec3 => [x, ground(x, z) + high, z];
  return dolly({ at: on(from), yaw, pitch }, { at: on(end), yaw, pitch }, true);
}

/** Whether what's nearest in the picture is the city all along, not what's past its edge: the camera, and the bottom of the picture. */
export function isInside(way: Way, site: MultiPolygon, lens: Lens, ground: GroundAt): boolean {
  return [0, 0.5, 1].every(t => {
    const { at, yaw, pitch } = way.at(t), { right, up, ahead } = axesOf(yaw, pitch);
    if (!containsPoint(site, [at[0], at[2]])) return false;
    return [-1, 0, 1].every(s => {
      const d = [0, 1, 2].map(k => ahead[k] - up[k] * lens.up + right[k] * lens.side * s);
      if (d[1] >= 0) return true;
      const far = (at[1] - ground(at[0], at[2])) / -d[1];
      return containsPoint(site, [at[0] + d[0] * far, at[2] + d[2] * far]);
    });
  });
}

const CHECKS = [0, 0.25, 0.5, 0.75, 1];
/** Whether the subject is seen all along a way past the others, and nothing of `all` is run into. */
export function isClear(way: Way, subject: Subject, others: Scenery, all: Scenery, need = 0.6): boolean {
  const ps = CHECKS.map(t => way.at(t).at);
  if (ps.some(p => p[1] < all.ground(p[0], p[2]) + 1.2)) return false;
  // (from a little to each side too, so it doesn't brush past a wall)
  if (ps.some((p, i) => i > 0 && [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].some(([x, z]) => hidden([ps[i - 1][0] + x, ps[i - 1][1], ps[i - 1][2] + z], [p[0] + x, p[1], p[2] + z], all)))) return false;
  return ps.every(p => seen(subject, p, others) >= need);
}
