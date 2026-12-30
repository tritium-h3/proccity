// A block's sides (docs/superpowers/specs/2026-12-28-handed-down-design.md): what each stretch of its outline
// faces. The rule that lays the streets writes them, since it knows what it put on each side; its lots find
// theirs from them, and nothing below a block looks for a road.

import type { OutlineSide, MultiPolygon, Point2, RegionNode } from '../../doc/types.js';
import type { RoadIndex, RoadLine } from './roads.js';
import type { Category } from './rules.js';
import { ORDER } from './rank.js';

const SAMPLE = 2; // m between samples along the outline
const ON = 0.05; // m: a point this close to a side is on it
const GRID = 10; // m

const lerp = (a: Point2, b: Point2, t: number): Point2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** What a piece's outline faces, in ring order: a side for each stretch along one road, or none. An edge can
 *  run along two. `rank`: which road lots would rather front, higher first, among this piece's own. */
export function sidesOf(footprint: MultiPolygon, roads: RoadIndex, rankOf: (r: RoadLine) => number): OutlineSide[] {
  const out: OutlineSide[] = [], ranks = new Map<OutlineSide, number>();
  for (const poly of footprint) for (const ring of poly) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / SAMPLE));
    let side: OutlineSide | undefined;
    for (let k = 0; k < n; k++) {
      const r = roads.at(lerp(a, b, (k + 0.5) / n)), facing = r?.category ?? 'open';
      if (side && side.facing === facing && side.road === r?.id) { side.to = k + 1 === n ? b : lerp(a, b, (k + 1) / n); continue; }
      out.push(side = { from: k ? lerp(a, b, k / n) : a, to: k + 1 === n ? b : lerp(a, b, (k + 1) / n), facing, ...(r?.id ? { road: r.id } : {}) });
      if (r) ranks.set(side, rankOf(r));
    }
  }
  // only their order matters here, so a road that grows elsewhere changes nothing
  const order = [...new Set(ranks.values())].sort((x, y) => x - y);
  for (const [side, r] of ranks) side.rank = order.indexOf(r) + 1;
  return out;
}

/** Finds the side a point of the outline is on, or null: a cut's edge is on none. */
export function sideAt(sides: OutlineSide[]): (p: Point2) => OutlineSide | null {
  const cells = new Map<string, OutlineSide[]>();
  for (const s of sides) for (let x = Math.floor((Math.min(s.from[0], s.to[0]) - ON) / GRID); x <= Math.floor((Math.max(s.from[0], s.to[0]) + ON) / GRID); x++)
    for (let z = Math.floor((Math.min(s.from[1], s.to[1]) - ON) / GRID); z <= Math.floor((Math.max(s.from[1], s.to[1]) + ON) / GRID); z++) {
      const k = `${x},${z}`, list = cells.get(k);
      if (list) list.push(s); else cells.set(k, [s]);
    }
  return p => {
    let best: OutlineSide | null = null, off = ON;
    for (const s of cells.get(`${Math.floor(p[0] / GRID)},${Math.floor(p[1] / GRID)}`) ?? []) {
      const dx = s.to[0] - s.from[0], dz = s.to[1] - s.from[1], L2 = dx * dx + dz * dz;
      const d = L2 ? Math.max(0, Math.min(1, ((p[0] - s.from[0]) * dx + (p[1] - s.from[1]) * dz) / L2)) : 0;
      const gap = Math.hypot(s.from[0] + dx * d - p[0], s.from[1] + dz * d - p[1]);
      if (gap < off || (gap <= off && !best)) { best = s; off = gap; }
    }
    return best;
  };
}

/** How much of a block's outline is along each kind of road, m. */
export function alongOf(sides: OutlineSide[]): Record<Category, number> {
  const out = { A: 0, C: 0, L: 0 };
  for (const { from, to, facing } of sides) if (facing !== 'open') out[facing] += Math.hypot(to[0] - from[0], to[1] - from[1]);
  return out;
}

/** The kinds of road a block faces, the largest first. */
export const facesOf = (sides: OutlineSide[]): Category[] => ORDER.filter(c => sides.some(s => s.facing === c));
export const facesOn = (block: RegionNode): Category[] => facesOf(block.data?.sides ?? []);
