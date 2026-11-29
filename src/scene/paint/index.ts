// Painting a window of the tinted footprints, for the cascade's levels. Footprints cross to the
// paint worker once per view, packed into typed arrays (structured-cloning 20k nested arrays was
// the slow part), and are bucketed by bounding box so a 100 m window touches only its own lots.

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { rasterise } from '../rasterise.js';

export type Rgba = [number, number, number, number];
export interface PackedPolys {
  coords: Float64Array;
  /** start of each ring, in points; one extra entry at the end */
  rings: Uint32Array;
  /** first ring of each polygon; one extra entry at the end */
  polys: Uint32Array;
  /** first polygon of each footprint; one extra entry at the end */
  footprints: Uint32Array;
  /** 4 bytes per footprint */
  rgba: Uint8Array;
}

export function pack(list: { footprint: MultiPolygon; rgba: Rgba }[]): PackedPolys {
  const coords: number[] = [], rings: number[] = [], polys: number[] = [], footprints: number[] = [];
  const rgba = new Uint8Array(list.length * 4);
  list.forEach(({ footprint, rgba: c }, i) => {
    footprints.push(polys.length);
    for (const poly of footprint) {
      polys.push(rings.length);
      for (const ring of poly) {
        rings.push(coords.length / 2);
        for (const [x, z] of ring) coords.push(x, z);
      }
    }
    rgba.set(c, i * 4);
  });
  rings.push(coords.length / 2); polys.push(rings.length); footprints.push(polys.length);
  return { coords: Float64Array.from(coords), rings: Uint32Array.from(rings), polys: Uint32Array.from(polys), footprints: Uint32Array.from(footprints), rgba };
}

const CELL = 250; // m

export class PolyIndex {
  private items: { footprint: MultiPolygon; rgba: Rgba; box: [number, number, number, number] }[] = [];
  private cells = new Map<string, number[]>();

  constructor(p: PackedPolys) {
    const n = p.footprints.length - 1;
    for (let f = 0; f < n; f++) {
      const footprint: MultiPolygon = [];
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let q = p.footprints[f]; q < p.footprints[f + 1]; q++) {
        const poly: Point2[][] = [];
        for (let r = p.polys[q]; r < p.polys[q + 1]; r++) {
          const ring: Point2[] = [];
          for (let k = p.rings[r]; k < p.rings[r + 1]; k++) {
            const x = p.coords[2 * k], z = p.coords[2 * k + 1];
            ring.push([x, z]);
            x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
          }
          poly.push(ring);
        }
        footprint.push(poly);
      }
      const rgba = Array.from(p.rgba.subarray(f * 4, f * 4 + 4)) as Rgba;
      this.items.push({ footprint, rgba, box: [x0, z0, x1, z1] });
      if (x0 > x1) continue;
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
        for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
          const k = `${i},${j}`, l = this.cells.get(k);
          if (l) l.push(f); else this.cells.set(k, [f]);
        }
    }
  }

  paint(minX: number, minZ: number, size: number, px: number): Uint8Array {
    const maxX = minX + size, maxZ = minZ + size;
    const ids = new Set<number>();
    const i0 = Math.floor(minX / CELL), i1 = Math.floor(maxX / CELL), j0 = Math.floor(minZ / CELL), j1 = Math.floor(maxZ / CELL);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > this.cells.size) {
      this.items.forEach((_, f) => ids.add(f));
    } else {
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const f of this.cells.get(`${i},${j}`) ?? []) ids.add(f);
    }
    // In the original order: later footprints paint over earlier ones.
    const chosen = [...ids].sort((a, b) => a - b).map(f => this.items[f])
      .filter(({ box }) => box[2] >= minX && box[0] <= maxX && box[3] >= minZ && box[1] <= maxZ);
    return rasterise(chosen, minX, minZ, size, px);
  }
}
