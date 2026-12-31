// What the map can label, gathered once per city view: district names at a point well inside each
// district, places' names (parks, schools, woods …) on their lots, and road names along their centerlines (arterial routes, then streets). Pure: no DOM,
// no Three.js. Only stages up to the one shown are labeled (no street names over the terrain).

import { walk } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode } from '../../doc/types.js';
import { toOutline } from '../../grammar/line.js';
import { area, bounds, centroid, containsPoint } from '../../grammar/polygon.js';
import type { DisplayNames } from '../../naming/display.js';

export type RoadClass = 'A' | 'C' | 'L';

export interface AreaLabel { text: string; at: Point2; /** m: about how wide the region is */ span: number }

export interface LinePiece {
  points: Point2[];
  /** cumulative length at each point */
  along: number[];
  box: { minX: number; minZ: number; maxX: number; maxZ: number };
}

export interface LineLabel { text: string; cls: RoadClass; route: string; pieces: LinePiece[]; length: number }

/** `green`: a park or open land, not a building's grounds */
export interface PlaceLabel extends AreaLabel { green: boolean }

export interface LabelSources { areas: AreaLabel[]; places: PlaceLabel[]; lines: LineLabel[] }

export function piece(points: Point2[]): LinePiece {
  const along = [0];
  for (let i = 1; i < points.length; i++) along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const box = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
  for (const [x, z] of points) {
    box.minX = Math.min(box.minX, x); box.maxX = Math.max(box.maxX, x);
    box.minZ = Math.min(box.minZ, z); box.maxZ = Math.max(box.maxZ, z);
  }
  return { points, along, box };
}

/** A point well inside a region (roughly the center of its largest inscribed circle): a centroid
 *  can fall outside a curved district, or on its edge. A coarse grid search, then a finer one. */
export function labelPoint(fp: MultiPolygon): Point2 {
  const b = bounds(fp);
  let best: Point2 = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2], bestD = -1;
  let cx = best[0], cz = best[1], hw = (b.maxX - b.minX) / 2, hh = (b.maxZ - b.minZ) / 2;
  for (let pass = 0; pass < 2; pass++) {
    const N = 16;
    for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
      const p: Point2 = [cx - hw + (2 * hw * i) / N, cz - hh + (2 * hh * j) / N];
      if (!containsPoint(fp, p)) continue;
      const d = toOutline(fp, p);
      if (d > bestD) { bestD = d; best = p; }
    }
    [cx, cz] = best;
    hw /= 6; hh /= 6;
  }
  return best;
}

export function labelSources(tree: RegionNode, names: DisplayNames | undefined, shown: Set<string>): LabelSources {
  const areas: AreaLabel[] = [];
  if (shown.has('districts')) {
    walk(tree, n => {
      if (n.kind !== 'district') return;
      const text = names ? names.region(n) : (n.attrs.districtName as string | undefined);
      if (text) areas.push({ text, at: labelPoint(n.geometry.footprint), span: Math.sqrt(area(n.geometry.footprint)) });
    });
  }

  const places: PlaceLabel[] = [];
  if (shown.has('lots')) walk(tree, n => {
    if (n.kind !== 'lot') return;
    const text = names ? names.region(n) : (n.attrs.placeName as string | undefined);
    if (!text) return;
    const fp = n.geometry.footprint, c = centroid(fp);
    places.push({ text, at: containsPoint(fp, c) ? c : labelPoint(fp), span: Math.sqrt(area(fp)), green: !n.children.some(k => k.kind === 'building') });
  });

  const byRoute = new Map<string, LineLabel>();
  const add = (route: string, generated: string | undefined, cls: RoadClass, points: Point2[]) => {
    const text = (names?.route(route)) ?? generated;
    if (!text || points.length < 2) return;
    let l = byRoute.get(route);
    if (!l) { l = { text, cls, route, pieces: [], length: 0 }; byRoute.set(route, l); }
    const p = piece(points);
    l.pieces.push(p);
    l.length += p.along[p.along.length - 1];
  };
  if (shown.has('arterials')) for (const r of tree.data?.roads ?? []) add(r.route ?? r.id, r.name, 'A', r.points);
  if (shown.has('blocks')) for (const s of tree.data?.streets ?? []) add(s.route ?? s.id, s.name, s.category, s.points);
  return { areas, places, lines: [...byRoute.values()] };
}
