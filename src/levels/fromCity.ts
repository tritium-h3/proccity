// The bridge's lot side: a city lot as a lot's top-level context (2026-12-06-lot-layout-design.md).
// City rings keep their interior on the left (outward to the right); footprints run the other way, so
// rings are reversed. Each edge's character (`edges`, from the lots stage: A, C, L for a road, - for
// another lot, o for open land) becomes its side's facing, at distance 0: the lot line. A concave lot is
// broken into convex parts and laid out on its largest part facing a street (the rest stays lot
// ground). Pure.

import earcut from 'earcut';
import { convex } from './compound.js';
import type { Context, Facing, Footprint, P2 } from './types.js';

const FACING: Record<string, Facing> = { A: 'street-A', C: 'street-C', L: 'street-L', '-': 'neighbor', o: 'open' };
/** corners turning less than this (degrees) are straightened out */
const STRAIGHT = 3;
/** sides shorter than this (m) are folded into a neighbor */
const SHORT = 0.3;

const len = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

interface Edge { p: P2; facing: Facing }

/** Corners that barely turn, and sides too short to matter, folded away: the longer side's
 *  facing holds. */
function simplify(ring: Edge[]): Edge[] {
  const r = [...ring];
  for (let changed = true; changed && r.length > 3;) {
    changed = false;
    for (let k = 0; k < r.length && r.length > 3; k++) {
      const n = r.length, prev = r[(k + n - 1) % n], cur = r[k], next = r[(k + 1) % n];
      const a = prev.p, b = cur.p, c = next.p;
      const turn = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]))) * 180 / Math.PI;
      if (turn < STRAIGHT || len(b, c) < SHORT) {
        // drop corner k: sides k-1 (prev → cur) and k (cur → next) become one
        if (len(b, c) > len(a, b)) prev.facing = cur.facing;
        r.splice(k, 1);
        changed = true;
        break;
      }
    }
  }
  return r;
}

/** Convex parts of a simple polygon (in footprint order): triangles merged while they stay convex
 *  (Hertel–Mehlhorn), each corner with the facing of the side starting there (`open` along a cut). */
function convexParts(ring: Edge[]): Edge[][] {
  const flat = ring.flatMap(e => e.p), tri = earcut(flat);
  let parts: number[][] = [];
  for (let t = 0; t < tri.length; t += 3) {
    // footprint order: negative signed area
    const [i, j, k] = [tri[t], tri[t + 1], tri[t + 2]];
    const s = (ring[j].p[0] - ring[i].p[0]) * (ring[k].p[1] - ring[i].p[1]) - (ring[j].p[1] - ring[i].p[1]) * (ring[k].p[0] - ring[i].p[0]);
    parts.push(s < 0 ? [i, j, k] : [i, k, j]);
  }
  const poly = (ids: number[]) => ids.map(i => ring[i].p);
  for (let merged = true; merged;) {
    merged = false;
    outer: for (let a = 0; a < parts.length; a++) for (let b = a + 1; b < parts.length; b++) {
      const A = parts[a], B = parts[b];
      for (let x = 0; x < A.length; x++) for (let y = 0; y < B.length; y++) {
        if (A[x] !== B[(y + 1) % B.length] || A[(x + 1) % A.length] !== B[y]) continue;
        const ids = [...Array.from({ length: A.length }, (_, k) => A[(x + 1 + k) % A.length]), ...Array.from({ length: B.length - 2 }, (_, k) => B[(y + 2 + k) % B.length])];
        if (!convex(poly(ids))) continue;
        parts = [...parts.slice(0, a), ids, ...parts.slice(a + 1, b), ...parts.slice(b + 1)];
        merged = true;
        break outer;
      }
    }
  }
  const n = ring.length;
  return parts.map(ids => ids.map((i, k) => ({ p: ring[i].p, facing: ids[(k + 1) % ids.length] === (i + 1) % n ? ring[i].facing : 'open' as Facing })));
}

const area = (pts: P2[]) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

export interface LotInput {
  /** in the lot's own plane: around `origin` */
  footprint: Footprint;
  context: Context;
  /** where the footprint's (0, 0) is in the city */
  origin: P2;
  /** the side the city's `front` category runs along (its longest), if any */
  front?: number;
}

/** A city lot's outer ring (as the lots stage stores it, interior on the left) and its `edges`, as
 *  a lot's footprint and context; null if nothing usable is left. */
export function lotFromCity(cityRing: P2[], edges: string, front?: string): LotInput | null {
  const n = cityRing.length;
  if (n < 3 || edges.length < n) return null;
  // Reversed: footprint side k runs over city edge n - 2 - k, the other way.
  let ring: Edge[] = Array.from({ length: n }, (_, k) => ({ p: cityRing[n - 1 - k], facing: FACING[edges[(2 * n - 2 - k) % n]] ?? 'open' }));
  ring = simplify(ring);
  if (ring.length < 3) return null;
  // A concave lot: the largest part that faces a street, else the largest.
  const street = (es: Edge[]) => es.some(e => e.facing.startsWith('street-')) ? 1 : 0;
  const part = convex(ring.map(e => e.p)) ? ring
    : convexParts(ring).sort((a, b) => street(b) - street(a) || area(b.map(e => e.p)) - area(a.map(e => e.p)))[0];
  if (!part || part.length < 3) return null;
  const pts = part.map(e => e.p), origin: P2 = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  const footprint = pts.map(p => [p[0] - origin[0], p[1] - origin[1]] as P2);
  const context: Context = { sides: part.map(e => ({ facing: e.facing, distance: 0 })), entrances: [] };
  let best = -1;
  if (front) for (let i = 0; i < part.length; i++) if (part[i].facing === FACING[front] && (best < 0 || len(pts[i], pts[(i + 1) % pts.length]) > len(pts[best], pts[(best + 1) % pts.length]))) best = i;
  return { footprint, context, origin, ...(best >= 0 ? { front: best } : {}) };
}
