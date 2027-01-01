// How the land climbs (2026-12-30-terrain-grades-design.md): from the water, each cell at its own grade. A point's height is
// the least there is to climb to it: along any way over the land, each cell crossed costs its grade times the distance. So no cell is
// steeper than its grade, there are no cliffs, and a pond, which costs nothing to cross, is level by itself. Pure.

import type { Point2 } from '../../doc/types.js';
import { vkey, type Cell } from './cells.js';

/** m between the points put along a long edge between two cells, so that the ways over a cell are nearly straight */
const STEP_SHARE = 1 / 7;

/** A binary heap of nodes by height. */
class Heap {
  private at: number[] = []; private by: number[] = [];
  get size() { return this.at.length; }
  push(node: number, h: number) {
    let i = this.at.length;
    this.at.push(node); this.by.push(h);
    while (i) { const p = (i - 1) >> 1; if (this.by[p] <= h) break; this.at[i] = this.at[p]; this.by[i] = this.by[p]; i = p; }
    this.at[i] = node; this.by[i] = h;
  }
  pop(): [number, number] {
    const top: [number, number] = [this.at[0], this.by[0]], node = this.at.pop()!, h = this.by.pop()!, n = this.at.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.by[c + 1] < this.by[c]) c++;
        if (this.by[c] >= h) break;
        this.at[i] = this.at[c]; this.by[i] = this.by[c]; i = c;
      }
      this.at[i] = node; this.by[i] = h;
    }
    return top;
  }
}

const after = (a: Point2, b: Point2) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
/** The points dividing an edge in `n`, the very same from either end. */
function between(a: Point2, b: Point2, n: number): Point2[] {
  if (after(a, b)) return between(b, a, n).reverse();
  return Array.from({ length: Math.max(0, n - 1) }, (_, j) => [a[0] + ((b[0] - a[0]) * (j + 1)) / n, a[1] + ((b[1] - a[1]) * (j + 1)) / n]);
}

/** The ways over a site's land: its cells' corners, points along their edges and their middles, each cell's all joined to each other. */
export class Ways {
  readonly points: Point2[] = [];
  /** by corner, as `vkey` has it */
  readonly corner = new Map<string, number>();
  /** each cell's middle */
  readonly middle: number[] = [];
  /** each cell's nodes, its middle last */
  readonly nodes: number[][] = [];
  private cellsOf: number[][] = [];
  private step: number;

  constructor(cells: Cell[], cellSize: number) {
    const step = this.step = Math.max(20, cellSize * STEP_SHARE);
    const add = (p: Point2) => this.points.push(p) - 1;
    const node = (p: Point2): number => { const k = vkey(p); let n = this.corner.get(k); if (n === undefined) this.corner.set(k, n = add(p)); return n; };
    cells.forEach((c, i) => {
      const mine = new Set<number>();
      for (const ring of c.poly) ring.forEach((a, k) => {
        mine.add(node(a));
        const b = ring[(k + 1) % ring.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step);
        for (const p of between(a, b, n)) mine.add(node(p));
      });
      const m = add(c.seed);
      mine.add(m);
      this.middle.push(m);
      this.nodes.push([...mine]);
      for (const n of mine) (this.cellsOf[n] ??= []).push(i);
    });
  }

  /** A cell's outline with the points along its edges that its ground must bend at: where the land lies more than `off` from
   *  straight between those either side. `bank`: the water's points, where it stays straight, as the water's own outline is. */
  bent(ring: Point2[], height: (p: Point2) => number, off: number, bank: (p: Point2) => boolean): Point2[] {
    return ring.flatMap((a, k) => {
      const b = ring[(k + 1) % ring.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / this.step);
      if (n < 2) return [a];
      // (worked out one way round whichever cell asks, so both have the same)
      const turned = after(a, b), all = turned ? [b, ...between(b, a, n), a] : [a, ...between(a, b, n), b], h = all.map(height), wet = all.map(bank), keep = new Set<number>();
      const split = (i: number, j: number) => {
        let far = off, at = -1;
        for (let m = i + 1; m < j; m++) { if (wet[m]) continue; const d = Math.abs(h[m] - h[i] - ((h[j] - h[i]) * (m - i)) / (j - i)); if (d > far) { far = d; at = m; } }
        if (at >= 0) { keep.add(at); split(i, at); split(at, j); }
      };
      split(0, n);
      const mid = [...keep].sort((x, y) => x - y).map(m => all[m]);
      return [a, ...(turned ? mid.reverse() : mid)];
    });
  }

  /** The least height to climb to each node from those `fixed` (which stay as they are), at `grade` m a meter across each
   *  cell; `down`: the least it may lie below them, falling away instead. Infinity (down: -Infinity) where there's no way. */
  from(fixed: ReadonlyMap<number, number>, grade: (cell: number) => number, down = false): Float64Array {
    const s = down ? -1 : 1, h = new Float64Array(this.points.length).fill(Infinity), done = new Uint8Array(h.length), heap = new Heap();
    for (const [n, e] of fixed) { h[n] = s * e; heap.push(n, s * e); }
    while (heap.size) {
      const [n, at] = heap.pop();
      if (done[n] || at > h[n]) continue;
      done[n] = 1;
      const [x, z] = this.points[n];
      for (const c of this.cellsOf[n]) {
        const g = grade(c);
        for (const m of this.nodes[c]) {
          if (done[m] || fixed.has(m)) continue;
          const q = this.points[m], to = at + g * Math.hypot(q[0] - x, q[1] - z);
          if (to < h[m]) { h[m] = to; heap.push(m, to); }
        }
      }
    }
    return down ? h.map(v => -v) : h;
  }
}
