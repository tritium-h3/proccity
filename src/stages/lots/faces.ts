// What a lot faces (2026-12-28-handed-down-design.md). A lot faces one or more roads of any
// categories (the owner: a tower facing four collectors gets four-sided architecture; a house
// backing onto an arterial may get a tall fence), so every side is recorded, one character per
// outline edge in ring order: A, C or L (a road), - (another lot) or o (open land: water,
// Undeveloped land, the site edge, the block's open ground). An edge on one of its block's sides is that
// side; the others were made by the cuts between the lots.

import type { OutlineSide, MultiPolygon, Point2 } from '../../doc/types.js';
import type { Category } from '../blocks/rules.js';

const PROBE = 1; // m beyond the edge, to see what's on the other side

export function edgesOf(lot: MultiPolygon, on: (p: Point2) => OutlineSide | null, inBlock: (p: Point2) => 'lot' | 'open' | null): string {
  let out = '';
  for (const poly of lot) for (const ring of poly) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const mid: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const side = on(mid);
    if (side) { out += side.facing === 'open' ? 'o' : side.facing; continue; }
    // Rings keep the interior on their left, so outward is to the right.
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const beyond: Point2 = [mid[0] + ((b[1] - a[1]) / L) * PROBE, mid[1] - ((b[0] - a[0]) / L) * PROBE];
    out += inBlock(beyond) === 'lot' ? '-' : 'o';
  }
  return out;
}

const SAMPLE = 2; // m between samples along the outline when finding the front

/** The lot's front: the highest-ranked allowed road it runs along for at least `minRun` (the owner:
 *  lots favor fronting the same road, so a total order on roads, larger always beating lesser),
 *  else the allowed road it runs along furthest. Sampled along the whole outline, so a short allowed
 *  stretch at the end of a side that is mostly another road still counts. */
export function frontOf(lot: MultiPolygon, on: (p: Point2) => OutlineSide | null, allowed: Category[], minRun = 0): { category: Category; road?: string; /** how far it runs along it, m */ run: number } | null {
  // By road, so the front's road (its route) comes with its category: addresses use it.
  const found = new Map<string, { side: OutlineSide; run: number }>();
  for (const poly of lot) for (const ring of poly) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.max(1, Math.round(L / SAMPLE));
    for (let k = 0; k < n; k++) {
      const side = on([a[0] + ((b[0] - a[0]) * (k + 0.5)) / n, a[1] + ((b[1] - a[1]) * (k + 0.5)) / n]);
      if (!side || side.facing === 'open' || !allowed.includes(side.facing)) continue;
      const key = `${side.facing}|${side.road}`, had = found.get(key);
      if (had) had.run += L / n; else found.set(key, { side, run: L / n });
    }
  }
  const all = [...found.values()], rank = (x: { side: OutlineSide }) => x.side.rank ?? 0;
  const pick = all.filter(x => x.run >= minRun).sort((x, y) => rank(y) - rank(x))[0] ?? all.sort((x, y) => y.run - x.run)[0];
  return pick ? { category: pick.side.facing as Category, run: pick.run, ...(pick.side.road ? { road: pick.side.road } : {}) } : null;
}
