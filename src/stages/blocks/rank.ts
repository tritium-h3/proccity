// Every road a lot may front, and which of two it would rather (the owner: lots favour fronting the same road,
// larger always beating lesser): by category, then the longer route, then the route id.

import type { Point2, RegionData } from '../../doc/types.js';
import type { RoadLine } from '../blocks/roads.js';
import type { Category } from '../blocks/rules.js';

export const ORDER: Category[] = ['A', 'C', 'L'];
const lengthOf = (pts: Point2[]) => pts.reduce((m, p, i) => (i ? m + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : m), 0);

export function rankedRoads(data: RegionData | undefined, arterialHalf: number): { lines: (RoadLine & { name?: string })[]; rankOf(r: RoadLine): number } {
  const lines = [
    ...(data?.roads ?? []).map(r => ({ points: r.points, category: 'A' as const, half: arterialHalf, id: r.route ?? r.id, name: r.name })),
    ...(data?.streets ?? []).map(s => ({ points: s.points, category: s.category, half: s.width / 2, id: s.route ?? s.id, name: s.name })),
  ];
  // A road is a route at the category of the segment a lot touches.
  const length = new Map<string, number>();
  for (const r of lines) { const k = `${r.category}|${r.id}`; length.set(k, (length.get(k) ?? 0) + lengthOf(r.points)); }
  const order = [...length.entries()].sort(([a, la], [b, lb]) => ORDER.indexOf(a[0] as Category) - ORDER.indexOf(b[0] as Category) || lb - la || (a < b ? -1 : 1));
  const rank = new Map(order.map(([k], i) => [k, order.length - i]));
  return { lines, rankOf: r => rank.get(`${r.category}|${r.id}`) ?? 0 };
}
