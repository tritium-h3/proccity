// Cutting farmland and open space (docs/superpowers/specs/2026-12-31-density-and-open-land-design.md, section 5): a farmhouse's lot on the
// road, and the rest into fields. A field needs no road: it's worked from the next.

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { difference, offsetPolyline, union } from '../../grammar/clipper.js';
import { area } from '../../grammar/polygon.js';
import { chordThrough, extend, obb, splitBand } from '../blocks/geometry.js';

/** m² a field is cut down to */
const FIELD = 7e4;
const KERF = 0.01; // m: a cut is a hair-thin band, merged back into one side
const HOUSE = { wide: 60, deep: 80 }; // m

/** A lot for the farmhouse: a rectangle back from the middle of the block's longest straight side on a road, if there's room. */
export function farmhouse(block: MultiPolygon, sides: { from: Point2; to: Point2; facing: string }[]): MultiPolygon | null {
  const on = sides.filter(s => s.facing !== 'open').map(s => ({ ...s, L: Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]) })).sort((a, b) => b.L - a.L);
  for (const { from, to, L } of on.slice(0, 4)) {
    if (L < HOUSE.wide) break;
    const u: Point2 = [(to[0] - from[0]) / L, (to[1] - from[1]) / L], n: Point2 = [-u[1], u[0]]; // (rings keep the interior on their left)
    const at = (a: number, b: number): Point2 => [from[0] + u[0] * a + n[0] * b, from[1] + u[1] * a + n[1] * b], a0 = (L - HOUSE.wide) / 2;
    const plot: MultiPolygon = [[[at(a0, 0), at(a0 + HOUSE.wide, 0), at(a0 + HOUSE.wide, HOUSE.deep), at(a0, HOUSE.deep)]]];
    // (all of it on the block, with land left over behind it)
    if (area(difference(plot, block)) < 0.5 && area(block) > 3 * area(plot)) return plot;
  }
  return null;
}

/** The land cut across its length until each piece is a field, a little unevenly. */
export function fields(land: MultiPolygon, rng: () => number): MultiPolygon[] {
  const out: MultiPolygon[] = [], queue = land.map((poly): MultiPolygon => [poly]);
  while (queue.length) {
    const piece = queue.pop()!, a = area(piece);
    const halves = a > 1.6 * FIELD ? halve(piece, 0.5 + 0.16 * (rng() - 0.5)) : null;
    if (halves) queue.push(...halves.flatMap(h => h.map((poly): MultiPolygon => [poly]))); else if (a > 1) out.push(piece);
  }
  // Slivers join the piece before them that they touch.
  const whole = out.filter(p => area(p) >= 0.08 * FIELD), bits = out.filter(p => area(p) < 0.08 * FIELD);
  if (!whole.length) return out;
  for (const bit of bits) {
    const i = whole.findIndex(p => { const u = union(p, bit); return u.length === p.length && Math.abs(area(u) - area(p) - area(bit)) < 1; });
    if (i >= 0) whole[i] = union(whole[i], bit); else whole.push(bit);
  }
  return whole;
}

function halve(piece: MultiPolygon, at: number): [MultiPolygon, MultiPolygon] | null {
  const box = obb(piece), d: Point2 = [Math.cos(box.axis), Math.sin(box.axis)], off = (at - 0.5) * box.long, p: Point2 = [box.center[0] + d[0] * off, box.center[1] + d[1] * off];
  const chord = chordThrough(piece, p, [-d[1], d[0]]), s = chord && splitBand(piece, offsetPolyline(extend(chord, 1), KERF / 2, 'butt'));
  return s ? [union(s[1], s[0]), s[2]] : null;
}
