// The site's own picture in squares: after an edit, those it touches are painted afresh (in the paint worker) and put
// back in place.

import type { MultiPolygon } from '../../doc/types.js';

export const TILE = 64; // px
/** A square picture of a place, `px` pixels across (a multiple of TILE). */
export interface Frame { minX: number; minZ: number; size: number; px: number }

/** Marks the squares some footprints touch, by number, row by row. */
export function tilesUnder(polys: { footprint: MultiPolygon }[], { minX, minZ, size, px }: Frame, on = new Set<number>()): Set<number> {
  const across = px / TILE, side = (TILE * size) / px, at = (v: number) => Math.max(0, Math.min(across - 1, Math.floor(v / side)));
  for (const { footprint } of polys) for (const [ring] of footprint) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of ring ?? []) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    if (x0 > x1) continue;
    for (let j = at(z0 - minZ); j <= at(z1 - minZ); j++) for (let i = at(x0 - minX); i <= at(x1 - minX); i++) on.add(j * across + i);
  }
  return on;
}
/** Where a square lies on the ground. */
export function placeOf(tile: number, { minX, minZ, size, px }: Frame): [minX: number, minZ: number, size: number] {
  const across = px / TILE, side = (TILE * size) / px;
  return [minX + (tile % across) * side, minZ + Math.floor(tile / across) * side, side];
}
/** Puts painted squares (one after another) in their places. */
export function putTiles(picture: Uint8Array, tiles: ArrayLike<number>, painted: Uint8Array, px: number): void {
  const across = px / TILE, row = TILE * 4;
  for (let k = 0; k < tiles.length; k++) {
    const x = (tiles[k] % across) * row, z = Math.floor(tiles[k] / across) * TILE;
    for (let r = 0; r < TILE; r++) { const from = (k * TILE + r) * row; picture.set(painted.subarray(from, from + row), (z + r) * px * 4 + x); }
  }
}
