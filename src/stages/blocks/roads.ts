// Which road, if any, a point on a piece's outline lies against. Pieces are cut out by road bands,
// so an outline point beside a road sits half that road's width from its centreline. A spatial
// hash of centreline segments keeps the lookup local (thousands of streets per city).

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { bounds } from '../../grammar/polygon.js';
import type { Category } from './rules.js';

export interface RoadLine { points: Point2[]; category: Category; /** half the road's width */ half: number; /** its route, for addresses */ id?: string }

const TOL = 1.5; // m: Clipper's offsets and rounding put outlines within millimetres; slack for arcs

export class RoadIndex {
  private cells = new Map<string, { a: Point2; b: Point2; road: RoadLine }[]>();
  constructor(private cell = 50) {}

  add(road: RoadLine): void {
    const r = road.half + TOL;
    for (let i = 0; i + 1 < road.points.length; i++) {
      const a = road.points[i], b = road.points[i + 1];
      const x0 = Math.floor((Math.min(a[0], b[0]) - r) / this.cell), x1 = Math.floor((Math.max(a[0], b[0]) + r) / this.cell);
      const z0 = Math.floor((Math.min(a[1], b[1]) - r) / this.cell), z1 = Math.floor((Math.max(a[1], b[1]) + r) / this.cell);
      for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
        const k = `${x},${z}`;
        let list = this.cells.get(k);
        if (!list) this.cells.set(k, (list = []));
        list.push({ a, b, road });
      }
    }
  }

  /** The road whose edge passes through p (within a metre and a half), nearest edge first. */
  at(p: Point2): RoadLine | null {
    const list = this.cells.get(`${Math.floor(p[0] / this.cell)},${Math.floor(p[1] / this.cell)}`);
    if (!list) return null;
    let best: RoadLine | null = null, bestGap = TOL;
    for (const { a, b, road } of list) {
      const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
      const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0;
      const gap = Math.abs(Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]) - road.half);
      if (gap <= bestGap) { bestGap = gap; best = road; }
    }
    return best;
  }

  /** Is p inside some road's band (not just on its edge)? */
  inside(p: Point2): boolean {
    const list = this.cells.get(`${Math.floor(p[0] / this.cell)},${Math.floor(p[1] / this.cell)}`);
    return !!list?.some(({ a, b, road }) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
      const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0;
      return Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]) < road.half - TOL;
    });
  }
}

const NEAR = 2 * TOL; // m past the road's edge
const REJOINS = 100; // m a road may be away and still be one with where it comes back

/** The stretches of roads that run beside a piece's outline, or up to `within` meters from it. */
export function nearStretches(roads: RoadLine[], fp: MultiPolygon, within = 0): RoadLine[] {
  const b = bounds(fp), edges = fp.flat().flatMap(ring => ring.map((p, i): [Point2, Point2] => [p, ring[(i + 1) % ring.length]]));
  const out: RoadLine[] = [];
  for (const { points, category, half } of roads) {
    const r = half + NEAR + within, near = (p: Point2, q: Point2) => {
      const x0 = Math.min(p[0], q[0]) - r, x1 = Math.max(p[0], q[0]) + r, z0 = Math.min(p[1], q[1]) - r, z1 = Math.max(p[1], q[1]) + r;
      if (x1 < b.minX || x0 > b.maxX || z1 < b.minZ || z0 > b.maxZ) return false;
      return edges.some(([u, v]) => Math.max(u[0], v[0]) >= x0 && Math.min(u[0], v[0]) <= x1 && Math.max(u[1], v[1]) >= z0 && Math.min(u[1], v[1]) <= z1 && between(p, q, u, v) <= r);
    };
    let from = -1, to = -1, away = 0;
    const end = () => { if (from >= 0) out.push({ points: points.slice(from, to + 2), category, half }); from = -1; };
    for (let i = 0; i + 1 < points.length; i++) {
      if (near(points[i], points[i + 1])) { if (from < 0) from = i; to = i; away = 0; continue; }
      away += Math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1]);
      if (away > REJOINS) end();
    }
    end();
  }
  return out;
}

/** How far apart two segments are. */
function between(a: Point2, b: Point2, c: Point2, d: Point2): number {
  const side = (o: Point2, p: Point2, q: Point2) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
  if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return 0;
  const to = (p: Point2, u: Point2, v: Point2) => {
    const dx = v[0] - u[0], dz = v[1] - u[1], L2 = dx * dx + dz * dz, t = L2 ? Math.max(0, Math.min(1, ((p[0] - u[0]) * dx + (p[1] - u[1]) * dz) / L2)) : 0;
    return Math.hypot(u[0] + dx * t - p[0], u[1] + dz * t - p[1]);
  };
  return Math.min(to(a, c, d), to(b, c, d), to(c, a, b), to(d, a, b));
}
