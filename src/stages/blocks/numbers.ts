// House numbers (2026-12-28-handed-down-design.md): the rule that lays the streets knows each end to end and where
// others cross it, so it hands each side of a block its range of them, and the street's name. The ranges on one
// side of a street never overlap, so its lots number themselves along it and no address repeats.

import type { OutlineSide, Point2 } from '../../doc/types.js';
import { counting, project, stitch, type Counting } from '../../naming/addresses.js';

export interface NumberedRoute { id: string; name: string; segments: Point2[][]; half: number; rural: boolean }
const CELL = 100; // m
const NARROW = 10; // m of street a lot takes at least

/** Writes the numbers and names on blocks' sides. `origin`: the city's main center. */
export function numberSides(blocks: OutlineSide[][], routes: Map<string, NumberedRoute>, origin: Point2): void {
  // Every road's ends, by grid cell: where roads meet.
  const ends = new Map<string, { p: Point2; route: string }[]>(), cellOf = (p: Point2, dx = 0, dz = 0) => `${Math.floor(p[0] / CELL) + dx},${Math.floor(p[1] / CELL) + dz}`;
  for (const [id, r] of routes) for (const s of r.segments) for (const p of [s[0], s[s.length - 1]]) { const k = cellOf(p), l = ends.get(k); if (l) l.push({ p, route: id }); else ends.set(k, [{ p, route: id }]); }
  const known = new Map<string, { points: Point2[]; count: Counting }>();
  const lineOf = (r: NumberedRoute) => {
    let g = known.get(r.id);
    if (!g) {
      const points = stitch(r.segments), crossings = r.segments.flatMap(s => [s[0], s[s.length - 1]].map(p => project(points, p).along)), seen = new Set<string>();
      for (const s of r.segments) for (const p of s) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const k = cellOf(p, dx, dz);
        if (seen.has(k)) continue;
        seen.add(k);
        for (const e of ends.get(k) ?? []) if (e.route !== r.id) { const q = project(points, e.p); if (q.off <= r.half + 25) crossings.push(q.along); }
      }
      known.set(r.id, g = { points, count: counting({ id: r.id, points, crossings, rural: r.rural }, origin) });
    }
    return g;
  };

  // Each block's frontage on each side of a street: from where to where, the way it's counted.
  interface Run { sides: { s: OutlineSide; a: number; b: number }[]; from: number; to: number; count: Counting }
  const streets = new Map<string, Run[]>();
  for (const sides of blocks) {
    const mine = new Map<string, Run>();
    for (const s of sides) {
      const r = s.road === undefined ? undefined : routes.get(s.road);
      if (!r) continue;
      const { points, count } = lineOf(r), on = (p: Point2) => { const x = project(points, p); return count.flip ? count.total - x.along : x.along; };
      const mid = project(points, [(s.from[0] + s.to[0]) / 2, (s.from[1] + s.to[1]) / 2]), k = `${r.id}|${mid.left !== count.flip ? 1 : 0}`, a = on(s.from), b = on(s.to), run = mine.get(k);
      if (run) { run.sides.push({ s, a, b }); run.from = Math.min(run.from, a, b); run.to = Math.max(run.to, a, b); } else mine.set(k, { sides: [{ s, a, b }], from: Math.min(a, b), to: Math.max(a, b), count });
      s.street = r.name;
    }
    for (const [k, run] of mine) { const l = streets.get(k); if (l) l.push(run); else streets.set(k, [run]); }
  }
  for (const [k, runs] of streets) {
    const odd = Number(k.slice(k.lastIndexOf('|') + 1));
    runs.sort((x, y) => x.from + x.to - y.from - y.to || x.from - y.from);
    // (round a corner two blocks can lie along the same stretch)
    for (let i = 1; i < runs.length; i++) if (runs[i].from < runs[i - 1].to) { const m = Math.min(runs[i].to, Math.max(runs[i - 1].from, (runs[i].from + runs[i - 1].to) / 2)); runs[i - 1].to = m; runs[i].from = m; }
    let last = -1;
    for (const { sides, from, to, count } of runs) {
      // (room for all it has along the street, however little of the stretch is left it)
      const ends = sides.flatMap(x => [x.a, x.b]), lo = Math.min(...ends), hi = Math.max(...ends), front = Math.min(hi - lo, sides.reduce((l, { s }) => l + Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]), 0));
      const own = (n: number) => (n % 2 === odd ? n : n + 1), first = Math.max(own(count.at(from)), own(last + 1), odd ? 1 : 2), rooms = Math.ceil(Math.max(front, to - from) / NARROW);
      last = Math.max(own(count.at(to)), first + 2 * rooms);
      const at = (d: number) => first + 2 * Math.round(((hi > lo ? (d - lo) / (hi - lo) : 0) * (last - first)) / 2);
      for (const { s, a, b } of sides) s.numbers = [at(a), at(b)];
    }
  }
}
