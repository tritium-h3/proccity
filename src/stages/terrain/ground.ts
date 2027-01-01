// A region's own triangulated ground: constrained Delaunay over its boundary vertices plus
// interior points (cell centers, cell corners inside the region, river course points), so
// interior shape (summits, river and pond beds) is real geometry, and boundaries are edges.

import Delaunator from 'delaunator';
import Constrainautor from '@kninnug/constrainautor';
import earcut from 'earcut';
import type { GroundSurface, MultiPolygon, Point2 } from '../../doc/types.js';
import { toOutline } from '../../grammar/line.js';
import { containsPoint } from '../../grammar/polygon.js';
import { vkey } from './cells.js';

export function constrainedSurface(
  footprint: MultiPolygon, elevationOf: (p: Point2) => number, interior: [number, number, number][],
): GroundSurface {
  const points: [number, number, number][] = [];
  const index = new Map<string, number>();
  const add = (x: number, z: number, y: number) => {
    const k = vkey([x, z]);
    const found = index.get(k);
    if (found !== undefined) return found;
    index.set(k, points.length);
    points.push([x, z, y]);
    return points.length - 1;
  };
  const edges: [number, number][] = [];
  for (const poly of footprint) for (const ring of poly) {
    const ids = ring.map(p => add(p[0], p[1], elevationOf(p)));
    for (let i = 0; i < ids.length; i++) {
      const a = ids[i], b = ids[(i + 1) % ids.length];
      if (a !== b) edges.push([a, b]);
    }
  }
  const boundaryCount = points.length;
  // Interior points must sit well inside. One on a boundary edge makes the constrainer reject
  // the edge (losing all interior detail); one just inside it, at a different height, makes a
  // near-vertical sliver (e.g. a river-bed point 0.8 m from the bank).
  const MIN_INSET = 1.5;
  for (const [x, z, y] of interior) {
    if (index.has(vkey([x, z]))) continue;
    if (containsPoint(footprint, [x, z]) && toOutline(footprint, [x, z]) > MIN_INSET) add(x, z, y);
  }

  const keep = (tri: number[]): boolean => {
    const cx = (points[tri[0]][0] + points[tri[1]][0] + points[tri[2]][0]) / 3;
    const cz = (points[tri[0]][1] + points[tri[1]][1] + points[tri[2]][1]) / 3;
    return containsPoint(footprint, [cx, cz]);
  };

  try {
    const del = new Delaunator(points.flatMap(p => [p[0], p[1]]));
    new Constrainautor(del, edges);
    const triangles: [number, number, number][] = [];
    for (let t = 0; t < del.triangles.length; t += 3) {
      const tri: [number, number, number] = [del.triangles[t], del.triangles[t + 1], del.triangles[t + 2]];
      if (keep(tri)) triangles.push(tri);
    }
    return { points, triangles: withinRim(triangles, edges) };
  } catch {
    // Rare shapes the constrainer rejects (e.g. a self-touching boundary): ear-clip the
    // footprint without interior points, so the region still gets a surface.
    const triangles: [number, number, number][] = [];
    for (const poly of footprint) {
      const flat: number[] = [], holes: number[] = [], ids: number[] = [];
      poly.forEach((ring, r) => {
        if (r > 0) holes.push(flat.length / 2);
        for (const p of ring) { flat.push(p[0], p[1]); ids.push(index.get(vkey(p))!); }
      });
      const tri = earcut(flat, holes);
      for (let t = 0; t < tri.length; t += 3) triangles.push([ids[tri[t]], ids[tri[t + 1]], ids[tri[t + 2]]]);
    }
    return { points: points.slice(0, boundaryCount), triangles };
  }
}

/** Less the slivers outside the outline: where three of its points are all but in line, the middle one may leave a triangle
 *  with no width between it and the other two, which stands on edge where their heights differ. It has a side that's neither
 *  on the outline nor shared. */
function withinRim(triangles: [number, number, number][], outline: [number, number][]): [number, number, number][] {
  const key = (i: number, j: number) => (i < j ? `${i},${j}` : `${j},${i}`), rim = new Set(outline.map(([i, j]) => key(i, j)));
  const sidesOf = ([i, j, k]: [number, number, number]) => [key(i, j), key(j, k), key(k, i)];
  for (;;) {
    const uses = new Map<string, number>();
    for (const t of triangles) for (const e of sidesOf(t)) uses.set(e, (uses.get(e) ?? 0) + 1);
    const left = triangles.filter(t => sidesOf(t).every(e => rim.has(e) || uses.get(e)! > 1));
    if (left.length === triangles.length) return left;
    triangles = left;
  }
}

/** A flat (height 0) surface for a footprint (water's is drawn from its outline alone). */
export function flatSurface(footprint: MultiPolygon): GroundSurface {
  return constrainedSurface(footprint, () => 0, []);
}
