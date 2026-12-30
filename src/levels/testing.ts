// Checks of a derivation's geometry, shared by the tests of the levels. Tests only.

import { nodes, type DerivationNode } from './derive.js';
import { area, overlap, partsOf, sideAxes, volume } from './shape.js';
import type { Model, P2 } from './types.js';

/** Every directed edge is matched by its reverse (closed shells), and every connected piece
 *  encloses positive volume (faces point outwards). */
export function closedAndOutward(m: Model): string | null {
  const p = m.positions, n = p.length / 9;
  const key = (t: number, k: number) => `${p[t * 9 + k * 3]},${p[t * 9 + k * 3 + 1]},${p[t * 9 + k * 3 + 2]}`;
  const directed = new Map<string, number>(), owner = new Map<string, number[]>();
  const parent = [...Array(n).keys()];
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const a = key(t, k), b = key(t, (k + 1) % 3);
    if (a === b) return `triangle ${t} is degenerate`;
    directed.set(`${a}>${b}`, (directed.get(`${a}>${b}`) ?? 0) + 1);
    const u = a < b ? `${a}|${b}` : `${b}|${a}`;
    const list = owner.get(u) ?? [];
    for (const o of list) parent[find(o)] = find(t);
    list.push(t); owner.set(u, list);
  }
  for (const [e, c] of directed) {
    const [a, b] = e.split('>');
    if ((directed.get(`${b}>${a}`) ?? 0) !== c) return `edge ${e} is open or doubled`;
  }
  const vol = new Map<number, number>();
  for (let t = 0; t < n; t++) {
    const o = t * 9, [ax, ay, az, bx, by, bz, cx, cy, cz] = p.subarray(o, o + 9);
    const v = (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    vol.set(find(t), (vol.get(find(t)) ?? 0) + v);
  }
  for (const [, v] of vol) if (!(v > 0)) return `a piece encloses ${v} m³`;
  return null;
}

/** Each rule's pieces lie within its shape, don't overlap one another, and fill it (a compound by
 *  its parts). */
export function tiling(tree: DerivationNode): string | null {
  const polys = (s: DerivationNode['shape']) => partsOf(s).map(p => p.poly);
  const shared = (a: DerivationNode['shape'], b: DerivationNode['shape']) => {
    let t = 0;
    for (const p of polys(a)) for (const q of polys(b)) t += overlap(p, q);
    return t;
  };
  const flat = (s: DerivationNode['shape']) => polys(s).reduce((t, p) => t + area(p), 0);
  for (const n of nodes(tree)) {
    if (!n.children.length) continue;
    const ps = n.children.map(c => c.shape), where = `${n.rule} → ${n.children.map(c => c.rule).join(', ')}`;
    for (const p of ps) {
      if (Math.abs(shared(p, n.shape) - flat(p)) > 1e-6 || p.low < n.shape.low - 1e-9 || p.high > n.shape.high + 1e-9) return `${where}: a piece reaches outside`;
    }
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const h = Math.min(ps[i].high, ps[j].high) - Math.max(ps[i].low, ps[j].low);
      if (h > 1e-9 && shared(ps[i], ps[j]) * h > 1e-6) return `${where}: pieces ${i} and ${j} overlap`;
    }
    const sum = ps.reduce((t, p) => t + volume(p), 0);
    if (Math.abs(sum - volume(n.shape)) > 1e-6 * Math.max(1, volume(n.shape))) return `${where}: pieces fill ${sum} of ${volume(n.shape)} m³`;
  }
  return null;
}

/** Every terminal's triangles lie within its shape (a compound: within one of its parts). */
export function drawsWithin(tree: DerivationNode, m: Model): string | null {
  for (const n of nodes(tree)) {
    const { low, high } = n.shape, polys = partsOf(n.shape).map(p => p.poly);
    for (let t = n.tris[0]; t < n.tris[1]; t++) {
      // a triangle lies within a convex part if all its corners do
      const pts = [0, 1, 2].map(k => [m.positions[t * 9 + k * 3], m.positions[t * 9 + k * 3 + 1], m.positions[t * 9 + k * 3 + 2]]);
      for (const [, y] of pts) if (y < low - 1e-4 || y > high + 1e-4) return `${n.rule}: a point at y ${y} outside ${low}–${high}`;
      const outside = (poly: P2[]) => Math.max(...pts.map(([x, , z]) => Math.max(...poly.map((_, i) => {
        const { a, n: out } = sideAxes(poly, i);
        return (x - a[0]) * out[0] + (z - a[1]) * out[1];
      }))));
      const best = Math.min(...polys.map(outside));
      if (best > 1e-4) return `${n.rule}: a triangle ${best.toFixed(4)} m outside its shape`;
    }
  }
  return null;
}

/** What a ray from outside sees first, as a renderer culling back faces would: the distance and
 *  colour of the nearest triangle facing it, or null. */
export function firstHit(m: Model, o: number[], d: number[]): [number, number] | null {
  const p = m.positions;
  let best: [number, number] | null = null;
  for (let t = 0; t < m.colours.length; t++) {
    const k = t * 9;
    const e1 = [p[k + 3] - p[k], p[k + 4] - p[k + 1], p[k + 5] - p[k + 2]], e2 = [p[k + 6] - p[k], p[k + 7] - p[k + 1], p[k + 8] - p[k + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] >= 0) continue; // back face
    const q = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * q[0] + e1[1] * q[1] + e1[2] * q[2], s = [o[0] - p[k], o[1] - p[k + 1], o[2] - p[k + 2]];
    const u = (s[0] * q[0] + s[1] * q[1] + s[2] * q[2]) / det;
    if (u < 0 || u > 1) continue;
    const r = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const v = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / det;
    if (v < 0 || u + v > 1) continue;
    const dist = (e2[0] * r[0] + e2[1] * r[1] + e2[2] * r[2]) / det;
    if (dist > 0 && (!best || dist < best[0])) best = [dist, m.colours[t]];
  }
  return best;
}

/** The share of rays, from all round, that see something different in the two models. */
export function looksDifferent(a: Model, b: Model, rays = 1500): number {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.positions.length; i++) { lo[i % 3] = Math.min(lo[i % 3], a.positions[i]); hi[i % 3] = Math.max(hi[i % 3], a.positions[i]); }
  const c = lo.map((x, i) => (x + hi[i]) / 2), R = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  let seed = 12345, differ = 0;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
  for (let i = 0; i < rays; i++) {
    const z = rnd() * 2 - 1, th = rnd() * Math.PI * 2, rr = Math.sqrt(1 - z * z);
    const o = [c[0] + R * rr * Math.cos(th), c[1] + R * z, c[2] + R * rr * Math.sin(th)];
    const target = lo.map((x, k) => x + rnd() * (hi[k] - x)), d0 = target.map((x, k) => x - o[k]), L = Math.hypot(d0[0], d0[1], d0[2]);
    const d = d0.map(x => x / L), ha = firstHit(a, o, d), hb = firstHit(b, o, d);
    if (!ha !== !hb || (ha && hb && (Math.abs(ha[0] - hb[0]) > 1e-3 || ha[1] !== hb[1]))) differ++;
  }
  return differ / rays;
}

/** Corners lying inside another triangle's edge (where a crack can open). */
export function tJunctions(m: Model): number {
  const p = m.positions, pts = new Map<string, number[]>();
  for (let i = 0; i < p.length; i += 3) pts.set(`${p[i].toFixed(4)},${p[i + 1].toFixed(4)},${p[i + 2].toFixed(4)}`, [p[i], p[i + 1], p[i + 2]]);
  const all = [...pts.values()];
  let n = 0;
  for (let t = 0; t < m.colours.length; t++) for (let e = 0; e < 3; e++) {
    const a = t * 9 + e * 3, b = t * 9 + ((e + 1) % 3) * 3, d = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    for (const q of all) {
      const w = [q[0] - p[a], q[1] - p[a + 1], q[2] - p[a + 2]], s = (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / L2;
      if (s <= 1e-4 || s >= 1 - 1e-4) continue;
      if (Math.hypot(w[0] - s * d[0], w[1] - s * d[1], w[2] - s * d[2]) < 1e-4) n++;
    }
  }
  return n;
}
