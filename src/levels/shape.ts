// Shapes and the operations that divide them (the building grammar's split operators). Every
// operation's pieces tile what they came from, and each piece's sides carry the part of the
// context they share with the parent: a piece's side that lies along a parent's side keeps that
// side's facing and the entrances wholly on it (shifted into the piece's own measures); a side
// along a cut faces `inside`. Pure.

import { frame, ModelBuilder, type Frame } from './mesh.js';
import type { Context, Footprint, Join, Material, Opening, P2, Shape, Side } from './types.js';

const EPS = 1e-7;
const INSIDE: Side = { facing: 'inside', distance: 0, entrances: [] };

const sub = (a: P2, b: P2): P2 => [a[0] - b[0], a[1] - b[1]];
const dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];
const len = (a: P2) => Math.hypot(a[0], a[1]);

/** Absolute meters, or a relative weight of what remains (`'1r'`). */
export type Size = number | `${number}r`;

const isRel = (s: Size): s is `${number}r` => typeof s === 'string';
const weight = (s: `${number}r`) => Number(s.slice(0, -1));

/** Piece lengths along an extent. With no relative sizes, the last piece absorbs any slack. */
export function resolveSizes(extent: number, sizes: Size[]): number[] {
  const abs = sizes.reduce<number>((t, s) => t + (isRel(s) ? 0 : s), 0);
  if (abs > extent + 1e-9) throw new Error(`split: absolute sizes (${abs}) exceed extent (${extent})`);
  const rel = sizes.filter(isRel);
  const totalW = rel.reduce((t, s) => t + weight(s), 0);
  const lengths = sizes.map(s => (isRel(s) ? ((extent - abs) * weight(s)) / totalW : s));
  if (rel.length === 0 && lengths.length) lengths[lengths.length - 1] += extent - abs;
  return lengths;
}

/** Unit direction of side i, its outward normal and its length. */
export function sideAxes(poly: P2[], i: number): { a: P2; d: P2; n: P2; L: number } {
  const a = poly[i], b = poly[(i + 1) % poly.length], L = len(sub(b, a));
  const d: P2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
  return { a, d, n: [-d[1], d[0]], L };
}

/** Area of a polygon (positive whichever way round). */
export function area(poly: P2[]): number {
  let s = 0;
  for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(s) / 2;
}

/** A shape's convex parts: its own, or itself. */
export const partsOf = (s: Shape): Shape[] => s.parts ?? [s];
export const volume = (s: Shape): number => partsOf(s).reduce((t, p) => t + area(p.poly) * (p.high - p.low), 0);
export const isEmpty = (s: Shape): boolean => s.parts ? s.parts.every(isEmpty) : s.poly.length < 3 || area(s.poly) < 1e-9 || s.high - s.low < 1e-9;
const single = (s: Shape, what: string) => { if (s.parts) throw new Error(`${what} takes a single convex part: take a compound apart first (partsOf)`); };

/** The description's footprint and context as the derivation's first shape. */
export function startShape(fp: Footprint, ctx: Context, low: number, high: number): Shape {
  return {
    poly: fp.map(p => [p[0], p[1]] as P2), low, high,
    sides: ctx.sides.map((s, i) => ({
      facing: s.facing, distance: s.distance,
      entrances: ctx.entrances.filter(e => e.side === i).map(e => ({ left: e.left, right: e.right, low: e.low, high: e.high, kind: e.kind, main: e.main })).sort((a, b) => a.left - b.left),
    })),
  };
}

/** The entrances of a side that lie wholly within [from, from + L], shifted to start at 0. */
function within(es: Opening[], from: number, L: number): Opening[] {
  return es.filter(e => e.left - from >= -1e-6 && e.right - from <= L + 1e-6)
    .map(e => ({ ...e, left: e.left - from, right: e.right - from }));
}

/** Where others stand on the stretch [from, from + L] of a side, in its own measures. */
function joinsIn(js: Join[] | undefined, from: number, L: number): { joins?: Join[] } {
  const some = (js ?? []).map(j => ({ ...j, left: Math.max(0, j.left - from), right: Math.min(L, j.right - from) })).filter(j => j.right - j.left > 1e-6);
  return some.length ? { joins: some } : {};
}

/** The part of a shape where f(p) ≤ 0, f linear (`g·p - c`). Sutherland–Hodgman, each output
 *  vertex tagged with the parent side (and how far along it) that starts there. */
export function clip(s: Shape, g: P2, c: number): Shape {
  single(s, 'clip');
  const f = (p: P2) => dot(g, p) - c;
  const out: { p: P2; side: number; off: number }[] = [];
  const n = s.poly.length;
  for (let i = 0; i < n; i++) {
    const a = s.poly[i], b = s.poly[(i + 1) % n], fa = f(a), fb = f(b);
    const aIn = fa <= EPS, bIn = fb <= EPS;
    if (aIn) out.push({ p: a, side: i, off: 0 });
    if (aIn !== bIn) {
      const t = fa / (fa - fb), x: P2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      // Leaving: the cut starts here. Entering: the rest of side i does.
      if (aIn) out.push({ p: x, side: -1, off: 0 });
      else out.push({ p: x, side: i, off: len(sub(x, a)) });
    }
  }
  // Drop zero-length sides (a vertex on the line).
  const v = out.filter((o, k) => len(sub(out[(k + 1) % out.length].p, o.p)) > 1e-9);
  if (v.length < 3) return { poly: [], low: s.low, high: s.high, sides: [] };
  return {
    poly: v.map(o => o.p), low: s.low, high: s.high,
    sides: v.map((o, k) => {
      if (o.side < 0) return INSIDE;
      const p = s.sides[o.side], L = len(sub(v[(k + 1) % v.length].p, o.p));
      return { facing: p.facing, distance: p.distance, entrances: within(p.entrances, o.off, L), ...joinsIn(p.joins, o.off, L) };
    }),
  };
}

/** Pieces stacked by height (sizes in m or `'1r'` weights, as the city grammar's). A piece keeps
 *  the entrances that start within it, and those that start at its top: they're reached across
 *  it (steps, a stair). */
export function splitHeight(s: Shape, sizes: Size[]): Shape[] {
  if (s.parts) {
    const each = s.parts.map(p => splitHeight(p, sizes));
    return each[0].map((first, k) => ({ poly: [], low: first.low, high: first.high, sides: [], parts: each.map(e => e[k]) }));
  }
  let at = s.low;
  return resolveSizes(s.high - s.low, sizes).map((h, k, all) => {
    const low = at, high = k === all.length - 1 ? s.high : at + h;
    at = high;
    const keep = (e: Opening) => (e.low >= low - 1e-6 && e.low < high - 1e-6) || Math.abs(e.low - high) <= 1e-6;
    return { poly: s.poly, low, high, sides: s.sides.map(x => ({ ...x, entrances: x.entrances.filter(keep) })) };
  });
}

/** Pieces side by side along side `i`, cut square to it. Sizes run over the shape's whole extent
 *  along the side, from its least. A cut that would fall inside a kept span (by default the
 *  side's entrances) moves to the span's nearer end. Pieces are in order; one may be empty. */
export function splitAlong(s: Shape, i: number, sizes: Size[], keep?: [number, number][]): Shape[] {
  const { a, d } = sideAxes(s.poly, i), us = s.poly.map(p => dot(sub(p, a), d));
  const u0 = Math.min(...us), u1 = Math.max(...us);
  const spans = keep ?? s.sides[i].entrances.map(e => [e.left, e.right] as [number, number]);
  const cuts: number[] = [];
  let at = u0;
  for (const l of resolveSizes(u1 - u0, sizes).slice(0, -1)) {
    at += l;
    let c = at;
    for (const [l0, r0] of spans) if (c > l0 + 1e-6 && c < r0 - 1e-6) c = c - l0 < r0 - c ? l0 : r0;
    cuts.push(Math.max(cuts.at(-1) ?? u0, c));
  }
  const ad = dot(a, d), bounds = [u0, ...cuts, u1];
  return bounds.slice(0, -1).map((lo, k) => {
    // lo ≤ u ≤ hi, with u = p·d - a·d
    const hi = bounds[k + 1];
    if (hi - lo < 1e-9) return { poly: [], low: s.low, high: s.high, sides: [] };
    let piece = s;
    if (k > 0) piece = clip(piece, [-d[0], -d[1]], -(lo + ad));
    if (k < bounds.length - 2) piece = clip(piece, d, hi + ad);
    return piece;
  });
}

/** The ring between a shape's outline and its outline moved in by `depth` (one a side, or one
 *  for all), and what's inside it. Ring pieces meet on the lines joining old and new corners
 *  (mitered when the depths are equal), so they tile with no overlap. Ring piece i is
 *  [p_i, p_i+1, q_i+1, q_i]: its side 0 is the parent's side i; its others face `inside`. */
function ring(s: Shape, depth: number | number[]) {
  single(s, 'a ring');
  const n = s.poly.length, ds = typeof depth === 'number' ? s.poly.map(() => depth) : depth;
  const lines = s.poly.map((_, i) => { const { a, d, n: nn } = sideAxes(s.poly, i); return { p: [a[0] - nn[0] * ds[i], a[1] - nn[1] * ds[i]] as P2, d }; });
  const q = s.poly.map((_, i) => {
    const A = lines[(i + n - 1) % n], B = lines[i];
    const den = A.d[0] * B.d[1] - A.d[1] * B.d[0];
    const t = ((B.p[0] - A.p[0]) * B.d[1] - (B.p[1] - A.p[1]) * B.d[0]) / den;
    return [A.p[0] + A.d[0] * t, A.p[1] + A.d[1] * t] as P2;
  });
  const pieces: Shape[] = s.poly.map((p, i) => {
    const j = (i + 1) % n;
    if (ds[i] < 1e-9) return { poly: [], low: s.low, high: s.high, sides: [] };
    return { poly: [p, s.poly[j], q[j], q[i]], low: s.low, high: s.high, sides: [s.sides[i], INSIDE, INSIDE, INSIDE] };
  });
  return { pieces, q, ds };
}

/** A ring of walls `depth` deep round an inner volume (whose sides all face `inside`): what a
 *  face is, a wall volume with its side's context. */
export function shell(s: Shape, depth: number): { walls: Shape[]; inner: Shape } {
  const { pieces, q } = ring(s, depth);
  return { walls: pieces, inner: { poly: q, low: s.low, high: s.high, sides: q.map(() => INSIDE) } };
}

/** Where a point is no farther in past side i of `A` (counted from `a` in from it) than past side j of `B` (from `b`): as `clip` takes it. */
export function nearer(A: P2[], i: number, a: number, B: P2[], j: number, b: number): [P2, number] {
  const p = sideAxes(A, i), q = sideAxes(B, j);
  return [sub(q.n, p.n), dot(q.a, q.n) - dot(p.a, p.n) + a - b];
}

/** A story's walls: each stands back from its side of the outline by its `depth`, is `thick`, and has the space in front
 *  of it out to the outline. Two meet on the line where their faces do. A side against the rest of the building
 *  (`inside`) has no wall, and the others run square up to it. Side 0 of each is its stretch of the outline. */
export function wallsOf(s: Shape, depth: number[], thick: number): { walls: { shape: Shape; side: number }[]; inner: Shape } {
  return stripsAlong(s, s.poly.map((_, i) => i).filter(i => s.sides[i].facing !== 'inside'), depth, thick);
}

/** The strips along some of a shape's sides, `depth` and `thick` deep, two that meet divided on the line between them, and
 *  what's left inside. Side 0 of each is its stretch of the outline. */
export function stripsAlong(s: Shape, own: number[], depth: number[], thick: number): { walls: { shape: Shape; side: number }[]; inner: Shape } {
  single(s, 'what has strips along it');
  const walls = own.map(i => {
    const turn = <T>(xs: T[]) => [...xs.slice(i), ...xs.slice(0, i)];
    let w: Shape = { ...s, poly: turn(s.poly), sides: turn(s.sides) };
    for (const k of own) if (k !== i && w.poly.length) w = clip(w, ...nearer(s.poly, i, depth[i], s.poly, k, depth[k]));
    return { shape: w.poly.length ? inset(w, 0, depth[i] + thick).front : w, side: i };
  });
  let inner = s;
  for (const i of own) if (inner.poly.length) { const { a, n } = sideAxes(s.poly, i); inner = clip(inner, n, dot(a, n) - depth[i] - thick); }
  return { walls, inner };
}

/** The shape moved in from each side by its depth: the core still faces what the shape faced
 *  (farther by the depth), with its entrances carried straight across; the ring between is
 *  the room it leaves (eaves, steps, a yard within the footprint). */
export function setback(s: Shape, depth: number | number[]): { ring: Shape[]; core: Shape } {
  const { pieces, q, ds } = ring(s, depth);
  return {
    ring: pieces,
    core: {
      poly: q, low: s.low, high: s.high,
      sides: s.sides.map((x, i) => {
        const { a, d } = sideAxes(s.poly, i), off = dot(sub(q[i], a), d), L = len(sub(q[(i + 1) % q.length], q[i]));
        return { facing: x.facing, distance: x.distance + ds[i], entrances: within(x.entrances, off, L) };
      }),
    },
  };
}

/** The shape split into the layer within `depth` of side i (`front`) and the rest (`back`). */
export function inset(s: Shape, i: number, depth: number): { front: Shape; back: Shape } {
  const { a, n } = sideAxes(s.poly, i), an = dot(a, n);
  // distance out from the side: p·n - a·n; front where it's ≥ -depth
  return { front: clip(s, [-n[0], -n[1]], depth - an), back: clip(s, n, an - depth) };
}

/** The side facing out (not `inside`) that's longest, or -1. */
export function outerSide(s: Shape): number {
  let best = -1, bestL = 0;
  s.sides.forEach((x, i) => { const L = sideAxes(s.poly, i).L; if (x.facing !== 'inside' && L > bestL) { best = i; bestL = L; } });
  return best;
}

/** A frame along side i of a shape: u along it from its first corner, v up, d outwards. */
export function shapeFrame(s: Shape, i: number): { F: Frame; L: number } {
  const { a, d, L } = sideAxes(s.poly, i);
  return { F: frame([a[0], 0, a[1]], [d[0], 0, d[1]]), L };
}

/** A shape's polygon as a closed prism from `low` to `high` (its own, by default). */
export function prism(m: ModelBuilder, s: Shape, colour: number, material: Material = 'solid', low = s.low, high = s.high) {
  if (isEmpty(s)) return;
  const b = s.poly.map(p => [p[0], low, p[1]] as [number, number, number]), t = s.poly.map(p => [p[0], high, p[1]] as [number, number, number]);
  const faces = [b, t];
  for (let i = 0; i < b.length; i++) { const j = (i + 1) % b.length; faces.push([b[i], b[j], t[j], t[i]]); }
  m.shell(faces, colour, material);
}

/** The area two convex polygons share. */
export function overlap(a: P2[], b: P2[]): number {
  let piece: Shape = { poly: a, low: 0, high: 1, sides: a.map(() => INSIDE) };
  // b's orientation tells which side of each edge is inside it.
  let sgn = 0;
  for (let i = 0; i < b.length; i++) { const p = b[i], q = b[(i + 1) % b.length]; sgn += p[0] * q[1] - q[0] * p[1]; }
  for (let i = 0; i < b.length && piece.poly.length; i++) {
    const { a: p, n } = sideAxes(b, i), k = sgn < 0 ? 1 : -1; // footprint order: inside is -n
    piece = clip(piece, [n[0] * k, n[1] * k], dot(p, n) * k);
  }
  return area(piece.poly);
}

export { ModelBuilder };
