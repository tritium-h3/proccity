// A piece's outline as runs, by what lies beyond it: whatever kinds its caller tells apart (a neighbor, for the
// streets along a border; open land, which blocks meet with a rough edge and roads may end on).

import type { MultiPolygon, Point2 } from '../../doc/types.js';

export interface Run { points: Point2[]; kind: string }

const ON = 1; // m off an edge a corner may be and still lie on it
const CELL = 100; // m

/** The corners of what may lie beyond an outline, and which of them lie along an edge: what's beyond it can change there. */
export function cornersOf(others: MultiPolygon[]): (a: Point2, b: Point2) => Point2[] {
  const cells = new Map<string, Point2[]>();
  for (const p of others.flat(2).flat()) { const k = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`, l = cells.get(k); if (l) l.push(p); else cells.set(k, [p]); }
  return (a, b) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz), found: { t: number; p: Point2 }[] = [];
    if (L <= 2 * ON) return [];
    const at = (v: number) => Math.floor(v / CELL);
    for (let x = at(Math.min(a[0], b[0]) - ON); x <= at(Math.max(a[0], b[0]) + ON); x++) for (let z = at(Math.min(a[1], b[1]) - ON); z <= at(Math.max(a[1], b[1]) + ON); z++) for (const p of cells.get(`${x},${z}`) ?? []) {
      const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L, off = Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / L;
      if (t > ON && t < L - ON && off <= ON) found.push({ t, p: [a[0] + (dx * t) / L, a[1] + (dz * t) / L] });
    }
    found.sort((u, v) => u.t - v.t);
    return found.filter((f, i) => !i || f.t - found[i - 1].t > ON).map(f => f.p);
  };
}

/** Each ring of the footprint as runs of like edges, classified at each edge's midpoint, once it's divided at the
 *  corners of what's beyond (`cornersOf`). */
export function classifyBoundary(sb: MultiPolygon, kindAt: (mid: Point2, outward: Point2) => string, corners: (a: Point2, b: Point2) => Point2[] = () => []): Run[][] {
  const out: Run[][] = [];
  for (const poly of sb) for (const outline of poly) {
    const ring = outline.flatMap((p, i) => [p, ...corners(p, outline[(i + 1) % outline.length])]);
    const n = ring.length;
    const kinds: string[] = [];
    for (let i = 0; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      // Rings keep the interior on their left (outer CCW, holes CW), so outward is to the right.
      kinds.push(kindAt([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]));
    }
    // Start at a change of kind, so no run wraps round the ring's first vertex.
    const s = kinds.findIndex((k, i) => k !== kinds[(i + n - 1) % n]);
    if (s < 0) { out.push([{ points: [...ring, ring[0]], kind: kinds[0] }]); continue; }
    const runs: Run[] = [];
    for (let j = 0; j < n; j++) {
      const i = (s + j) % n;
      const last = runs[runs.length - 1];
      if (!last || last.kind !== kinds[i]) runs.push({ points: [ring[i], ring[(i + 1) % n]], kind: kinds[i] });
      else last.points.push(ring[(i + 1) % n]);
    }
    out.push(runs);
  }
  return out;
}

/** The runs of one kind, as polylines. */
export const runsOf = (rings: Run[][], kind: string): Point2[][] => rings.flat().filter(r => r.kind === kind).map(r => r.points);
