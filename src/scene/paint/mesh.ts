// Painted footprints as triangles, in the order they're painted: what's drawn afresh for each view near the
// camera (cascade/sharp.ts), where a texture's pixels would show.

import earcut from 'earcut';
import type { MultiPolygon } from '../../doc/types.js';
import type { Rgba } from './index.js';

export interface PaintMesh {
  /** x, z per corner, from the window's middle (small numbers, so they stay exact on the GPU) */
  at: Float32Array;
  /** four bytes per corner */
  rgba: Uint8Array;
  /** per corner: 1 for a thin thing, which fades out before it's narrower than a pixel */
  thin: Float32Array;
  index: Uint32Array;
}

export function paintMesh(items: { footprint: MultiPolygon; rgba: Rgba; upTo: number }[], cx: number, cz: number): PaintMesh {
  const at: number[] = [], rgba: number[] = [], thin: number[] = [], index: number[] = [];
  for (const { footprint, rgba: c, upTo } of items) for (const rings of footprint) {
    const poly = rings.filter((ring, i) => !i || ring.length > 2); // (rounding can leave an empty hole)
    const first = at.length / 2, flat: number[] = [], holes: number[] = [];
    poly.forEach((ring, i) => { if (i) holes.push(flat.length / 2); for (const [x, z] of ring) flat.push(x - cx, z - cz); });
    if (flat.length < 6) continue;
    for (const v of flat) at.push(v);
    for (let i = 0; i < flat.length / 2; i++) { rgba.push(c[0], c[1], c[2], c[3]); thin.push(upTo < Infinity ? 1 : 0); }
    if (flat.length === 8 && !holes.length && convex(flat)) index.push(first, first + 1, first + 2, first, first + 2, first + 3);
    else for (const i of earcut(flat, holes)) index.push(first + i);
  }
  return { at: Float32Array.from(at), rgba: Uint8Array.from(rgba), thin: Float32Array.from(thin), index: Uint32Array.from(index) };
}

/** Whether four corners make a convex shape (most of what's painted: earcut isn't needed). */
function convex(q: number[]): boolean {
  let way = 0;
  for (let i = 0; i < 4; i++) {
    const a = 2 * i, b = 2 * ((i + 1) % 4), c = 2 * ((i + 2) % 4), t = Math.sign((q[b] - q[a]) * (q[c + 1] - q[b + 1]) - (q[b + 1] - q[a + 1]) * (q[c] - q[b]));
    if (!t || (way && t !== way)) return false;
    way = t;
  }
  return true;
}
