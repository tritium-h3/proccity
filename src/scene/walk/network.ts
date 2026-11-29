// The walker's constraint: where you may stand. For now the road network (arterial, collector and
// local strips, and bridges); later perhaps paths and open ground. Movement itself knows nothing of
// roads: it asks `move` for the allowed position, so loosening the rule is a change here alone.
// A move off the network slides along the road's edge rather than stopping dead.

import { walk } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode } from '../../doc/types.js';
import { bounds, containsPoint } from '../../grammar/polygon.js';

const ROAD_KINDS = new Set(['arterial', 'collector', 'local', 'bridge']);
const CELL = 50; // m
const SUBSTEP = 1; // m: longer moves are split, so a fast walker can't jump a gap
const INSET = 0.25; // m inside the edge, where a walker is dropped
const NUDGE = 0.01; // m back inside, after sliding along an edge

export function roadFootprints(tree: RegionNode): MultiPolygon[] {
  const out: MultiPolygon[] = [];
  walk(tree, n => { if (ROAD_KINDS.has(n.kind)) out.push(n.geometry.footprint); });
  return out;
}

type Seg = [Point2, Point2];

export class RoadNetwork {
  private polys: { fp: MultiPolygon; box: { minX: number; minZ: number; maxX: number; maxZ: number } }[] = [];
  private polyCells = new Map<string, number[]>();
  private segs: Seg[] = [];
  private segCells = new Map<string, number[]>();

  constructor(footprints: MultiPolygon[]) {
    const add = (cells: Map<string, number[]>, i: number, x0: number, z0: number, x1: number, z1: number) => {
      for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++)
        for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) {
          const k = `${x},${z}`, l = cells.get(k);
          if (l) l.push(i); else cells.set(k, [i]);
        }
    };
    for (const fp of footprints) {
      const box = bounds(fp);
      if (!Number.isFinite(box.minX)) continue;
      add(this.polyCells, this.polys.length, box.minX, box.minZ, box.maxX, box.maxZ);
      this.polys.push({ fp, box });
      for (const poly of fp) for (const ring of poly) for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        add(this.segCells, this.segs.length, Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1]));
        this.segs.push([a, b]);
      }
    }
  }

  contains(p: Point2): boolean {
    for (const i of this.polyCells.get(key(p)) ?? []) {
      const { fp, box } = this.polys[i];
      if (p[0] >= box.minX && p[0] <= box.maxX && p[1] >= box.minZ && p[1] <= box.maxZ && containsPoint(fp, p)) return true;
    }
    return false;
  }

  /** The nearest point on the network (itself when on it), a little inside the edge: a walker
   *  dropped exactly on an edge couldn't walk along it (rounding put each step just outside). */
  nearest(p: Point2): Point2 {
    if (this.contains(p)) return p;
    let best: Seg | null = null, bq: Point2 = p, bd = Infinity;
    for (const s of this.segs) {
      const q = closest(s, p), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (d < bd) { bd = d; best = s; bq = q; }
    }
    return (best && this.inside(bq, best, INSET)) ?? bq;
  }

  /** How far you could walk straight on from `p` facing `yaw` (forward is (−sin, −cos)), up to `max`. */
  room(p: Point2, yaw: number, max: number): number {
    const end = this.move(p, [p[0] - Math.sin(yaw) * max, p[1] - Math.cos(yaw) * max]);
    return Math.hypot(end[0] - p[0], end[1] - p[1]);
  }

  move(from: Point2, to: Point2): Point2 {
    const n = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / SUBSTEP));
    const dx = (to[0] - from[0]) / n, dz = (to[1] - from[1]) / n;
    let p = from;
    for (let i = 0; i < n; i++) {
      const next = this.step(p, dx, dz);
      if (next === p) break;
      p = next;
    }
    return p;
  }

  private step(p: Point2, dx: number, dz: number): Point2 {
    const q: Point2 = [p[0] + dx, p[1] + dz];
    if (this.contains(q)) return q;
    // Slide: keep the part of the move along the nearest edge.
    const s = this.nearestSeg(q);
    if (!s) return p;
    const ex = s[1][0] - s[0][0], ez = s[1][1] - s[0][1], L = Math.hypot(ex, ez);
    if (L < 1e-9) return p;
    const t = (dx * ex + dz * ez) / L;
    if (Math.abs(t) < 1e-6) return p;
    const r: Point2 = [p[0] + (ex / L) * t, p[1] + (ez / L) * t];
    // Sliding along the very edge rounds to just outside about half the time: nudge back in.
    return this.contains(r) ? r : this.inside(r, s, NUDGE) ?? p;
  }

  /** `p` moved `by` metres off the segment's line, to whichever side is on the network. */
  private inside(p: Point2, [a, b]: Seg, by: number): Point2 | null {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1e-9) return null;
    const nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
    for (const side of [1, -1]) {
      const q: Point2 = [p[0] + nx * by * side, p[1] + nz * by * side];
      if (this.contains(q)) return q;
    }
    return null;
  }

  private nearestSeg(p: Point2): Seg | null {
    const cx = Math.floor(p[0] / CELL), cz = Math.floor(p[1] / CELL);
    let best: Seg | null = null, bd = Infinity;
    for (let x = cx - 1; x <= cx + 1; x++) for (let z = cz - 1; z <= cz + 1; z++)
      for (const i of this.segCells.get(`${x},${z}`) ?? []) {
        const q = closest(this.segs[i], p), d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d < bd) { bd = d; best = this.segs[i]; }
      }
    return best;
  }
}

const key = (p: Point2) => `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;

function closest([a, b]: Seg, p: Point2): Point2 {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0;
  return [a[0] + dx * t, a[1] + dz * t];
}
