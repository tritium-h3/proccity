// The ground beside the roadway, raised near the camera: a curb's height at the roadway's edge, falling to
// the ground at the lots' edge, so nothing on a lot moves and no door is buried. It drops to the roadway at
// crosswalks and driveways. Medians are raised flat. Cut along the ground's triangles. Pure.

import earcut from 'earcut';
import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { difference, intersect, offsetPolygons, union } from '../../grammar/clipper.js';
import { bounds, rect } from '../../grammar/polygon.js';
import { between, footOn, pointAt } from '../../stages/streets/network.js';
import { sharesOf, type GroundIndex, type Spot } from './drape.js';

export const HIGH = 0.15; // m
/** where it meets the roadway at a curb cut, and the lots: just clear of the ground under it */
const LOW = 0.012;
const FLARE = 0.5; // m: a curb cut's sides slope over this
const PAST = 12; // m: worked out this far past a chunk, so its edges come out as its neighbors'
const ON = 0.012; // m: on a line

/** Where the curb is cut: along a street's line, on one side, and how far back it slopes. */
export interface Cut { line: Point2[]; side: 1 | -1; from: number; to: number; deep: number; /** the ground from the roadway's edge, `a` to `b` along the line and `deep` back */ ground(a: number, b: number): MultiPolygon }
/** The streets of a place: their land, the roadway in it, where curbs are cut, and medians. */
export interface CurbPlan { land: MultiPolygon; roadway: MultiPolygon; cuts: Cut[]; medians: MultiPolygon }

export interface Raised {
  top: { pos: number[]; normals: number[]; weights: number[] };
  face: { pos: number[]; normals: number[] };
  /** the raised surface flat: three corners of x, z and height over the ground, each triangle */
  flat: number[];
}
type Seg = [Point2, Point2];
type Box = ReturnType<typeof bounds>;
const touch = (a: Box, b: Box) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

export function raise(plan: CurbPlan, box: { minX: number; minZ: number; maxX: number; maxZ: number }, ground: GroundIndex): Raised {
  const out: Raised = { top: { pos: [], normals: [], weights: [] }, face: { pos: [], normals: [] }, flat: [] };
  const wide = rect(box.minX - PAST, box.minZ - PAST, box.maxX + PAST, box.maxZ + PAST), own = rect(box.minX, box.minZ, box.maxX, box.maxZ);
  // Closed up: rounding leaves millimeters between strips, which would read as the land's edge, and between
  // the roadway's pieces, which would stand up as slivers of curb.
  const closed = (mp: MultiPolygon) => offsetPolygons(offsetPolygons(union(intersect(mp, wide), []), 0.03), -0.03);
  const land = closed(plan.land), roadway = closed(plan.roadway);
  const edges = (mp: MultiPolygon): Seg[] => mp.flat().flatMap(r => r.map((p, i): Seg => [p, r[(i + 1) % r.length]])).filter(([a, b]) => ![0, 1].some(k => [k ? box.minZ - PAST : box.minX - PAST, k ? box.maxZ + PAST : box.maxX + PAST].some(v => Math.abs(a[k] - v) < 0.05 && Math.abs(b[k] - v) < 0.05)));
  // each cut with its own few meters of line, and where it reaches
  const cuts = plan.cuts.flatMap(c => {
    const at = bounds(c.ground(c.from - FLARE, c.to + FLARE));
    if (!touch(at, { minX: box.minX - 1, minZ: box.minZ - 1, maxX: box.maxX + 1, maxZ: box.maxZ + 1 })) return [];
    const from = Math.max(0, c.from - 2);
    return [{ ...c, line: between(c.line, from, c.to + 2), from: c.from - from, to: c.to - from, whole: c, at }];
  });
  const curb = edges(roadway), lots = edges(land);
  const memo = new Map<string, number>();
  const off = (p: Point2, segs: Seg[]) => { let d = Infinity; for (const [a, b] of segs) d = Math.min(d, apart(p, a, b)); return d; };
  const fromCurb = (p: Point2) => { const k = `${p[0]},${p[1]}`; let d = memo.get(k); if (d === undefined) memo.set(k, d = off(p, curb)); return d; };
  const heightOf = (p: Point2): number => {
    const c = fromCurb(p);
    if (c > ON) { const l = off(p, lots); if (l < ON) return LOW; return drop(p, c, c + l); }
    return drop(p, 0, 1);
  };
  /** the slope from curb to lot, lowered by the curb cuts there */
  const drop = (p: Point2, c: number, all: number): number => {
    const slope = (at: number) => Math.max(LOW, all < Infinity ? HIGH * (1 - at / all) : HIGH);
    let h = slope(c);
    for (const cut of cuts) {
      if (c >= cut.deep || p[0] < cut.at.minX - ON || p[0] > cut.at.maxX + ON || p[1] < cut.at.minZ - ON || p[1] > cut.at.maxZ + ON) continue;
      const f = footOn(cut.line, p), o = pointAt(cut.line, f.t);
      if (f.t < cut.from - FLARE || f.t > cut.to + FLARE || (f.dir[0] * (p[1] - o[1]) - f.dir[1] * (p[0] - o[0])) * cut.side > 0) continue; // (right of a line is (dz, -dx))
      const share = Math.max(0, Math.min(1, 1 - Math.max(cut.from - f.t, f.t - cut.to) / FLARE)), k = c / cut.deep;
      h = Math.min(h, slope(c) * (1 - share) + (LOW * (1 - k) + slope(Math.min(cut.deep, all)) * k) * share);
    }
    return Math.max(LOW, h);
  };
  const emit = (mp: MultiPolygon, height: (p: Point2) => number, faced: (a: Point2, b: Point2) => boolean) => {
    for (const poly of mp) {
      const pts = poly.flat(), holes: number[] = [];
      poly.reduce((n, r, i) => { if (i) holes.push(n); return n + r.length; }, 0);
      const hs = pts.map(height), idx = earcut(pts.flat(), holes);
      for (let i = 0; i < idx.length; i += 3) {
        const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]], tri: [Point2, Point2, Point2] = [pts[a], pts[b], pts[c]];
        for (const [p, h] of [[tri[0], hs[a]], [tri[1], hs[b]], [tri[2], hs[c]]] as const) out.flat.push(p[0], p[1], h);
        for (const piece of ground.cut(tri)) {
          const lift = piece.map(s => sharesOf(tri, s.p).reduce((t, w, k) => t + w * hs[idx[i + k]], 0));
          for (let k = 1; k + 1 < piece.length; k++) top(piece, lift, 0, k, k + 1);
        }
      }
      for (const ring of poly) ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length];
        if (faced(a, b)) wall(a, b, height(a), height(b));
      });
    }
  };
  const top = (s: Spot[], lift: number[], i: number, j: number, k: number) => {
    const up = (s[j].p[0] - s[i].p[0]) * (s[k].p[1] - s[i].p[1]) - (s[k].p[0] - s[i].p[0]) * (s[j].p[1] - s[i].p[1]) < 0, { normals, weights } = ground.g;
    for (const v of up ? [i, j, k] : [i, k, j]) {
      out.top.pos.push(s[v].p[0], s[v].y + lift[v], s[v].p[1]);
      const mix = (from: ArrayLike<number>, wide: number, n: number) => s[v].corners.reduce((t, c, q) => t + from[c * wide + n] * s[v].shares[q], 0);
      out.top.normals.push(mix(normals, 3, 0), mix(normals, 3, 1), mix(normals, 3, 2));
      out.top.weights.push(mix(weights, 4, 0), mix(weights, 4, 1), mix(weights, 4, 2), mix(weights, 4, 3));
    }
  };
  // (the ground kept is on an edge's left, so the roadway's on its right)
  const wall = (a: Point2, b: Point2, ha: number, hb: number) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-3 || Math.max(ha, hb) <= LOW + 1e-6) return;
    const n = [(b[1] - a[1]) / l, 0, -(b[0] - a[0]) / l], h = (p: Point2) => { const k = Math.hypot(p[0] - a[0], p[1] - a[1]) / l; return ha + (hb - ha) * k; };
    for (const [s, t] of ground.cut([a, b]) as [Spot, Spot][]) {
      const v = [[s, -0.02], [t, -0.02], [t, h(t.p)], [s, h(s.p)]] as const;
      for (const i of [0, 2, 1, 0, 3, 2]) { out.face.pos.push(v[i][0].p[0], v[i][0].y + v[i][1], v[i][0].p[1]); out.face.normals.push(...n); }
    }
  };

  const mid = (a: Point2, b: Point2): Point2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const atCurb = (a: Point2, b: Point2) => fromCurb(a) < ON && fromCurb(b) < ON && off(mid(a, b), curb) < ON;
  let rest = intersect(difference(land, roadway), own);
  const done: { g: MultiPolygon; b: ReturnType<typeof bounds> }[] = [];
  for (const { whole: c } of cuts) for (const [a, b] of [[c.from - FLARE, c.from], [c.from, c.to], [c.to, c.to + FLARE]]) {
    const g = c.ground(a, b);
    if (!g.length) continue;
    const at = bounds(g);
    if (!touch(at, box)) continue;
    let piece = intersect(rest, g);
    for (const d of done) if (piece.length && touch(at, d.b)) piece = difference(piece, d.g);
    if (piece.length) { emit(piece, heightOf, atCurb); done.push({ g, b: at }); }
  }
  if (done.length) rest = difference(rest, done.flatMap(d => d.g));
  emit(rest, heightOf, atCurb);
  const border = (a: Point2, b: Point2) => [0, 1].some(k => [k ? box.minZ : box.minX, k ? box.maxZ : box.maxX].some(v => Math.abs(a[k] - v) < 1e-3 && Math.abs(b[k] - v) < 1e-3));
  emit(intersect(plan.medians, own), () => HIGH, (a, b) => !border(a, b));
  return out;
}

/** How high the raised surface is over the ground at a point (0 where it isn't raised). */
export function raisedAt(r: Raised, p: Point2): number {
  for (let i = 0; i < r.flat.length; i += 9) {
    const f = r.flat, tri: [Point2, Point2, Point2] = [[f[i], f[i + 1]], [f[i + 3], f[i + 4]], [f[i + 6], f[i + 7]]];
    if (p[0] < Math.min(f[i], f[i + 3], f[i + 6]) || p[0] > Math.max(f[i], f[i + 3], f[i + 6])) continue;
    const s = sharesOf(tri, p);
    if (s.every(x => x >= -1e-6)) return s[0] * f[i + 2] + s[1] * f[i + 5] + s[2] * f[i + 8];
  }
  return 0;
}

function apart(p: Point2, a: Point2, b: Point2): number {
  const x = b[0] - a[0], z = b[1] - a[1], l = x * x + z * z, t = l ? Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * z) / l)) : 0;
  return Math.hypot(a[0] + x * t - p[0], a[1] + z * t - p[1]);
}
