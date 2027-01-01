// The roads laid so far, how one is laid, and what the steps ask of them.

import type { Point2 } from '../../doc/types.js';
import { footOn, lengthOf, pointAt, slice } from '../../grammar/line.js';
import { simplifyLine } from '../../grammar/polygon.js';
import { cellOf, markRoad } from './grid.js';
import { sharedBorder } from './gateways.js';
import { smoothRoad } from './smooth.js';
import { ontoBorders, stretchesBeside } from './beside.js';
import { samples, selfCrossing, sharp, roadsTouch } from './checks.js';
import type { Land } from './land.js';
import type { Cand } from './candidates.js';

export interface Road { id: string; points: Point2[]; exit: boolean; required: boolean; how: 'through' | 'border' | 'direct' | 'tee' | 'join' | 'star' | 'bridge' | 'connector' | 'extension' }
// Loops must take in at least this many districts (the owner, 2026-11-24: "I don't want rings
// around a single district border").
export const LOOP_DISTRICTS = 3;
/** which gives way first, where one of two must */
export const LAID_ORDER: Road['how'][] = ['join', 'tee', 'connector', 'star', 'border', 'direct', 'through'];

export type Network = ReturnType<typeof networkOn>;

export function networkOn({ dists, s, g, cellM, masks, edgeDist, wetAt }: Land, cands: Cand[]) {
  const roads: Road[] = [];
  // Running beside something (a road, a border): this near it, for this far.
  const NEAR = 2.5 * s.roadWidth, LEAST = 2 * s.roadWidth;
  // A path runs through cell centers, so "on" a border it can be most of a cell beside it,
  // leaving a strip of district too thin to use. Points running along a border move onto it.
  const onBorder = Math.max(s.roadWidth / 2, 0.75 * cellM);
  const snap = (points: Point2[], from: number): Point2[] => {
    const out: Point2[] = points.map((p, i) => {
      if (i < Math.max(1, from) || i >= points.length - 1) return p;
      const c = cellOf(g, p[0], p[1]);
      if (g.border[c] > onBorder) return p;
      // Not onto a border a road already runs along: two roads would lie on top of each other.
      if (g.road[c] <= onBorder) return p;
      const a = points[i - 1], b = points[i + 1];
      const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (Math.abs(Math.cos(heading - g.borderNormal[c])) > 0.5) return p; // crossing it
      return [g.borderFootX[c], g.borderFootZ[c]];
    });
    return out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1]) > 1);
  };
  // Ids from a counter, so they never repeat.
  let nextId = 0;
  const dryBorders = cands.filter(c => c.kind === 'border').flatMap(c => sharedBorder(dists[c.a].geometry.footprint, dists[c.b].geometry.footprint, 1));
  const besideOthers = (line: Point2[]) => stretchesBeside(line, roads.map(r => r.points), NEAR, LEAST).reduce((t, [a, b]) => t + b - a, 0);
  // `keep`: the road's first segment (and its last, for 'both') is a square stub out of a
  // gateway and isn't smoothed: simplifying dropped the stub's end and the curve began at the
  // border.
  const lay = (raw0: Point2[], exit: boolean, required: boolean, how: Road['how'], smooth = true, keep: 'none' | 'start' | 'both' = 'none') => {
    // An exit road runs from the site edge inward.
    const flip = exit && edgeDist(raw0[raw0.length - 1]) < 1 && edgeDist(raw0[0]) >= 1;
    const raw = flip ? [...raw0].reverse() : raw0;
    const kept = flip ? (keep === 'start' ? 'end' : keep) : keep;
    const head = (kept === 'start' || kept === 'both') && raw.length > 2 ? 1 : 0;
    const tail = (kept === 'end' || kept === 'both') && raw.length > 2 + head ? 1 : 0;
    const mid = raw.slice(head, raw.length - tail);
    const points = smooth ? snap(mid, 0) : mid;
    // Unsmoothed roads (border roads, bridges) still lose tiny jags (half a road width), which
    // otherwise cap the curve radius at the corners.
    const rounded = (mid: Point2[], simplify: number) => [...raw.slice(0, head), ...smoothRoad(mid, s.curveRadius, simplify), ...raw.slice(raw.length - tail)];
    let line = rounded(points, smooth ? 0.6 * cellM : s.roadWidth / 2);
    // Cutting corners took it over the corner of a pond: closer to the route, then.
    const wet = (l: Point2[]) => samples(l, g.cell / 4).some(wetAt);
    for (const near of smooth && wet(line) ? [0.3, 0.1] : []) { const l = rounded(points, near * cellM); if (!wet(l) && !sharp(l)) { line = l; break; } }
    // Simplifying pulls it off a border it follows again, and what's between them is no use to either side.
    if (smooth) {
      const mid = simplifyLine(points, 0.6 * cellM), moved = ontoBorders(mid, dryBorders, NEAR, LEAST), onto = rounded(moved, s.roadWidth / 5);
      if (moved !== mid && !sharp(onto) && !wet(onto) && !selfCrossing(onto) && besideOthers(onto) <= besideOthers(line) + 1) line = onto;
    }
    roads.push({ id: `road:${nextId++}`, points: line, exit, required, how });
    markRoad(g, line);
  };
  const meets = (p: Point2, r: Road) => footOn(r.points, p).d < s.roadWidth;
  const onRoad = (c: number) => g.road[c] <= Math.max(s.roadWidth / 2, 0.75 * g.cell);
  // A route aimed at a road stops in a cell beside it: finish on the nearest point of a road.
  const joinTo = (path: Point2[], rs: Road[]): Point2[] => {
    const end = path[path.length - 1];
    let best: Point2 | null = null, bd = Infinity;
    for (const r of rs) { const { d, on } = footOn(r.points, end); if (d < bd) { bd = d; best = on; } }
    if (!best || bd <= 1 || bd >= 2 * g.cell) return path;
    // The nearest road point can be behind the last cell: replace cells rather than double
    // back (a hairpin at the junction), if only the start is left.
    const out = [...path];
    const back = (q: Point2) => {
      if (out.length < 2) return false;
      const a = out[out.length - 2], b = out[out.length - 1];
      return (b[0] - a[0]) * (q[0] - b[0]) + (b[1] - a[1]) * (q[1] - b[1]) < 0;
    };
    while (out.length > 1 && back(best)) out.pop();
    return [...out, best];
  };
  // Most of the line already lies on a placed road (the neighboring district laid a border
  // road along the same border): don't lay it again on top.
  const overlap = (line: Point2[]) => {
    let on = 0, all = 0;
    for (let v = 0; v + 1 < line.length; v++) {
      const L = Math.hypot(line[v + 1][0] - line[v][0], line[v + 1][1] - line[v][1]), m = Math.max(1, Math.ceil(L / 25));
      for (let q = 0; q < m; q++) {
        const p: Point2 = [line[v][0] + (line[v + 1][0] - line[v][0]) * (q + 0.5) / m, line[v][1] + (line[v + 1][1] - line[v][1]) * (q + 0.5) / m];
        all++;
        if (roads.some(r => meets(p, r))) on++;
      }
    }
    return { meters: on * 25, share: all ? on / all : 0 };
  };
  const covered = (line: Point2[]) => overlap(line).share > 0.5;
  // The stretches of a line no placed road runs along, each reaching a road width onto the
  // covered part at either end so it meets the road there.
  const uncovered = (line: Point2[]): Point2[][] => {
    const L = lengthOf(line), step = 25, n = Math.max(1, Math.ceil(L / step));
    const free = Array.from({ length: n }, (_, q) => { const p = pointAt(line, ((q + 0.5) * L) / n); return !roads.some(r => meets(p, r)); });
    const out: Point2[][] = [];
    for (let q = 0; q < n;) {
      if (!free[q]) { q++; continue; }
      let e = q;
      while (e < n && free[e]) e++;
      const from = Math.max(0, (q * L) / n - s.roadWidth), to = Math.min(L, (e * L) / n + s.roadWidth);
      // Not a corner the road already rounds: a border has sharp corners, the road a curve of
      // the Curve radius, so the corner looked uncovered and a tiny duplicate was laid across it
      // (a hook, and a dead end once the road was trimmed). Any stretch staying that close to a
      // road would run beside it anyway.
      const gap = slice(line, from, to);
      const beside = samples(gap, step).every(p => roads.some(r => footOn(r.points, p).d < s.curveRadius));
      if (to - from > s.roadWidth && !beside) out.push(gap);
      q = e;
    }
    return out;
  };
  const cellsOf = (r: Road) => {
    const out = new Set<number>();
    for (let i = 0; i + 1 < r.points.length; i++) {
      const [a, b] = [r.points[i], r.points[i + 1]];
      const m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (g.cell / 2)));
      for (let q = 0; q <= m; q++) out.add(cellOf(g, a[0] + (b[0] - a[0]) * q / m, a[1] + (b[1] - a[1]) * q / m));
    }
    return out;
  };
  const deadAt = (p: Point2, self: Road, rs: Road[]) => edgeDist(p) >= 1 && !rs.some(o => o !== self && meets(p, o));
  const pieces = (groupsOf: Road[]) => {
    const parent = groupsOf.map((_, i) => i);
    const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    for (let a = 0; a < groupsOf.length; a++) for (let b = a + 1; b < groupsOf.length; b++) if (roadsTouch(groupsOf[a], groupsOf[b], s.roadWidth)) parent[find(a)] = find(b);
    return new Set(groupsOf.map((_, i) => find(i))).size;
  };
  // Which district each cell's center is in, so a removal never leaves a district with no road
  // (at 2 km a district's only road was a piece of a local loop).
  const districtOfCell = new Map<number, number>();
  masks.forEach((m, k) => { for (const c of m.own) districtOfCell.set(c, k); });
  const served = (rs: Road[]) => new Set(rs.flatMap(r => [...cellsOf(r)].map(c => districtOfCell.get(c)).filter((k): k is number => k !== undefined)));
  // A road serves a district it runs along, not only one it runs through: a Town core's tee ran
  // just outside its border, so trimming the spoke's stub past the tee looked like leaving the
  // district with no road.
  const touchOf = new Map<number, Set<number>>();
  masks.forEach((m, k) => { for (const c of m.own) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const i = (c % g.w) + di, j = Math.floor(c / g.w) + dj; if (i >= 0 && j >= 0 && i < g.w && j < g.h) { const at = j * g.w + i; let ks = touchOf.get(at); if (!ks) touchOf.set(at, (ks = new Set())); ks.add(k); } } });
  const servedBy = (rs: Road[]) => { const out = new Set<number>(); for (const r of rs) for (const c of cellsOf(r)) { const k = districtOfCell.get(c); if (k !== undefined) out.add(k); for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { for (const kk of touchOf.get(c + dj * g.w + di) ?? []) out.add(kk); } } return out; };
  return {
    roads, lay, newId: () => `road:${nextId++}`, NEAR, LEAST,
    meets, onRoad, joinTo, covered, overlap, uncovered, cellsOf, deadAt, pieces, served, servedBy,
  };
}
