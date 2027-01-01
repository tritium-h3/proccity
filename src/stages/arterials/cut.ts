// Cutting the roads out of the districts (arterial and superblock pieces) and the river (bridge and water).

import type { MultiPolygon, RegionNode } from '../../doc/types.js';
import { childId } from '../../doc/tree.js';
import { difference, intersect, offsetPolyline, union } from '../../grammar/clipper.js';
import { area, bounds, containsPoint } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { slivers } from './space.js';
import type { Land } from './land.js';
import type { Road } from './network.js';

/** The pieces under each district and the river; how many bridges, and how many slivers of land too thin to use. */
export function cutRoads({ dists, s, river }: Land, roads: Road[]) {
  const children = new Map<string, RegionNode[]>();
  // Bands and their bounds, computed once per road.
  const bandCache = new Map<Road, { band: MultiPolygon; box: ReturnType<typeof bounds> }>();
  const bandInfo = (r: Road) => {
    let b = bandCache.get(r);
    if (!b) { const band = offsetPolyline(r.points, s.roadWidth / 2, 'round'); b = { band, box: bounds(band) }; bandCache.set(r, b); }
    return b;
  };
  const bandOf = (r: Road) => bandInfo(r).band;
  const overlaps = (a: ReturnType<typeof bounds>, b: ReturnType<typeof bounds>) => !(a.minX > b.maxX || a.maxX < b.minX || a.minZ > b.maxZ || a.maxZ < b.minZ);
  const near = (fp: MultiPolygon, rs: Road[]) => { const fb = bounds(fp); return rs.filter(r => overlaps(bandInfo(r).box, fb)); };
  const isThin = (fp: MultiPolygon) => slivers(fp, [], s.usableWidth).length > 0;

  // Each road's piece is its band minus
  //    the bands of earlier roads, taken locally (only bands overlapping the region).
  const order = new Map(roads.map((r, i) => [r, i]));
  const cut = (parent: RegionNode, roadKind: string, extra: (i: number) => RegionNode['attrs'], keep: (i: number, piece: MultiPolygon) => MultiPolygon = (_i, p) => p) => {
    const fp = parent.geometry.footprint;
    const local = near(fp, roads).sort((a, b) => order.get(a)! - order.get(b)!);
    const kids: RegionNode[] = [];
    let taken: MultiPolygon = [];
    for (const r of local) {
      const i = order.get(r)!;
      const piece = keep(i, intersect(fp, difference(bandOf(r), taken)));
      taken = union(taken, bandOf(r));
      if (area(piece) <= 0) continue;
      const name = `${roadKind}:${kids.length}`;
      kids.push({ id: childId(parent.id, name), name, kind: roadKind, stage: 'arterials', geometry: makeSlab(piece), attrs: extra(i), children: [] });
    }
    return { kids, covered: union(kids.flatMap(k => k.geometry.footprint), []), localAll: taken };
  };
  let sliverCount = 0;
  for (const d of dists) {
    const fp = d.geometry.footprint;
    const { kids, localAll } = cut(d, 'arterial', i => ({ road: roads[i].id, width: s.roadWidth }));
    difference(fp, localAll).filter(poly => area([poly]) > 0).forEach((poly, k) => {
      const name = `superblock:${k}`;
      kids.push({ id: childId(d.id, name), name, kind: 'superblock', stage: 'arterials', geometry: makeSlab([poly]), attrs: {}, children: [] });
    });
    children.set(d.id, kids);
    if (!isThin(fp) && area(intersect(fp, localAll)) > 1) sliverCount += slivers(fp, localAll, s.usableWidth).length;
  }
  let bridges = 0;
  if (river) {
    // A bridge is where a road's centerline actually crosses the river. A band grazing the
    // bank isn't one: its sliver stays water.
    const rfp = river.geometry.footprint;
    // Sampled every road width: smoothed segments can be kilometers long, and a few samples per
    // segment missed 150 m crossings, leaving them unbridged.
    const crosses = (r: Road) => r.points.some((p, i) => {
      if (containsPoint(rfp, p)) return true;
      if (i + 1 >= r.points.length) return false;
      const q = r.points[i + 1], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / s.roadWidth);
      for (let k = 1; k < n; k++) if (containsPoint(rfp, [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n])) return true;
      return false;
    });
    const { kids } = cut(river, 'bridge', i => ({ road: roads[i].id }), (i, piece) => (crosses(roads[i]) ? piece.filter(poly => area([poly]) >= s.roadWidth * s.roadWidth / 2) : []));
    bridges = kids.length;
    if (kids.length) {
      const rest = difference(rfp, union(kids.flatMap(k => k.geometry.footprint), []));
      if (rest.length) kids.push({ id: childId(river.id, 'water:0'), name: 'water:0', kind: 'water', stage: 'arterials', geometry: makeSlab(rest), attrs: {}, children: [] });
      children.set(river.id, kids);
    }
  }
  return { children, bridges, slivers: sliverCount };
}
