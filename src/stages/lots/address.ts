// A lot's address: its place along the side of its block it fronts, whose range of numbers and street's name the
// block was handed (`blocks/numbers.ts`).

import type { OutlineSide, Point2, RegionNode } from '../../doc/types.js';
import { centroid } from '../../grammar/polygon.js';
import { numbersIn } from '../../naming/addresses.js';

/** The addresses of a block's lots, by the road each fronts. */
export function addressed(sides: OutlineSide[], lots: { at: Point2; road?: string }[]): (string | null)[] {
  const out: (string | null)[] = lots.map(() => null), along = new Map<string, { i: number; n: number }[]>(), ranges = new Map<string, { from: number; to: number; street: string }>();
  // one range for each street, on each side of it
  const key = (s: OutlineSide) => `${s.road}|${s.numbers![0] % 2}`, has = sides.filter(s => s.street && s.numbers);
  for (const s of has) {
    const [a, b] = [Math.min(...s.numbers!), Math.max(...s.numbers!)], r = ranges.get(key(s));
    if (r) { r.from = Math.min(r.from, a); r.to = Math.max(r.to, b); } else ranges.set(key(s), { from: a, to: b, street: s.street! });
  }
  lots.forEach(({ at, road }, i) => {
    let best: OutlineSide | undefined, d = Infinity, t = 0;
    for (const s of has) if (s.road === road) {
      const dx = s.to[0] - s.from[0], dz = s.to[1] - s.from[1], L2 = dx * dx + dz * dz, u = L2 ? Math.max(0, Math.min(1, ((at[0] - s.from[0]) * dx + (at[1] - s.from[1]) * dz) / L2)) : 0;
      const off = Math.hypot(s.from[0] + dx * u - at[0], s.from[1] + dz * u - at[1]);
      if (off < d) { d = off; best = s; t = u; }
    }
    if (best) along.set(key(best), [...(along.get(key(best)) ?? []), { i, n: best.numbers![0] + (best.numbers![1] - best.numbers![0]) * t }]);
  });
  for (const [k, on] of along) { const r = ranges.get(k)!; numbersIn(r.from, r.to, on.map(x => x.n)).forEach((n, j) => { if (n !== null) out[on[j].i] = `${n} ${r.street}`; }); }
  return out;
}

/** A block's lots with their addresses from its sides as they are now, the same stretches with their streets named or
 *  numbered anew: each lot fronts the side it did. */
export function readdressed(block: RegionNode, sides: OutlineSide[]): RegionNode {
  const lots = block.children.filter(c => c.kind === 'lot'), nameOf = (l: RegionNode) => String(l.attrs.address ?? '').replace(/^\d+ /, ''), roads = new Map(block.data!.sides!.map((s, i) => [s.street, sides[i].road]));
  const now = addressed(sides, lots.map(l => ({ at: centroid(l.geometry.footprint), road: roads.get(nameOf(l)) }))), of = new Map(lots.map((l, i) => [l, now[i]]));
  return { ...block, data: { ...block.data, sides }, children: block.children.map(c => { const a = of.get(c); return !a || a === c.attrs.address ? c : { ...c, attrs: { ...c.attrs, address: a } }; }) };
}

/** A block left as it was, with its streets' numbers as they now are. */
export const renumbered = (was: RegionNode, now: RegionNode): RegionNode => (JSON.stringify(was.data?.sides) === JSON.stringify(now.data?.sides) ? was : readdressed(was, now.data!.sides!));
