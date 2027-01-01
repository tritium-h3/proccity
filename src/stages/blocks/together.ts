// Which blocks of open land are one place: those with no more than a street between them.
import { bounds } from '../../grammar/polygon.js';
import type { MultiPolygon, Point2 } from '../../doc/types.js';

/** m: the widest street, with a little over for an angled corner */
const ACROSS_STREET = 30;

/** m², from a point to a segment */
function toSegment([x, z]: Point2, [ax, az]: Point2, [bx, bz]: Point2): number {
  const dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
  return (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2;
}
/** Whether any corner of `a` is within `d` of an edge of `b`. */
const reaches = (a: MultiPolygon, b: MultiPolygon, d: number) =>
  a.some(p => p[0].some(c => b.some(q => q[0].some((e, i) => toSegment(c, e, q[0][(i + 1) % q[0].length]) <= d * d))));

/** Blocks (that don't overlap) in groups, each reached from the next across a street: each block's id to the first id of its group. */
export function together(blocks: { id: string; fp: MultiPolygon }[], across = ACROSS_STREET): Map<string, string> {
  const all = blocks.map(b => ({ ...b, b: bounds(b.fp) })).sort((a, b) => (a.id < b.id ? -1 : 1)), out = new Map<string, string>();
  for (const first of all) {
    if (out.has(first.id)) continue;
    out.set(first.id, first.id);
    for (const todo = [first]; todo.length;) {
      const a = todo.pop()!;
      for (const c of all) {
        if (out.has(c.id) || c.b.minX > a.b.maxX + across || c.b.maxX < a.b.minX - across || c.b.minZ > a.b.maxZ + across || c.b.maxZ < a.b.minZ - across) continue;
        if (reaches(a.fp, c.fp, across) || reaches(c.fp, a.fp, across)) { out.set(c.id, first.id); todo.push(c); }
      }
    }
  }
  return out;
}
