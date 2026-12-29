// How the ground lies under a block (2026-12-28-handed-down-design.md): the triangles of its region's ground it
// stands on, their heights from its lowest point. A region raised as a whole hands its blocks the same as before,
// and level ground nothing.

import type { GroundSurface, MultiPolygon, Point2 } from '../../doc/types.js';
import { intersect } from '../../grammar/clipper.js';
import { bounds } from '../../grammar/polygon.js';
import { heightOnSurface } from '../../doc/ground.js';

const LEVEL = 0.01; // m
const mm = (v: number) => Math.round(v * 1000) / 1000;

export function reliefOf(footprint: MultiPolygon, ground: GroundSurface | undefined): GroundSurface | undefined {
  if (!ground) return undefined;
  const b = bounds(footprint), index = new Map<number, number>(), points: GroundSurface['points'] = [], triangles: GroundSurface['triangles'] = [];
  let low = Infinity, high = -Infinity;
  for (const t of ground.triangles) {
    const p = t.map(k => ground.points[k]), xs = p.map(q => q[0]), zs = p.map(q => q[1]);
    if (Math.min(...xs) > b.maxX || Math.max(...xs) < b.minX || Math.min(...zs) > b.maxZ || Math.max(...zs) < b.minZ) continue;
    const under = intersect(footprint, [[p.map(([x, z]): Point2 => [x, z])]]).flat(2);
    if (!under.length) continue;
    for (const q of under) { const h = heightOnSurface({ points: p, triangles: [[0, 1, 2]] }, ...q); if (h !== null) { low = Math.min(low, h); high = Math.max(high, h); } }
    triangles.push(t.map(k => { let i = index.get(k); if (i === undefined) { index.set(k, i = points.length); points.push(ground.points[k]); } return i; }) as [number, number, number]);
  }
  if (!(high - low >= LEVEL)) return undefined;
  return { points: points.map(([x, z, h]) => [x, z, mm(h - low)]), triangles };
}

/** How high the ground is at a point of a block, from its lowest: off the triangles by a rounding, as at the nearest corner. */
export const heightOn = (relief: GroundSurface | undefined) => (x: number, z: number): number => {
  if (!relief) return 0;
  return heightOnSurface(relief, x, z) ?? relief.points.reduce((a, p) => ((p[0] - x) ** 2 + (p[1] - z) ** 2 < (a[0] - x) ** 2 + (a[1] - z) ** 2 ? p : a))[2];
};

/** How far the ground falls under a footprint: highest to lowest. */
export const plinthOf = (pts: [number, number][], at: (x: number, z: number) => number) => {
  const hs = pts.map(([x, z]) => at(x, z));
  return Math.max(0, Math.round((Math.max(...hs) - Math.min(...hs)) * 1000) / 1000);
};
