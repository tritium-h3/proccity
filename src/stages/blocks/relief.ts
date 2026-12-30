// How the ground lies under a block (2026-12-28-handed-down-design.md): the triangles of its region's ground it
// stands on, their heights from its lowest point. A region raised as a whole hands its blocks the same as before,
// and level ground nothing.

import type { GroundSurface, MultiPolygon, Point2 } from '../../doc/types.js';
import { intersect } from '../../grammar/clipper.js';
import { bounds, containsPoint } from '../../grammar/polygon.js';
import { heightOnSurface } from '../../doc/ground.js';

const LEVEL = 0.01; // m
const mm = (v: number) => Math.round(v * 1000) / 1000 + 0; // (never -0, which isn't what JSON brings back)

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

const EVERY = 2.5; // m

/** Where to ask how high the ground is under a footprint: its corners, along its sides, and inside. Asked at the corners alone, a
 *  long building floated over a dip between them, or had a rise come up through its floor. */
export function pointsUnder(footprint: MultiPolygon): Point2[] {
  const out: Point2[] = [];
  for (const poly of footprint) {
    for (const ring of poly) ring.forEach((p, i) => {
      const q = ring[(i + 1) % ring.length], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / EVERY);
      out.push(p);
      for (let k = 1; k < n; k++) out.push([p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]);
    });
    const b = bounds([poly]), step = 2 * EVERY;
    for (let x = b.minX + step; x < b.maxX; x += step) for (let z = b.minZ + step; z < b.maxZ; z += step) if (containsPoint([poly], [x, z])) out.push([x, z]);
  }
  return out;
}

/** The highest and lowest ground under a footprint. */
export function groundUnder(footprint: MultiPolygon, at: (x: number, z: number) => number): { high: number; low: number } {
  let high = -Infinity, low = Infinity;
  for (const [x, z] of pointsUnder(footprint)) { const h = at(x, z); high = Math.max(high, h); low = Math.min(low, h); }
  return { high, low };
}

/** How far the ground falls under a footprint: highest to lowest. */
export const plinthOf = (footprint: MultiPolygon, relief: GroundSurface | undefined): number => {
  if (!relief) return 0;
  const { high, low } = groundUnder(footprint, heightOn(relief));
  return Math.max(0, mm(high - low));
};
