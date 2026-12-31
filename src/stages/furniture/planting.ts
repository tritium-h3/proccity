// What grows in parks, woods, orchards and the grounds of civic buildings (docs/superpowers/specs/2026-12-31-density-and-open-land-design.md,
// section 5): trees, worked out when drawn from the piece's own stream, a place at a time, so any part of a wood can be had alone.
// Nothing's stored for them. Pure.

import type { MultiPolygon, Point2, RegionNode } from '../../doc/types.js';
import { area, centroid, containsPoint } from '../../grammar/polygon.js';
import { obb } from '../blocks/geometry.js';
import { USE } from '../lots/uses.js';

export interface Ground { id: string; footprint: MultiPolygon; cover: Cover; /** the way its rows run, radians */ axis: number }
export interface Tree { at: Point2; look: 'round' | 'cone' | 'column'; wide: number; tall: number; tint: number }

/** `apart`: m from one place to the next; `share` of them taken; `off`: how far from its place one may stand, as a share of that;
 *  `clear`: m kept from the edge. */
interface Cover { apart: number; share: number; off: number; clear: number; cones: number; wide: [number, number]; tall: [number, number]; /** one to a bed, in its middle */ beds?: true }
const LAWN: Cover = { apart: 15.5, share: 0.75, off: 0.8, clear: 2.5, cones: 0.15, wide: [2.8, 4.4], tall: [7, 12] };
const by = (c: Partial<Cover>): Cover => ({ ...LAWN, ...c });
/** By the kind of ground; a lawn's by what its lot is for. */
const KIND: Record<string, Cover> = {
  woods: by({ apart: 10.5, share: 0.92, off: 0.7, clear: 2, cones: 0.35, wide: [3.6, 5.6], tall: [10, 17] }),
  orchard: by({ apart: 8, share: 0.97, off: 0.04, clear: 4, cones: 0, wide: [2, 2.6], tall: [3.6, 4.6] }),
  meadow: by({ apart: 46, share: 0.5, wide: [3.5, 5.5] }),
  pasture: by({ apart: 90, share: 0.4, wide: [4.5, 6], tall: [10, 14] }),
};
const USED: Record<string, Cover> = {
  park: LAWN, square: by({ apart: 13, share: 0.7, off: 0.25, cones: 0 }), playground: by({ apart: 14 }), 'sports-field': by({ apart: 15, clear: 3 }),
  shore: by({ apart: 19, cones: 0 }), cemetery: by({ apart: 20, share: 0.5, cones: 0.5 }), plaza: by({ beds: true, cones: 0, wide: [2, 2.6], tall: [6, 8] }),
};
const CIVIC = by({ apart: 18, share: 0.45, clear: 4 }), BEHIND = by({ apart: 24, share: 0.4 }), FIELDS = by({ apart: 75, share: 0.4, wide: [4, 5.5] });

/** The city's ground where trees grow. */
export function groundsIn(tree: RegionNode): Ground[] {
  const out: Ground[] = [];
  const add = (n: RegionNode, cover: Cover | undefined) => { if (cover && area(n.geometry.footprint) > 60) out.push({ id: n.id, footprint: n.geometry.footprint, cover, axis: cover.off < 0.1 ? obb(n.geometry.footprint).axis : 0 }); };
  const visit = (n: RegionNode, type: unknown) => {
    if (n.kind === 'district') type = n.attrs['district.type'];
    if (n.kind === 'open' && n.stage === 'lots') add(n, type === 'rural' ? FIELDS : BEHIND);
    else if (n.kind === 'lot') {
      const use = n.attrs[USE];
      if (typeof use === 'string') for (const c of n.children) add(c, KIND[c.kind] ?? (c.kind === 'garden' && use === 'plaza' ? USED.plaza : c.kind !== 'yard' || use === 'farmhouse' || use === 'plaza' ? undefined : USED[use] ?? CIVIC));
    } else for (const c of n.children) visit(c, type);
  };
  visit(tree, undefined);
  return out;
}

const hashOf = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** A few numbers of a place's own, 0–1. */
function luck(seed: number, i: number, j: number): () => number {
  let h = Math.imul(seed ^ Math.imul(i, 0x9e3779b1) ^ Math.imul(j, 0x85ebca77), 0xc2b2ae35);
  return () => { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x6d2b79f5; h ^= h >>> 13; return (Math.imul(h, 0x297a2d39) >>> 0) / 4294967296; };
}

/** The trees of a piece of ground that stand in a box. */
export function plant({ id, footprint, cover: v, axis }: Ground, box: { minX: number; minZ: number; maxX: number; maxZ: number }): Tree[] {
  const [c, s] = [Math.cos(axis), Math.sin(axis)], seed = hashOf(id), out: Tree[] = [];
  const inBox = ([x, z]: Point2) => x >= box.minX && x < box.maxX && z >= box.minZ && z < box.maxZ;
  const add = (at: Point2, r: () => number) => {
    const size = r(), cone = r() < v.cones;
    out.push({ at, look: cone ? 'cone' : 'round', wide: (v.wide[0] + (v.wide[1] - v.wide[0]) * size) * (cone ? 0.75 : 1), tall: v.tall[0] + (v.tall[1] - v.tall[0]) * (0.7 * size + 0.3 * r()), tint: r() });
  };
  if (v.beds) { footprint.forEach((bed, i) => { const at = centroid([bed]); if (inBox(at)) add(at, luck(seed, i, 0)); }); return out; }
  const corners = [[box.minX, box.minZ], [box.maxX, box.minZ], [box.maxX, box.maxZ], [box.minX, box.maxZ]].map(([x, z]) => [x * c + z * s, z * c - x * s]);
  const span = (k: 0 | 1) => { const l = corners.map(p => p[k] / v.apart); return [Math.floor(Math.min(...l)) - 1, Math.ceil(Math.max(...l)) + 1]; }, [i0, i1] = span(0), [j0, j1] = span(1);
  const within = (p: Point2) => containsPoint(footprint, p);
  for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
    const r = luck(seed, i, j);
    if (r() >= v.share) continue;
    const a = (i + 0.5 + (r() - 0.5) * v.off) * v.apart, b = (j + 0.5 + (r() - 0.5) * v.off) * v.apart, x = a * c - b * s, z = a * s + b * c;
    if (!inBox([x, z]) || !within([x, z])) continue;
    const k = v.clear;
    if (![[k, 0], [-k, 0], [0, k], [0, -k]].every(([dx, dz]) => within([x + dx, z + dz]))) continue;
    add([x, z], r);
  }
  return out;
}
