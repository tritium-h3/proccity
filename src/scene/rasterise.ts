// Fills footprints into an RGBA pixel grid (row-major, rows along z), sampling at pixel
// centres with the even-odd rule so holes stay empty. Used to bake a stage's regions into a
// texture the ground shader reads (district colours), so they cost no triangles.

import type { MultiPolygon } from '../doc/types.js';

type Painted = { footprint: MultiPolygon; rgba: [number, number, number, number] };

export function rasterise(polys: Painted[], minX: number, minZ: number, size: number, px: number): Uint8Array {
  const out = new Uint8Array(px * px * 4);
  paintOver(out, polys, minX, minZ, size, px);
  return out;
}

/** Paints more footprints over a grid already painted. */
export function paintOver(out: Uint8Array, polys: Painted[], minX: number, minZ: number, size: number, px: number): void {
  // Spans are filled as 32-bit words, a run at a time (a byte-wise set per pixel was most of the
  // cascade's paint time). Bytes stay RGBA in memory on little-endian machines, i.e. all of them
  // a browser runs on.
  const out32 = new Uint32Array(out.buffer, out.byteOffset, px * px);
  const cell = size / px;
  for (const { footprint, rgba } of polys) {
    const word = (rgba[0] | (rgba[1] << 8) | (rgba[2] << 16) | (rgba[3] << 24)) >>> 0;
    const rings = footprint.flat();
    // Only the rows the footprint spans.
    let zMin = Infinity, zMax = -Infinity;
    for (const ring of rings) for (const p of ring) { zMin = Math.min(zMin, p[1]); zMax = Math.max(zMax, p[1]); }
    const r0 = Math.max(0, Math.floor((zMin - minZ) / cell - 0.5)), r1 = Math.min(px - 1, Math.ceil((zMax - minZ) / cell));
    for (let row = r0; row <= r1; row++) {
      const z = minZ + (row + 0.5) * cell;
      const xs: number[] = [];
      for (const ring of rings) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [ax, az] = ring[j], [bx, bz] = ring[i];
        if ((az > z) !== (bz > z)) xs.push(ax + ((z - az) / (bz - az)) * (bx - ax));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const c0 = Math.max(0, Math.ceil((xs[k] - minX) / cell - 0.5)), c1 = Math.min(px - 1, Math.ceil((xs[k + 1] - minX) / cell - 0.5) - 1);
        if (c1 >= c0) out32.fill(word, row * px + c0, row * px + c1 + 1);
      }
    }
  }
}
