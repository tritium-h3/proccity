// Which pieces of land touch (a shared boundary of a certain length, so a corner doesn't count), and what it costs to travel
// between them: the distance between their middles, dearer on slopes and hills; across water it's possible only where the
// two banks come close, and dearer too.

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { intersect, offsetPolygons } from '../../grammar/clipper.js';
import { area, bounds } from '../../grammar/polygon.js';
import type { TerrainKind } from './rules.js';

export const TOUCH = 3;
const FACTOR: Record<TerrainKind, number> = { flat: 1, slope: 1.4, hills: 3 };
const WATER_FACTOR = 1.8;

export interface Parcel { footprint: MultiPolygon; terrain: TerrainKind; area: number; centroid: Point2 }
export interface Graph {
  /** touching pieces, sorted */
  neighbors: number[][];
  /** neighbors plus water crossings */
  travel: { to: number; cost: number }[][];
}

/** Length of the boundary two footprints share: the overlap of 1 m buffers is a strip 2 m wide. */
export function sharedLength(a: MultiPolygon, b: MultiPolygon): number {
  return area(intersect(offsetPolygons(a, 1), offsetPolygons(b, 1))) / 2;
}

/** `touch`: how much border makes two pieces neighbors (m); `crossing`: how wide a water may be crossed. */
export function buildGraph(ds: Parcel[], crossing: number, touch = TOUCH): Graph {
  const n = ds.length;
  const box = ds.map(d => bounds(d.footprint));
  const grown = ds.map(d => offsetPolygons(d.footprint, crossing / 2));
  const neighbors: number[][] = ds.map(() => []);
  const travel: { to: number; cost: number }[][] = ds.map(() => []);
  const dist = (i: number, j: number) => Math.hypot(ds[i].centroid[0] - ds[j].centroid[0], ds[i].centroid[1] - ds[j].centroid[1]);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const gap = Math.max(box[i].minX - box[j].maxX, box[j].minX - box[i].maxX, box[i].minZ - box[j].maxZ, box[j].minZ - box[i].maxZ);
    if (gap > crossing) continue;
    const factor = Math.max(FACTOR[ds[i].terrain], FACTOR[ds[j].terrain]);
    if (gap <= 1 && sharedLength(ds[i].footprint, ds[j].footprint) >= touch) {
      neighbors[i].push(j); neighbors[j].push(i);
      const cost = dist(i, j) * factor;
      travel[i].push({ to: j, cost }); travel[j].push({ to: i, cost });
    } else if (area(intersect(grown[i], grown[j])) > 0) {
      const cost = dist(i, j) * factor * WATER_FACTOR;
      travel[i].push({ to: j, cost }); travel[j].push({ to: i, cost });
    }
  }
  return { neighbors, travel };
}

/** Shortest travel distance from the nearest source (Infinity where unreachable). */
export function travelFrom(g: Graph, sources: number[]): number[] {
  const d = g.travel.map(() => Infinity), heap: [number, number][] = [];
  const push = (at: number, cost: number) => {
    let i = heap.push([cost, at]) - 1;
    for (; i > 0; i = (i - 1) >> 1) { const up = (i - 1) >> 1; if (heap[up][0] <= heap[i][0]) break; [heap[up], heap[i]] = [heap[i], heap[up]]; }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop()!;
    if (!heap.length) return top;
    heap[0] = last;
    for (let i = 0; ;) {
      let least = i;
      for (const k of [2 * i + 1, 2 * i + 2]) if (k < heap.length && heap[k][0] < heap[least][0]) least = k;
      if (least === i) return top;
      [heap[least], heap[i]] = [heap[i], heap[least]]; i = least;
    }
  };
  for (const s of sources) { d[s] = 0; push(s, 0); }
  while (heap.length) {
    const [cost, u] = pop();
    if (cost > d[u]) continue;
    for (const e of g.travel[u]) if (cost + e.cost < d[e.to]) { d[e.to] = cost + e.cost; push(e.to, d[e.to]); }
  }
  return d;
}
