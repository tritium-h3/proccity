// A lot's faces: what lies along each side of its outline. A lot faces one or more roads of any
// categories (the owner: a tower facing four collectors gets four-sided architecture; a house
// backing onto an arterial may get a tall fence), so every side is recorded, one character per
// outline edge in ring order: A, C or L (a road), - (another lot) or o (open land: water,
// Undeveloped land, the site edge, the block's open ground). Buildings read the nearest road per face.

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import type { RoadIndex, RoadLine } from '../blocks/roads.js';
import type { Category } from '../blocks/rules.js';

const PROBE = 1; // m beyond the edge, to see what's on the other side

export function edgesOf(lot: MultiPolygon, roads: RoadIndex, inBlock: (p: Point2) => 'lot' | 'open' | null): string {
  let out = '';
  for (const poly of lot) for (const ring of poly) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const mid: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const road = roads.at(mid);
    if (road) { out += road.category; continue; }
    // Rings keep the interior on their left, so outward is to the right.
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const beyond: Point2 = [mid[0] + ((b[1] - a[1]) / L) * PROBE, mid[1] - ((b[0] - a[0]) / L) * PROBE];
    out += inBlock(beyond) === 'lot' ? '-' : 'o';
  }
  return out;
}

const SAMPLE = 2; // m between samples along the outline when finding the front

/** The allowed category the lot runs along furthest (sampled along its whole outline, so a short
 *  allowed stretch at the end of a side that is mostly another road still counts), or null. */
export function frontOf(lot: MultiPolygon, roads: RoadIndex, allowed: Category[]): { category: Category; road?: string } | null {
  // Lengths by road, so the front's road (its route) comes with its category: addresses use it.
  const len = new Map<RoadLine, number>();
  for (const poly of lot) for (const ring of poly) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(L / SAMPLE));
    for (let k = 0; k < n; k++) {
      const r = roads.at([a[0] + ((b[0] - a[0]) * (k + 0.5)) / n, a[1] + ((b[1] - a[1]) * (k + 0.5)) / n]);
      if (r && allowed.includes(r.category)) len.set(r, (len.get(r) ?? 0) + L / n);
    }
  }
  // The category it runs along furthest, then that category's longest road.
  const byCat = new Map<Category, number>();
  for (const [r, l] of len) byCat.set(r.category, (byCat.get(r.category) ?? 0) + l);
  let best: Category | null = null, bl = 0;
  for (const [c, l] of byCat) if (l > bl) { bl = l; best = c; }
  if (!best) return null;
  let road: RoadLine | null = null, rl = 0;
  for (const [r, l] of len) if (r.category === best && l > rl) { rl = l; road = r; }
  return { category: best, ...(road?.id ? { road: road.id } : {}) };
}
