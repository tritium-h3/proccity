// Compacting a model. A template draws closed pieces (every bay, every story a solid), so most of
// its faces are hidden, back to back with a neighbor's, and the rest come cut into many small
// faces lying in one plane. This keeps what can be seen and nothing else:
//
// 1. A face lying wholly on opaque faces that face the other way, in the same plane, is dropped:
//    it looks into their solid, so it can't be seen from anywhere.
// 2. The faces left in one plane, facing one way, of one colour and material, become the
//    outline of their union (their edges that aren't matched by an edge running back).
// 3. A corner is dropped where every face using it runs straight through it, so no face is left
//    with a vertex in the middle of another's edge (no T-junctions, no cracks).
//
// Faces untouched by 2 and 3 come out as they went in, in order. Pure.

import earcut from 'earcut';
import type { Face } from './mesh.js';
import { overlap } from './shape.js';
import type { P2, V3 } from './types.js';

const Q = 1e5; // vertices are one where they round alike to 0.01 mm
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const area2 = (ps: P2[]) => { let s = 0; for (let i = 0; i < ps.length; i++) { const a = ps[i], b = ps[(i + 1) % ps.length]; s += a[0] * b[1] - b[0] * a[1]; } return s / 2; };

/** A plane both ways round: its canonical normal, and a basis with u × v = normal. */
interface Plane { c: V3; u: V3; v: V3 }

/** A face turned outwards, placed in its plane. */
interface Placed {
  face: Face;
  pts: V3[];
  /** vertex ids */
  keys: number[];
  /** the plane's key; `s` is +1 if the face looks along the canonical normal */
  plane: string;
  s: 1 | -1;
  p2: P2[];
  area: number;
  /** its box in the plane: x0, y0, x1, y1 */
  box: [number, number, number, number];
}

const meets = (a: Placed['box'], b: Placed['box'], e = 1e-6) => a[0] <= b[2] + e && b[0] <= a[2] + e && a[1] <= b[3] + e && b[1] <= a[3] + e;
const boxOf = (ps: P2[]): Placed['box'] => {
  const b: Placed['box'] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of ps) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], y); }
  return b;
};

function place(face: Face, planes: Map<string, Plane>, ids: Map<string, number>): Placed | null {
  const pts = face.flip ? [...face.pts].reverse() : face.pts;
  const n: V3 = [0, 0, 0];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  if (Math.hypot(n[0], n[1], n[2]) < 1e-12) return null;
  let c = norm(n), s: 1 | -1 = 1;
  const first = c.find(x => Math.abs(x) > 1e-9)!;
  if (first < 0) { c = [-c[0], -c[1], -c[2]]; s = -1; }
  const pk = `${c.map(x => Math.round(x * 1e4)).join(',')}|${Math.round(dot(c, pts[0]) * 1e4)}`;
  let pl = planes.get(pk);
  if (!pl) {
    const a: V3 = Math.abs(c[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], u = norm(cross(a, c));
    pl = { c, u, v: cross(c, u) };
    planes.set(pk, pl);
  }
  const p2 = pts.map(p => [dot(p, pl.u), dot(p, pl.v)] as P2);
  const keys = pts.map(p => { const k = `${Math.round(p[0] * Q)},${Math.round(p[1] * Q)},${Math.round(p[2] * Q)}`; let id = ids.get(k); if (id === undefined) ids.set(k, (id = ids.size)); return id; });
  return { face, pts, keys, plane: pk, s, p2, area: Math.abs(area2(p2)), box: boxOf(p2) };
}

/** Whether every corner of `f` lies within convex `g` (on its edges counts). */
function within(f: Placed, g: Placed): boolean {
  const q = g.p2, n = q.length, sgn = g.s;
  for (const p of f.p2) for (let i = 0; i < n; i++) {
    const a = q[i], b = q[(i + 1) % n];
    const c = ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) * sgn;
    if (c < -1e-9 * Math.hypot(b[0] - a[0], b[1] - a[1])) return false;
  }
  return true;
}

/** Whether a face lies wholly on opaque faces facing the other way in its plane. */
function hidden(f: Placed, opposite: Placed[]): boolean {
  if (f.face.material === 'clear' || !opposite.length) return false;
  for (const g of opposite) if (g.face.material !== 'clear' && f.box[0] >= g.box[0] - 1e-6 && f.box[2] <= g.box[2] + 1e-6 && f.box[1] >= g.box[1] - 1e-6 && f.box[3] <= g.box[3] + 1e-6 && within(f, g)) return true;
  const under = opposite.filter(g => g.face.material !== 'clear').filter(g => meets(f.box, g.box, -1e-6)).map(g => ({ g, a: overlap(f.p2, g.p2) })).filter(x => x.a > 1e-9);
  const tol = 1e-7 + 1e-6 * f.area;
  if (under.some(x => x.a >= f.area - tol)) return true;
  if (under.reduce((t, x) => t + x.a, 0) < f.area - tol) return false;
  // Covered by several together: only if they don't overlap one another.
  for (let i = 0; i < under.length; i++) for (let j = i + 1; j < under.length; j++)
    if (meets(under[i].g.box, under[j].g.box, -1e-6) && overlap(under[i].g.p2, under[j].g.p2) > 1e-9) return false;
  return true;
}

/** A merged polygon: outlines in 3D (outward order), the first an outer, the rest its holes. */
interface Poly { loops: V3[][]; keys: number[][]; s: 1 | -1; plane: Plane; colour: number; material: Face['material']; order: number; changed: boolean }

/** The outlines of the union of a group of faces (one plane, one way, one colour), or null if
 *  they overlap or touch only at a corner (left as they are). */
function outline(group: Placed[]): { loops: V3[][]; keys: number[][] }[] | null {
  const pos = new Map<number, V3>(), at = new Map<number, P2>();
  for (const f of group) f.keys.forEach((k, i) => { if (!pos.has(k)) { pos.set(k, f.pts[i]); at.set(k, f.p2[i]); } });
  // corners sorted by x, for finding those along an edge
  const all = [...at.entries()].sort((x, y) => x[1][0] - y[1][0]), xs = all.map(e => e[1][0]);
  const M = 2 ** 26, E = (a: number, b: number) => a * M + b;
  // Every edge split at the group's corners lying along it, then matched against edges running back.
  const count = new Map<number, number>();
  for (const f of group) for (let i = 0; i < f.keys.length; i++) {
    const ka = f.keys[i], kb = f.keys[(i + 1) % f.keys.length], a = at.get(ka)!, b = at.get(kb)!;
    const d: P2 = [b[0] - a[0], b[1] - a[1]], L2 = d[0] * d[0] + d[1] * d[1];
    const x0 = Math.min(a[0], b[0]) - 1e-4, x1 = Math.max(a[0], b[0]) + 1e-4, y0 = Math.min(a[1], b[1]) - 1e-4, y1 = Math.max(a[1], b[1]) + 1e-4;
    let lo = 0, hi = xs.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < x0) lo = m + 1; else hi = m; }
    const on: { k: number; t: number }[] = [];
    for (let j = lo; j < all.length && xs[j] <= x1; j++) {
      const [k, p] = all[j];
      if (p[1] < y0 || p[1] > y1 || k === ka || k === kb) continue;
      const t = ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2;
      if (t <= 1e-9 || t >= 1 - 1e-9) continue;
      if (Math.abs((p[0] - a[0]) * d[1] - (p[1] - a[1]) * d[0]) / Math.sqrt(L2) < 2e-5) on.push({ k, t });
    }
    on.sort((x, y) => x.t - y.t);
    let prev = ka;
    for (let j = 0; j <= on.length; j++) {
      const nx = j < on.length ? on[j].k : kb, back = E(nx, prev), c = count.get(back);
      if (c) count.set(back, c - 1);
      else count.set(E(prev, nx), (count.get(E(prev, nx)) ?? 0) + 1);
      prev = nx;
    }
  }
  const next = new Map<number, number>();
  for (const [e, c] of count) {
    if (!c) continue;
    if (c > 1) return null;
    const a = Math.floor(e / M), b = e - a * M;
    if (next.has(a)) return null; // two outlines meeting at a corner
    next.set(a, b);
  }
  const loops: number[][] = [], seen = new Set<number>();
  for (const start of next.keys()) {
    if (seen.has(start)) continue;
    const loop: number[] = [];
    for (let k: number | undefined = start; k !== undefined && !seen.has(k); k = next.get(k)) { seen.add(k); loop.push(k); }
    if (next.get(loop.at(-1)!) !== start) return null;
    loops.push(loop);
  }
  // The outlines must enclose exactly what the faces cover, or some overlapped.
  const s = group[0].s, signed = loops.map(l => area2(l.map(k => at.get(k)!)) * s);
  const covered = group.reduce((t, f) => t + f.area, 0);
  if (Math.abs(signed.reduce((t, a) => t + a, 0) - covered) > 1e-6 * Math.max(1, covered)) return null;
  const outers = loops.map((l, i) => ({ l, a: signed[i], holes: [] as number[][] })).filter(o => o.a > 0);
  for (let i = 0; i < loops.length; i++) {
    if (signed[i] > 0) continue;
    const p = at.get(loops[i][0])!;
    const home = outers.filter(o => inside(o.l.map(k => at.get(k)!), p)).sort((x, y) => x.a - y.a)[0];
    if (!home) return null;
    home.holes.push(loops[i]);
  }
  return outers.map(o => { const ks = [o.l, ...o.holes]; return { keys: ks, loops: ks.map(l => l.map(k => pos.get(k)!)) }; });
}

function inside(ring: P2[], p: P2): boolean {
  let r = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[j], [bx, bz] = ring[i];
    if ((bz > p[1]) !== (az > p[1]) && p[0] < ((ax - bx) * (p[1] - bz)) / (az - bz) + bx) r = !r;
  }
  return r;
}

/** Whether corner i of a loop lies on the straight line through its neighbors, between them. */
function straight(loop: V3[], i: number): boolean {
  const a = loop[(i + loop.length - 1) % loop.length], b = loop[i], c = loop[(i + 1) % loop.length];
  const u = sub(b, a), w = sub(c, b), lu = Math.hypot(u[0], u[1], u[2]), lw = Math.hypot(w[0], w[1], w[2]);
  if (lu < 1e-9 || lw < 1e-9) return true;
  const x = cross(u, w);
  return Math.hypot(x[0], x[1], x[2]) / (lu * lw) < 1e-6 && dot(u, w) > 0;
}

/** Ear clipping that keeps every corner (earcut drops collinear ones, which would leave a
 *  neighbor's vertex in the middle of an edge). Indices into the loop, or null if stuck. */
function ears(p: P2[]): number[][] | null {
  const sgn = Math.sign(area2(p)), idx = p.map((_, i) => i), out: number[][] = [];
  const cr = (a: P2, b: P2, c: P2) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * sgn;
  while (idx.length > 3) {
    let cut = -1;
    for (let j = 0; j < idx.length && cut < 0; j++) {
      const ia = idx[(j + idx.length - 1) % idx.length], ib = idx[j], ic = idx[(j + 1) % idx.length];
      const a = p[ia], b = p[ib], c = p[ic];
      if (cr(a, b, c) <= 1e-10) continue;
      // no other corner inside the ear or on its edges
      if (idx.some(k => k !== ia && k !== ib && k !== ic && cr(a, b, p[k]) >= -1e-10 && cr(b, c, p[k]) >= -1e-10 && cr(c, a, p[k]) >= -1e-10)) continue;
      out.push([ia, ib, ic]);
      cut = j;
    }
    if (cut < 0) return null;
    idx.splice(cut, 1);
  }
  if (cr(p[idx[0]], p[idx[1]], p[idx[2]]) > 1e-10) out.push(idx);
  return out;
}

export function compact(faces: Face[]): Face[] {
  const planes = new Map<string, Plane>();
  const ids = new Map<string, number>(), placed = faces.map(f => place(f, planes, ids));
  // 1. hidden faces
  const byPlane = new Map<string, Placed[]>();
  for (const p of placed) if (p) { const l = byPlane.get(p.plane) ?? []; l.push(p); byPlane.set(p.plane, l); }
  const kept = new Set<Placed>();
  for (const list of byPlane.values()) {
    const way = { 1: list.filter(g => g.s === 1), [-1]: list.filter(g => g.s === -1) };
    for (const f of list) if (!hidden(f, way[f.s === 1 ? -1 : 1])) kept.add(f);
  }
  // 2. unions by plane, way, colour and material
  const groups = new Map<string, Placed[]>();
  for (const f of placed) if (f && kept.has(f)) {
    const g = `${f.plane}|${f.s}|${f.face.colour}|${f.face.material}`, l = groups.get(g) ?? [];
    l.push(f); groups.set(g, l);
  }
  const order = new Map(faces.map((f, i) => [f, i]));
  const polys: Poly[] = [];
  for (const group of groups.values()) {
    const pl = planes.get(group[0].plane)!, base = { s: group[0].s, plane: pl, colour: group[0].face.colour, material: group[0].face.material };
    const merged = group.length > 1 ? outline(group) : null;
    if (merged) for (const m of merged) polys.push({ ...m, ...base, order: Math.min(...group.map(f => order.get(f.face)!)), changed: true });
    else for (const f of group) polys.push({ loops: [f.pts], keys: [f.keys], ...base, order: order.get(f.face)!, changed: false });
  }
  // 3. corners every face runs straight through
  for (let again = true; again;) {
    again = false;
    const bent = new Set<number>();
    for (const p of polys) p.loops.forEach((l, li) => l.forEach((_, i) => { if (!straight(l, i)) bent.add(p.keys[li][i]); }));
    for (const p of polys) p.loops.forEach((l, li) => {
      const ks = p.keys[li], keep = ks.map(k => bent.has(k));
      if (keep.every(Boolean) || keep.filter(Boolean).length < 3) return;
      p.loops[li] = l.filter((_, i) => keep[i]); p.keys[li] = ks.filter((_, i) => keep[i]);
      p.changed = again = true;
    });
  }
  // Out, in the order of each polygon's first face.
  const out: { order: number; faces: Face[] }[] = [];
  for (const p of polys.sort((a, b) => a.order - b.order)) {
    const { colour, material } = p;
    if (!p.changed) { out.push({ order: p.order, faces: [faces[p.order]] }); continue; }
    const p2 = p.loops.map(l => l.map(q => [dot(q, p.plane.u), dot(q, p.plane.v)] as P2));
    let tris: number[][] | null = p.loops.length === 1 ? ears(p2[0]) : null;
    const flat = p.loops.flat();
    if (!tris) {
      const holes: number[] = [];
      let n = 0;
      for (const l of p.loops.slice(0, -1)) { n += l.length; holes.push(n); }
      const ix = earcut(p2.flat().flat(), holes, 2);
      tris = [];
      for (let i = 0; i < ix.length; i += 3) tris.push([ix[i], ix[i + 1], ix[i + 2]]);
    }
    const q2 = p2.flat();
    out.push({
      order: p.order,
      faces: tris.map(([a, b, c]) => {
        // outward: the 2D winding agrees with the face's way
        const w = (q2[b][0] - q2[a][0]) * (q2[c][1] - q2[a][1]) - (q2[b][1] - q2[a][1]) * (q2[c][0] - q2[a][0]);
        return { pts: [flat[a], flat[b], flat[c]], flip: Math.sign(w) !== p.s, colour, material };
      }),
    });
  }
  return out.flatMap(o => o.faces);
}
