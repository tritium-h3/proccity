// Where a street's cross-section may change (the owner: rarely, and least of all on major roads). A local
// road never does. A collector or an arterial may only where it meets another of them, and only where what
// it runs through stays different for long enough.

import type { Point2 } from '../../doc/types.js';
import { settingOf, type Category } from './section.js';

/** One road of a route: its line, and the district types it runs through with how many meters of each. */
export interface Unit { id: string; points: Point2[]; length: number; types: Map<string, number>; /** what users declared on it or above it, to tell apart */ declared: string }
export interface Stretch { units: { unit: Unit; back: boolean }[]; type: string; sidewalks: boolean; /** which change of the route it is */ index: number }

export const LONG: Record<Category, number> = { A: 1000, C: 400, L: Infinity }; // m

const apart = (a: Point2, b: Point2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const ends = (u: { points: Point2[] }): [Point2, Point2] => [u.points[0], u.points.at(-1)!];

/** A route's roads from one end to the other, each turned the way the route runs. */
export function inOrder<U extends { points: Point2[] }>(units: U[]): { unit: U; back: boolean }[] {
  if (units.length < 2) return units.map(unit => ({ unit, back: false }));
  // from the end farthest from any other road's
  let start = units[0], back = false, far = -1;
  for (const u of units) ends(u).forEach((p, i) => {
    const d = Math.min(...units.filter(x => x !== u).flatMap(x => ends(x).map(q => apart(p, q))));
    if (d > far + 1e-6) { far = d; start = u; back = i === 1; }
  });
  const left = new Set(units), out = [{ unit: start, back }];
  left.delete(start);
  while (left.size) {
    const last = out.at(-1)!, at = ends(last.unit)[last.back ? 0 : 1];
    let next = { unit: [...left][0], back: false }, best = Infinity;
    for (const unit of left) ends(unit).forEach((p, i) => { const d = apart(p, at); if (d < best) { best = d; next = { unit, back: i === 1 }; } });
    left.delete(next.unit);
    out.push(next);
  }
  return out;
}

const sum = (us: { unit: Unit }[]) => {
  const t = new Map<string, number>();
  for (const { unit } of us) for (const [k, v] of unit.types) t.set(k, (t.get(k) ?? 0) + v);
  return t;
};
/** The district type a road mostly runs through; the countryside counts only where there's nothing else. */
export function mostly(types: Map<string, number>): string {
  const [top] = [...types].filter(([k]) => k !== 'countryside').sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return top?.[0] ?? (types.size ? 'countryside' : 'suburban');
}
/** Everything but rural land and the countryside has sidewalks, and so does a road only partly through it. */
export const needsSidewalks = (types: Map<string, number>) =>
  ![...types.keys()].some(k => FAR_OUT.has(k)) || [...types.keys()].some(k => !FAR_OUT.has(k));
const FAR_OUT = new Set(['rural', 'countryside']);

/** `meets`: whether a collector or an arterial of another route meets this one at a point. */
export function stretchesOf(units: Unit[], category: Category, meets: (p: Point2) => boolean): Stretch[] {
  type Run = { units: { unit: Unit; back: boolean }[]; at: string; length: number };
  const run = (us: Run['units']): Run => ({ units: us, at: settingOf(mostly(sum(us))), length: us.reduce((t, x) => t + x.unit.length, 0) });
  const order = inOrder(units);
  let runs: Run[] = [];
  if (category === 'L') runs = [run(order)];
  else {
    const links: Run['units'][] = [];
    order.forEach((u, i) => {
      if (i && !meets(ends(u.unit)[u.back ? 1 : 0])) links.at(-1)!.push(u); else links.push([u]);
    });
    runs = links.map(run);
    const joinSame = () => { runs = runs.reduce<Run[]>((out, r) => { const p = out.at(-1); if (p?.at === r.at) out[out.length - 1] = { units: [...p.units, ...r.units], at: p.at, length: p.length + r.length }; else out.push(r); return out; }, []); };
    joinSame();
    // the shortest that's too short takes its longer neighbor's
    while (runs.length > 1) {
      const i = runs.reduce((b, r, j) => (r.length < runs[b].length ? j : b), 0);
      if (runs[i].length >= LONG[category]) break;
      const a = runs[i - 1], b = runs[i + 1];
      runs[i].at = (!b || (a && a.length >= b.length) ? a : b).at;
      joinSame();
    }
  }
  // what a user declared on part of the way holds there: they asked for the change
  return runs.flatMap((r, index) => {
    const types = sum(r.units), same = new Map([...types].filter(([k]) => settingOf(k) === r.at));
    const type = mostly(same.size ? same : types), sidewalks = needsSidewalks(types), out: Stretch[] = [];
    for (const u of r.units) {
      const last = out.at(-1);
      if (last && last.units.at(-1)!.unit.declared === u.unit.declared) last.units.push(u);
      else out.push({ units: [u], type, sidewalks, index });
    }
    return out;
  });
}
