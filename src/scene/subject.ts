// What's looked at when a piece is selected, as points in the city, and what may stand in the way (`controls/frame.ts`).

import { findById } from '../doc/tree.js';
import type { Point2, RegionNode } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import { partsOf, sideAxes } from '../levels/shape.js';
import { STREET_KINDS } from '../stages/streets/declared.js';
import { subjectOf, type Solid, type Subject } from './controls/frame.js';
import type { GroundAt, Vec3 } from './controls/maths.js';
import type { PartShape } from './view.js';

/** of a street, this much round where it was picked, m */
const STRETCH = 70;
/** how wide a piece may be for what stands on it, and round it, to matter, m */
export const CLOSE = 300;

interface Box { x0: number; z0: number; x1: number; z1: number }
const boxOf = (n: RegionNode): Box => {
  const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const poly of n.geometry.footprint) for (const [x, z] of poly[0] ?? []) { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.z0 = Math.min(b.z0, z); b.z1 = Math.max(b.z1, z); }
  return b;
};
const height = (b: RegionNode) => Number(b.attrs.height ?? 6);
/** A building as it stands: its ground floor at the highest ground under it. */
export const solidOf = (b: RegionNode, ground: GroundAt): Solid[] => b.geometry.footprint.flatMap(([ring]) => {
  if (!ring?.length) return [];
  const under = ring.map(([x, z]) => ground(x, z));
  return [{ ring, low: Math.min(...under), high: Math.max(...under) + height(b) }];
});

/** The buildings with their box within a circle, less those among `but`, and in them. */
export function solidsNear(tree: RegionNode, [x, z]: Point2, r: number, but: ReadonlySet<string>, ground: GroundAt): Solid[] {
  const out: Solid[] = [], visit = (n: RegionNode) => {
    if (but.has(n.id)) return;
    if (n !== tree) { const b = boxOf(n); if (b.x0 > x + r || b.x1 < x - r || b.z0 > z + r || b.z1 < z - r) return; }
    if (n.kind === 'building') out.push(...solidOf(n, ground)); else n.children.forEach(visit);
  };
  visit(tree);
  return out;
}

/** A piece of the city, with the buildings on it if it's small and they're `built` (drawn). A street: the stretch round where it was picked. */
export function pieceSubject(tree: RegionNode, id: string, picked: Point2 | null, ground: GroundAt, built: boolean): Subject | null {
  const node = findById(tree, id);
  if (!node) return null;
  const on = ([x, z]: Point2): Vec3 => [x, ground(x, z), z], rings = node.geometry.footprint.flatMap(p => (p[0] ? [p[0]] : []));
  // (one picked at a district's cell may be in several pieces far apart: the one picked)
  const ring = (picked && rings.length > 1 && rings.find(r => containsPoint([[r]], picked))) || null, points = (ring ?? rings.flat()).map(on);
  if (!points.length) return null;
  const whole = subjectOf(points);
  if (STREET_KINDS.has(node.kind) && whole.radius > 1.3 * STRETCH) {
    const [x, z] = picked ?? [whole.center[0], whole.center[2]];
    return subjectOf(Array.from({ length: 8 }, (_, k) => on([x + STRETCH * Math.cos((k * Math.PI) / 4), z + STRETCH * Math.sin((k * Math.PI) / 4)])));
  }
  if (!built || whole.radius > CLOSE) return whole;
  const stand = (n: RegionNode): Vec3[] => (n.kind === 'building' ? solidOf(n, ground).flatMap(s => s.ring.map(([x, z]): Vec3 => [x, s.high, z])) : n.children.flatMap(stand));
  const tops = stand(node);
  return { ...subjectOf([...points, ...tops]), stands: tops.length > 0 };
}

/** A piece inside a building, or of a street. */
export function partSubject(tree: RegionNode, p: PartShape, ground: GroundAt): Subject | null {
  if ('ground' in p) return p.ground.length ? subjectOf(p.ground.map(([x, z]) => [x, ground(x, z), z])) : null;
  const b = findById(tree, p.building);
  if (!b) return null;
  const floor = Math.max(...b.geometry.footprint.flat(2).map(([x, z]) => ground(x, z))), parts = partsOf(p.shape);
  const points = parts.flatMap(s => s.poly.flatMap(([x, z]): Vec3[] => [s.low, s.high].map(y => [x + p.origin[0], floor + y, z + p.origin[1]])));
  if (!points.length) return null;
  // What's mostly open one way faces that way: a wall, a window (the ends of a wall at a corner are open too).
  const [out, next] = parts.length === 1 ? parts[0].sides.flatMap((s, i) => (s.facing === 'inside' ? [] : [sideAxes(parts[0].poly, i)])).sort((a, b) => b.L - a.L) : [];
  return subjectOf(points, out && (!next || out.L > 2 * next.L) ? Math.atan2(out.n[0], out.n[1]) : undefined);
}
