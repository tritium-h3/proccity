// Painting a window of the tinted footprints, for the cascade's levels. Footprints cross to the
// paint worker once per view, packed into typed arrays (structured-cloning 20k nested arrays was
// the slow part), and are bucketed by bounding box so a 100 m window touches only its own lots.

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { paintOver } from '../rasterise.js';
import { placeOf, TILE, type Frame } from './tiles.js';
import { paintMesh, type PaintMesh } from './mesh.js';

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
  /** per footprint: the coarsest pixel (m) it's painted at (thin lines only speckle a coarse one) */
  upTo: Float32Array;
  /** per footprint: which pass it's painted in */
  pass: Uint8Array;
  /** per footprint: where it comes in its pass */
  order: Uint32Array;
}

/** `pass`: later ones are painted over earlier ones, whichever came first; and within one, by `order`, which the picture gives (`picture.ts`). */
export interface Painted { footprint: MultiPolygon; rgba: Rgba; upTo?: number; pass?: number; order?: number }

export function pack(list: Painted[]): PackedPolys {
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
  return { coords: Float64Array.from(coords), rings: Uint32Array.from(rings), polys: Uint32Array.from(polys), footprints: Uint32Array.from(footprints), rgba, upTo: Float32Array.from(list, p => p.upTo ?? Infinity), pass: Uint8Array.from(list, p => p.pass ?? 0), order: Uint32Array.from(list, p => p.order ?? 0) };
}
/** What's handed over with them, rather than copied. */
export const buffersOf = (p: PackedPolys): ArrayBufferLike[] => [p.coords, p.rings, p.polys, p.footprints, p.rgba, p.upTo, p.pass, p.order].map(a => a.buffer);

const CELL = 250; // m

interface Item { footprint: MultiPolygon; rgba: Rgba; upTo: number; pass: number; order: number; box: [number, number, number, number] }

export class PolyIndex {
  private items: (Item | undefined)[] = [];
  private cells = new Map<string, number[]>();
  private grid = new Uint8Array(0);

  constructor(p: PackedPolys) { this.add(p); }

  /** Takes footprints away, by their number (from 0, as they were added), and adds others. */
  change(gone: Uint32Array, made: PackedPolys) {
    for (const f of gone) this.items[f] = undefined;
    this.add(made);
  }

  private add(p: PackedPolys) {
    const n = p.footprints.length - 1, first = this.items.length;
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
      this.items.push({ footprint, rgba, upTo: p.upTo[f], pass: p.pass[f], order: p.order[f], box: [x0, z0, x1, z1] });
      if (x0 > x1) continue;
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
        for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
          const k = `${i},${j}`, l = this.cells.get(k);
          if (l) l.push(first + f); else this.cells.set(k, [first + f]);
        }
    }
  }

  /** Paint a window at `px`², each pixel the average of `ss`×`ss` samples, so edges blend rather
   *  than step (the owner saw 0.1 m stair-steps at eye level). Colours average weighted by alpha:
   *  an empty sample has no colour to darken the edge with. */
  paint(minX: number, minZ: number, size: number, px: number, ss = 1): Uint8Array {
    const fine = this.paintRaw(minX, minZ, size, px * ss, size / px);
    if (ss === 1) return fine.slice();
    const out = new Uint8Array(px * px * 4), n = ss * ss, w = px * ss;
    for (let j = 0; j < px; j++) for (let i = 0; i < px; i++) {
      let a = 0, r = 0, g = 0, b = 0;
      for (let y = 0; y < ss; y++) {
        let k = ((j * ss + y) * w + i * ss) * 4;
        for (let x = 0; x < ss; x++, k += 4) {
          const al = fine[k + 3];
          if (!al) continue;
          a += al; r += fine[k] * al; g += fine[k + 1] * al; b += fine[k + 2] * al;
        }
      }
      if (!a) continue;
      const o = (j * px + i) * 4;
      out[o] = Math.round(r / a); out[o + 1] = Math.round(g / a); out[o + 2] = Math.round(b / a); out[o + 3] = Math.round(a / n);
    }
    return out;
  }

  /** Some squares of a picture, one after another (`tiles.ts`). */
  tiles(tiles: Uint32Array, frame: Frame): Uint8Array {
    const bytes = TILE * TILE * 4, out = new Uint8Array(tiles.length * bytes);
    tiles.forEach((t, k) => { const [x, z, side] = placeOf(t, frame); paintOver(out.subarray(k * bytes, (k + 1) * bytes), this.within(x, z, side, side / TILE), x, z, side, TILE); });
    return out;
  }

  /** A window's shapes as triangles, in order. */
  mesh(minX: number, minZ: number, size: number, pixel: number): PaintMesh {
    return paintMesh(this.within(minX, minZ, size, pixel), minX + size / 2, minZ + size / 2);
  }

  private within(minX: number, minZ: number, size: number, pixel: number) {
    const maxX = minX + size, maxZ = minZ + size;
    const ids = new Set<number>();
    const i0 = Math.floor(minX / CELL), i1 = Math.floor(maxX / CELL), j0 = Math.floor(minZ / CELL), j1 = Math.floor(maxZ / CELL);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > this.cells.size) {
      this.items.forEach((_, f) => ids.add(f));
    } else {
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const f of this.cells.get(`${i},${j}`) ?? []) ids.add(f);
    }
    // Pass by pass, by their order there, and as they came.
    const seen = ({ box, upTo }: Item) => pixel <= upTo && box[2] >= minX && box[0] <= maxX && box[3] >= minZ && box[1] <= maxZ;
    return [...ids].filter(f => this.items[f] && seen(this.items[f]!)).sort((a, b) => { const p = this.items[a]!, q = this.items[b]!; return p.pass - q.pass || p.order - q.order || a - b; }).map(f => this.items[f]!);
  }

  private paintRaw(minX: number, minZ: number, size: number, px: number, pixel: number): Uint8Array {
    // One grid, kept: a new 36 MB for each level was most of the time.
    if (this.grid.length !== px * px * 4) this.grid = new Uint8Array(px * px * 4); else this.grid.fill(0);
    paintOver(this.grid, this.within(minX, minZ, size, pixel), minX, minZ, size, px);
    return this.grid;
  }
}
