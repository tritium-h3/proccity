// The streets as a network: each road's line carried on to the middle of what it meets, and the junctions,
// where three or more arms leave one place. What a road meets is found once, by the rule that lays the streets
// (`meetsOf`): it ends on another's edge (a cut) or on its line (arterials, and collectors along borders). Each piece
// of a street keeps that, and from it the junctions are worked out, the same way when one is settled and when it's drawn.

import type { Point2, RegionNode, RoadMeets, StreetSection } from '../../doc/types.js';
import { roadsAs, stripsOf, type Land } from './declared.js';
import { section, type Category, type Section } from './section.js';
import { inOrder } from './stretches.js';

export interface Road {
  id: string; category: Category; width: number; s: StreetSection; x: Section;
  /** the street's piece whose it is: its blocks and junctions are that one's */
  home: RegionNode;
  land: Land[];
  /** the roads of its street, of its category, from one end to the other */
  street: string[];
  /** its line, the way its section reads */
  line: Point2[];
  /** the line, from the middle of what it meets at one end to the middle of what it meets at the other */
  ext: Point2[]; length: number;
  /** m of `ext` before the line starts, and after it ends */
  before: number; after: number;
  /** whether each end meets anything */
  meets: [boolean, boolean];
}
/** A road leaving a junction: from `t` meters along its `ext`, up it (1) or down it (-1). */
export interface Arm { road: Road; t: number; way: 1 | -1; /** where it leaves from, and which way */ from: Point2; dir: Point2 }
export interface Junction { id: string; at: Point2; /** by angle, counterclockwise in (x, z) */ arms: Arm[] }

const sub = (a: Point2, b: Point2): Point2 => [a[0] - b[0], a[1] - b[1]];
const len = (a: Point2) => Math.hypot(a[0], a[1]);
const unit = (a: Point2): Point2 => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };

export function lengthOf(line: Point2[]): number { let t = 0; for (let i = 0; i + 1 < line.length; i++) t += len(sub(line[i + 1], line[i])); return t; }
export function pointAt(line: Point2[], t: number): Point2 {
  for (let i = 0; i + 1 < line.length; i++) {
    const l = len(sub(line[i + 1], line[i]));
    if (t <= l || i + 2 === line.length) { const k = l ? Math.max(0, Math.min(1, t / l)) : 0; return [line[i][0] + (line[i + 1][0] - line[i][0]) * k, line[i][1] + (line[i + 1][1] - line[i][1]) * k]; }
    t -= l;
  }
  return line[0];
}
/** The stretch of a line from `a` to `b` meters along it. */
export function between(line: Point2[], a: number, b: number): Point2[] {
  const out = [pointAt(line, a)];
  let at = 0;
  for (let i = 1; i + 1 < line.length; i++) { at += len(sub(line[i], line[i - 1])); if (at > a + 1e-6 && at < b - 1e-6) out.push(line[i]); }
  out.push(pointAt(line, b));
  return out;
}
/** The nearest point of a line: how far off, and how far along. */
export function footOn(line: Point2[], p: Point2): { d: number; t: number; dir: Point2 } {
  let best = { d: Infinity, t: 0, dir: [1, 0] as Point2 }, at = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const v = sub(line[i + 1], line[i]), l = len(v), w = sub(p, line[i]);
    const k = l ? Math.max(0, Math.min(1, (w[0] * v[0] + w[1] * v[1]) / (l * l))) : 0;
    const d = Math.hypot(w[0] - v[0] * k, w[1] - v[1] * k);
    if (d < best.d) best = { d, t: at + l * k, dir: unit(v) };
    at += l;
  }
  return best;
}

const CELL = 60; // m
const TOL = 1.5; // m: as the road index's
const TOUCH = 5; // m: ends this close meet end to end
/** m: about half a roadway, for telling whether two corners overlap. Not the street's own: which junctions there are, and so
 *  which a user's value is on, mustn't change with its lanes. */
const ROADWAY: Record<Category, number> = { A: 8.5, C: 5.5, L: 4 };

export interface Network { roads: Map<string, Road>; junctions: Junction[]; /** where one road runs into another end to end, at an angle or not: two arms */ bends: Junction[]; /** both, by road */ on: Map<string, Junction[]>; /** the road whose land's edge passes a point, how far along its `ext`, and on which side (1: right, as sections read) */ edgeAt(p: Point2): { road: Road; t: number; side: 1 | -1; dir: Point2 } | null }

/** The streets' roads with their cross-sections: `sections`, while they're being settled, else those their pieces hold. */
export function networkOf(tree: RegionNode, sections?: ReadonlyMap<string, StreetSection>): Network {
  const lines = new Map([...(tree.data?.roads ?? []), ...(tree.data?.streets ?? [])].map(r => [r.id, r.points])), { byRoad, byRoute } = stripsOf(tree);
  const held = new Map<string, StreetSection>(sections), meets = new Map<string, RoadMeets>(), roads = new Map<string, Road>();
  for (const pieces of byRoute.values()) for (const { data } of pieces) {
    if (!sections) for (const s of data?.sections ?? []) for (const id of s.roads) held.set(id, s);
    for (const m of data?.meets ?? []) meets.set(m.road, m);
  }
  if (!held.size) return connect(roads, meets);
  for (const pieces of byRoute.values()) for (const category of ['A', 'C', 'L'] as const) {
    const order = inOrder(roadsAs(pieces, category).flatMap(id => (lines.has(id) && held.has(id) ? [{ id, points: lines.get(id)! }] : []))), street = order.map(o => o.unit.id);
    for (const { unit: { id, points }, back } of order) {
      if (points.length < 2) continue;
      const s = held.get(id)!, land = byRoad.get(id)!, line = back ? [...points].reverse() : points, m = meets.get(id);
      if (m && back) meets.set(id, { ...m, ends: [m.ends[1], m.ends[0]] });
      roads.set(id, { id, category, width: s.width, s, x: section(category, s.width, s.decisions), home: land[0].on, land, street, line, ext: line, length: 0, before: 0, after: 0, meets: [false, false] });
    }
  }
  return connect(roads, meets);
}

type Laid = Pick<Road, 'id' | 'category' | 'width' | 'line'>;
/** Every road's segments by cell, to find what's near a point. */
function byCell<R extends Laid>(roads: Iterable<R>): (p: Point2) => Iterable<R> {
  const cells = new Map<string, Set<R>>();
  for (const r of roads) for (let i = 0; i + 1 < r.line.length; i++) {
    const [a, b] = [r.line[i], r.line[i + 1]], by = r.width / 2 + TOUCH;
    for (let x = Math.floor((Math.min(a[0], b[0]) - by) / CELL); x <= Math.floor((Math.max(a[0], b[0]) + by) / CELL); x++)
      for (let z = Math.floor((Math.min(a[1], b[1]) - by) / CELL); z <= Math.floor((Math.max(a[1], b[1]) + by) / CELL); z++) {
        const k = `${x},${z}`, s = cells.get(k);
        if (s) s.add(r); else cells.set(k, new Set([r]));
      }
  }
  return p => cells.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`) ?? [];
}

/** What each road meets, from where it was laid. */
export function meetsOf(roads: Laid[]): RoadMeets[] {
  const near = byCell(roads), big = roads.filter(r => r.category === 'A');
  return roads.map(r => {
    const onto = (p: Point2): string | null => {
      let best: string | null = null, least = Infinity;
      for (const host of near(p)) {
        if (host === r) continue;
        const { d } = footOn(host.line, p), edge = Math.abs(d - host.width / 2);
        // on its edge, or on its line
        const score = Math.min(edge <= TOL ? edge : Infinity, d <= TOUCH ? d : Infinity);
        if (score < least) { best = host.id; least = score; }
      }
      return best;
    };
    // arterials may also cross midway: they're laid whole, not cut by one another
    const crosses = r.category === 'A' ? big.slice(big.indexOf(r) + 1).filter(q => crossings(r.line, q.line).length).map(q => q.id) : [];
    return { road: r.id, ends: [onto(r.line[0]), onto(r.line.at(-1)!)], ...(crosses.length ? { crosses } : {}) };
  });
}

/** `met`: what each meets, the way its line runs. */
export function connect(roads: Map<string, Road>, met: Map<string, RoadMeets> = new Map(meetsOf([...roads.values()]).map(m => [m.road, m]))): Network {
  type Meet = { at: Point2; roads: Set<Road> };
  const meets: Meet[] = [];
  for (const r of roads.values()) {
    const [first, last] = met.get(r.id)?.ends ?? [null, null];
    const end = (onto: string | null, p: Point2, inner: Point2): Point2 | null => {
      const host = onto === null ? undefined : roads.get(onto);
      if (!host) return null;
      const { d, dir } = footOn(host.line, p), out = unit(sub(p, inner)), sin = Math.abs(out[0] * dir[1] - out[1] * dir[0]);
      const on = Math.min(d / Math.max(sin, 0.35), 2.5 * d); // straight on to its middle
      const f = footOn(host.line, [p[0] + out[0] * on, p[1] + out[1] * on]), at = pointAt(host.line, f.t);
      meets.push({ at, roads: new Set([r, host]) });
      return at;
    };
    const a = end(first, r.line[0], r.line[1]), b = end(last, r.line.at(-1)!, r.line.at(-2)!);
    const far = (p: Point2 | null, q: Point2) => (p && len(sub(p, q)) > 0.01 ? [p] : []);
    r.ext = [...far(a, r.line[0]), ...r.line, ...far(b, r.line.at(-1)!)];
    r.before = a ? len(sub(a, r.line[0])) : 0;
    r.after = b ? len(sub(b, r.line.at(-1)!)) : 0;
    r.meets = [!!a, !!b];
    r.length = lengthOf(r.ext);
  }
  for (const r of roads.values()) for (const id of met.get(r.id)?.crosses ?? []) {
    const q = roads.get(id);
    if (q) for (const at of crossings(r.line, q.line)) meets.push({ at, roads: new Set([r, q]) });
  }

  // Those close enough that their corners would overlap are one place.
  const parent = meets.map((_, i) => i), find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const grid = new Map<string, number[]>();
  meets.forEach((m, i) => { const k = `${Math.floor(m.at[0] / 30)},${Math.floor(m.at[1] / 30)}`, l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); });
  const half = (r: Road) => ROADWAY[r.category];
  meets.forEach((m, i) => {
    const cx = Math.floor(m.at[0] / 30), cz = Math.floor(m.at[1] / 30);
    for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++) for (const j of grid.get(`${x},${z}`) ?? []) if (j > i) {
      const d = len(sub(m.at, meets[j].at)), shared = [...m.roads].some(r => meets[j].roads.has(r));
      const side = (n: Meet) => Math.min(...[...n.roads].map(half));
      if (d < TOUCH || (shared && d < side(m) + side(meets[j]) + 6)) parent[find(i)] = find(j);
    }
  });
  const groups = new Map<number, Meet[]>();
  meets.forEach((m, i) => { const k = find(i), l = groups.get(k); if (l) l.push(m); else groups.set(k, [m]); });
  const junctions: Junction[] = [], bends: Junction[] = [], on = new Map<string, Junction[]>(), ids = new Map<string, number>();
  for (const g of groups.values()) {
    const arms: Arm[] = [];
    for (const road of new Set(g.flatMap(m => [...m.roads]))) {
      const ts = g.filter(m => m.roads.has(road)).map(m => footOn(road.ext, m.at).t), lo = Math.min(...ts), hi = Math.max(...ts);
      const arm = (t: number, way: 1 | -1) => { const from = pointAt(road.ext, t); arms.push({ road, t, way, from, dir: unit(sub(pointAt(road.ext, Math.max(0, Math.min(road.length, t + 15 * way))), from)) }); };
      if (hi < road.length - TOUCH) arm(hi, 1);
      if (lo > TOUCH) arm(lo, -1);
    }
    if (arms.length < 2) continue;
    arms.sort((a, b) => Math.atan2(a.dir[1], a.dir[0]) - Math.atan2(b.dir[1], b.dir[0]));
    const name = [...new Set(arms.map(a => a.road.id))].sort().join('+'), n = ids.get(name) ?? 0;
    ids.set(name, n + 1);
    const at: Point2 = [g.reduce((t, m) => t + m.at[0], 0) / g.length, g.reduce((t, m) => t + m.at[1], 0) / g.length];
    const j = { id: n ? `${name}#${n}` : name, at, arms };
    (arms.length > 2 ? junctions : bends).push(j);
    for (const id of new Set(arms.map(a => a.road.id))) { const l = on.get(id); if (l) l.push(j); else on.set(id, [j]); }
  }
  let near: ((p: Point2) => Iterable<Road>) | undefined;
  const edgeAt: Network['edgeAt'] = p => {
    near ??= byCell(roads.values());
    let best: ReturnType<Network['edgeAt']> = null, gap = 1;
    for (const road of near(p)) {
      const f = footOn(road.ext, p), g = Math.abs(f.d - road.width / 2);
      if (g >= gap) continue;
      const q = pointAt(road.ext, f.t);
      gap = g;
      best = { road, t: f.t, side: (p[0] - q[0]) * -f.dir[1] + (p[1] - q[1]) * f.dir[0] > 0 ? -1 : 1, dir: f.dir };
    }
    return best;
  };
  return { roads, junctions, bends, on, edgeAt };
}

function crossings(a: Point2[], b: Point2[]): Point2[] {
  const out: Point2[] = [];
  for (let i = 0; i + 1 < a.length; i++) for (let j = 0; j + 1 < b.length; j++) {
    const p = a[i], r = sub(a[i + 1], p), q = b[j], s = sub(b[j + 1], q), k = r[0] * s[1] - r[1] * s[0], w = sub(q, p);
    if (Math.abs(k) < 1e-9) continue;
    const t = (w[0] * s[1] - w[1] * s[0]) / k, u = (w[0] * r[1] - w[1] * r[0]) / k;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) out.push([p[0] + r[0] * t, p[1] + r[1] * t]);
  }
  return out;
}
