// The ground's triangles as drawn, by place: what lies on them is cut along them, so it follows the ground
// exactly. (Ribbons sampled at intervals floated over it or sank into it.) Pure.

import type { Point2 } from '../../doc/types.js';

export interface DrawnGround { pos: ArrayLike<number>; tris: ArrayLike<number>; normals: ArrayLike<number>; weights: ArrayLike<number> }
/** A point of the ground, by its triangle's corners and their shares. */
export interface Spot { p: Point2; y: number; corners: [number, number, number]; shares: [number, number, number] }

const CELL = 50; // m

export class GroundIndex {
  private cells = new Map<string, number[]>();
  constructor(readonly g: DrawnGround) {
    for (let t = 0; t < g.tris.length; t += 3) {
      const [a, b, c] = this.flat(t);
      for (let i = Math.floor(Math.min(a[0], b[0], c[0]) / CELL); i <= Math.floor(Math.max(a[0], b[0], c[0]) / CELL); i++)
        for (let j = Math.floor(Math.min(a[1], b[1], c[1]) / CELL); j <= Math.floor(Math.max(a[1], b[1], c[1]) / CELL); j++) {
          const k = `${i},${j}`, l = this.cells.get(k);
          if (l) l.push(t); else this.cells.set(k, [t]);
        }
    }
  }

  private flat(t: number): [Point2, Point2, Point2] {
    const { pos, tris } = this.g, at = (k: number): Point2 => [pos[tris[t + k] * 3], pos[tris[t + k] * 3 + 2]];
    return [at(0), at(1), at(2)];
  }
  private near(pts: Point2[]): Set<number> {
    const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]), out = new Set<number>();
    for (let i = Math.floor(Math.min(...xs) / CELL); i <= Math.floor(Math.max(...xs) / CELL); i++)
      for (let j = Math.floor(Math.min(...zs) / CELL); j <= Math.floor(Math.max(...zs) / CELL); j++)
        for (const t of this.cells.get(`${i},${j}`) ?? []) out.add(t);
    return out;
  }
  private spot(t: number, tri: [Point2, Point2, Point2], p: Point2): Spot {
    const { pos, tris } = this.g, corners: Spot['corners'] = [tris[t], tris[t + 1], tris[t + 2]], shares = sharesOf(tri, p);
    return { p, corners, shares, y: shares.reduce((s, w, i) => s + w * pos[corners[i] * 3 + 1], 0) };
  }

  /** A convex shape cut along the ground's triangles; a segment (two points) into its stretches. */
  cut(shape: Point2[]): Spot[][] {
    const out: Spot[][] = [];
    for (const t of this.near(shape)) {
      const tri = this.flat(t), way = Math.sign(cross(tri[0], tri[1], tri[2]));
      if (!way) continue;
      let left = shape;
      for (let k = 0; k < 3 && left.length; k++) left = clip(left, tri[k], tri[(k + 1) % 3], way);
      if (left.length < Math.min(3, shape.length)) continue;
      if (left.length > 2 ? Math.abs(areaOf(left)) < 1e-6 : Math.hypot(left[1][0] - left[0][0], left[1][1] - left[0][1]) < 1e-4) continue;
      out.push(left.map(p => this.spot(t, tri, p)));
    }
    return out;
  }

  /** The ground's height at a point; null off it. */
  at(p: Point2): number | null {
    for (const t of this.near([p])) { const tri = this.flat(t); if (cross(...tri) && sharesOf(tri, p).every(s => s >= -1e-6)) return this.spot(t, tri, p).y; }
    return null;
  }
}

const cross = (a: Point2, b: Point2, c: Point2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const areaOf = (r: Point2[]) => { let s = 0; for (let i = 1; i + 1 < r.length; i++) s += cross(r[0], r[i], r[i + 1]); return s / 2; };
export function sharesOf([a, b, c]: [Point2, Point2, Point2], p: Point2): [number, number, number] {
  const d = cross(a, b, c), u = cross(p, b, c) / d, v = cross(a, p, c) / d;
  return [u, v, 1 - u - v];
}
/** What's on the inner side of the line from a to b. */
function clip(shape: Point2[], a: Point2, b: Point2, way: number): Point2[] {
  const side = (p: Point2) => cross(a, b, p) * way, open = shape.length === 2, out: Point2[] = [];
  for (let i = 0; i < shape.length; i++) {
    const p = shape[i], q = shape[(i + 1) % shape.length], sp = side(p), sq = side(q);
    if (sp >= 0) out.push(p);
    if (open && i) break;
    if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const k = sp / (sp - sq); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
  }
  return out;
}
