// Compounds: several convex parts meeting edge to edge, handed on as one piece
// (2026-12-06-lot-layout-design.md). Lot layout cuts a lot with the convex operations, then groups
// some of the pieces into one footprint ("these parts are one house"); the level given it takes it
// apart into wings. Pure.

import { area, sideAxes } from './shape.js';
import type { Join, P2, Shape, Side, Span, WingPlan } from './types.js';

const EPS = 1e-6;
/** how far apart parts that meet may be once a building is stored, its corners rounded, m */
export const STORED = 1e-3;
const near = (a: P2, b: P2) => Math.abs(a[0] - b[0]) < EPS && Math.abs(a[1] - b[1]) < EPS;
const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const len = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Whether a polygon is convex, in the footprints' order (collinear corners allowed). */
export function convex(poly: P2[]): boolean {
  const n = poly.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) if (cross(poly[i], poly[(i + 1) % n], poly[(i + 2) % n]) > EPS * Math.max(1, len(poly[i], poly[(i + 1) % n]))) return false;
  return true;
}

/** Two sides end to end in a straight line, as one: the first's facing, the entrances and joins
 *  of both, the second's shifted by the first's length. */
function joinSides(a: Side, b: Side, la: number): Side {
  const shift = <T extends Span>(x: T): T => ({ ...x, left: x.left + la, right: x.right + la });
  const joins = [...(a.joins ?? []), ...(b.joins ?? []).map(shift)];
  // a stretch that was against another piece takes after the rest
  const like = a.facing === 'inside' ? b : a;
  return { facing: like.facing, distance: like.distance, entrances: [...a.entrances, ...b.entrances.map(shift)], ...(joins.length ? { joins } : {}) };
}

/** Drops corners where a side carries straight on. */
function straighten(s: Shape): Shape {
  const poly = [...s.poly], sides = [...s.sides];
  for (let k = 0; k < poly.length && poly.length > 3;) {
    const n = poly.length, prev = (k + n - 1) % n, next = (k + 1) % n;
    const a = poly[prev], b = poly[k], c = poly[next];
    const straight = Math.abs(cross(a, b, c)) < EPS * Math.max(1, len(a, c)) && (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0;
    if (!straight) { k++; continue; }
    sides[prev] = joinSides(sides[prev], sides[k], len(a, b));
    poly.splice(k, 1); sides.splice(k, 1);
    k = 0;
  }
  return { ...s, poly, sides };
}

/** Two parts sharing a whole side as one, if what they make is convex; else null. */
function merge(A: Shape, B: Shape): Shape | null {
  if (Math.abs(A.low - B.low) > EPS || Math.abs(A.high - B.high) > EPS) return null;
  const nA = A.poly.length, nB = B.poly.length;
  for (let i = 0; i < nA; i++) for (let j = 0; j < nB; j++) {
    if (!near(A.poly[i], B.poly[(j + 1) % nB]) || !near(A.poly[(i + 1) % nA], B.poly[j])) continue;
    const poly: P2[] = [], sides: Side[] = [];
    for (let k = 1; k <= nA; k++) poly.push(A.poly[(i + k) % nA]);
    for (let k = 2; k < nB; k++) poly.push(B.poly[(j + k) % nB]);
    for (let k = 1; k < nA; k++) sides.push(A.sides[(i + k) % nA]);
    for (let k = 1; k < nB; k++) sides.push(B.sides[(j + k) % nB]);
    if (!convex(poly)) return null;
    return straighten({ poly, low: A.low, high: A.high, sides });
  }
  return null;
}

/** Where side j of `q` lies along side i of `p`, facing it (the two meet there, no farther apart than `apart`), or null. */
function meeting(p: Shape, i: number, q: Shape, j: number, apart = EPS): Span | null {
  const P = sideAxes(p.poly, i), Q = sideAxes(q.poly, j);
  if (P.d[0] * Q.d[0] + P.d[1] * Q.d[1] > -1 + (apart > EPS ? 1e-6 : 1e-9)) return null;
  const off = (x: P2) => (x[0] - P.a[0]) * P.n[0] + (x[1] - P.a[1]) * P.n[1];
  const along = (x: P2) => (x[0] - P.a[0]) * P.d[0] + (x[1] - P.a[1]) * P.d[1];
  const c = Q.a, d = q.poly[(j + 1) % q.poly.length];
  if (Math.abs(off(c)) > apart || Math.abs(off(d)) > apart) return null;
  const left = Math.max(0, Math.min(along(c), along(d))), right = Math.min(P.L, Math.max(along(c), along(d)));
  return right - left > EPS ? { left, right } : null;
}

/** Convex pieces meeting edge to edge, as one piece: parts sharing a whole side are merged where
 *  that stays convex (two pieces end to end in a line are one wing), and each part's sides record
 *  where the others meet them (`joins`; a side met along its whole length faces `inside`). One
 *  part left: that part. Throws if the pieces overlap or don't all meet. */
export function group(shapes: Shape[]): Shape {
  let parts: Shape[] = shapes.filter(s => s.poly.length >= 3 && area(s.poly) > 1e-9)
    .map(s => ({ ...s, sides: s.sides.map((x): Side => ({ facing: x.facing, distance: x.distance, entrances: x.entrances })) }));
  if (!parts.length) throw new Error('group: nothing to group');
  for (let merged = true; merged;) {
    merged = false;
    for (let a = 0; a < parts.length && !merged; a++) for (let b = a + 1; b < parts.length && !merged; b++) {
      const m = merge(parts[a], parts[b]) ?? merge(parts[b], parts[a]);
      if (m) { parts = [...parts.slice(0, a), m, ...parts.slice(a + 1, b), ...parts.slice(b + 1)]; merged = true; }
    }
  }
  if (parts.length === 1) return parts[0];
  // Who meets whom, and where.
  const met = parts.map(p => p.sides.map(() => [] as Span[]));
  const linked = parts.map(() => new Set<number>());
  for (let a = 0; a < parts.length; a++) for (let b = 0; b < parts.length; b++) {
    if (a === b) continue;
    for (let i = 0; i < parts[a].poly.length; i++) for (let j = 0; j < parts[b].poly.length; j++) {
      const span = meeting(parts[a], i, parts[b], j);
      if (span) { met[a][i].push(span); linked[a].add(b); }
    }
  }
  // Every part reachable from the first.
  const seen = new Set([0]), todo = [0];
  while (todo.length) for (const b of linked[todo.pop()!]) if (!seen.has(b)) { seen.add(b); todo.push(b); }
  if (seen.size !== parts.length) throw new Error('group: the pieces don\'t all meet');
  const out = parts.map((p, a) => ({
    ...p,
    sides: p.sides.map((x, i): Side => {
      const spans = met[a][i].sort((u, v) => u.left - v.left);
      if (!spans.length) return x;
      const L = sideAxes(p.poly, i).L, covered = spans.reduce((t, s) => t + s.right - s.left, 0);
      if (covered >= L - EPS) return { facing: 'inside', distance: 0, entrances: [] };
      return { ...x, joins: spans };
    }),
  }));
  return { poly: [], low: out[0].low, high: out[0].high, sides: [], parts: out };
}

/** The stretches of a side no other part meets, longest first. */
export function openSpans(s: Shape, i: number): Span[] {
  const L = sideAxes(s.poly, i).L, out: Span[] = [];
  let at = 0;
  for (const j of [...(s.sides[i].joins ?? [])].sort((a, b) => a.left - b.left)) {
    if (j.left - at > EPS) out.push({ left: at, right: j.left });
    at = Math.max(at, j.right);
  }
  if (L - at > EPS) out.push({ left: at, right: L });
  return out.sort((a, b) => b.right - b.left - (a.right - a.left));
}

/** Each join told what stands there: the plan of the part that does, with the sides where it meets others carried on. */
export function withPlans(s: Shape, planOf: (part: Shape, index: number) => WingPlan): Shape {
  const parts = s.parts;
  if (!parts) return s;
  const plans = parts.map(planOf);
  return { ...s, parts: parts.map((p, a) => ({ ...p, sides: p.sides.map((x, i): Side => (x.joins ? { ...x, joins: x.joins.map((j): Join => {
    const b = parts.findIndex((q, b) => b !== a && q.poly.some((_, k) => { const m = meeting(p, i, q, k, STORED); return m && m.left < j.right - EPS && m.right > j.left + EPS; }));
    return b < 0 ? j : { ...j, wing: plans[b] };
  }) } : x)) })) };
}
