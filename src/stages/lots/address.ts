// Lot addresses (naming/addresses.ts does the numbering): every arterial and street route as one
// line, where other roads meet it, and whether it's a country road (mostly in Rural districts, so
// numbered by distance). Built lazily per route: most of a city's routes front some lot, but each is
// worked out once.

import { heldBy } from '../../doc/tree.js';
import type { Point2, RegionData, RegionNode } from '../../doc/types.js';
import type { Around } from '../types.js';
import { area, centroid } from '../../grammar/polygon.js';
import { addressOn, project, stitch, type RouteGeom } from '../../naming/addresses.js';

interface RouteData { name: string; segments: Point2[][]; half: number }
const CELL = 100;

/** What addresses take from the whole city (`made`: the pieces whose lots are being made again). */
export function around(tree: RegionNode, made: string[]): Around {
  let arterialHalf = 12.5, origin: Point2 = [0, 0];
  const addresses: string[] = [], ruralArea = new Map<string, number>(), allArea = new Map<string, number>();
  const typeOf = heldBy(tree, 'district', 'district.type');
  const visit = (n: RegionNode) => {
    if (made.includes(n.id)) return;
    if (n.kind === 'lot') { if (typeof n.attrs.address === 'string') addresses.push(n.attrs.address); return; }
    if (n.kind === 'arterial' && typeof n.attrs.width === 'number') arterialHalf = n.attrs.width / 2;
    if (n.kind === 'district' && n.attrs.anchor === 'main') origin = centroid(n.geometry.footprint);
    // Country roads: those lying mostly in Rural districts (by strip area).
    if (typeof n.attrs.route === 'string' && ['arterial', 'collector', 'local'].includes(n.kind)) {
      const a = area(n.geometry.footprint), id = n.attrs.route;
      allArea.set(id, (allArea.get(id) ?? 0) + a);
      if (typeOf(n.id) === 'rural') ruralArea.set(id, (ruralArea.get(id) ?? 0) + a);
    }
    n.children.forEach(visit);
  };
  visit(tree);
  return { arterialHalf, origin, rural: [...allArea].filter(([id, a]) => (ruralArea.get(id) ?? 0) > 0.5 * a).map(([id]) => id), addresses };
}

export function addressing(data: RegionData | undefined, city: Around): (route: string, p: Point2) => string | null {
  const routes = new Map<string, RouteData>();
  const add = (id: string, name: string | undefined, pts: Point2[], half: number) => {
    if (!name) return;
    const r = routes.get(id) ?? { name, segments: [], half };
    r.segments.push(pts);
    routes.set(id, r);
  };
  for (const r of data?.roads ?? []) add(r.route ?? r.id, r.name, r.points, city.arterialHalf);
  for (const st of data?.streets ?? []) add(st.route ?? st.id, st.name, st.points, st.width / 2);

  // Every piece's ends, by grid cell: where roads meet.
  const ends = new Map<string, { p: Point2; route: string }[]>();
  for (const [id, r] of routes) for (const s of r.segments) for (const p of [s[0], s[s.length - 1]]) {
    const k = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
    ends.set(k, [...(ends.get(k) ?? []), { p, route: id }]);
  }

  const rural = new Set(city.rural), { origin } = city;
  const geoms = new Map<string, RouteGeom>();
  const geom = (id: string): RouteGeom | null => {
    const known = geoms.get(id);
    if (known) return known;
    const r = routes.get(id);
    if (!r) return null;
    const points = stitch(r.segments);
    const crossings: number[] = [];
    // Its own pieces' ends (each a junction or a road crossed), and other roads' ends beside it.
    for (const s of r.segments) for (const p of [s[0], s[s.length - 1]]) crossings.push(project(points, p).along);
    const seen = new Set<string>();
    for (const s of r.segments) for (const p of s) {
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        const k = `${Math.floor(p[0] / CELL) + dx},${Math.floor(p[1] / CELL) + dz}`;
        if (seen.has(k)) continue;
        seen.add(k);
        for (const e of ends.get(k) ?? []) {
          if (e.route === id) continue;
          const pr = project(points, e.p);
          if (distanceTo(points, e.p) <= r.half + 25) crossings.push(pr.along);
        }
      }
    }
    const g: RouteGeom = { id, points, crossings, rural: rural.has(id) };
    geoms.set(id, g);
    return g;
  };

  // Two close lots on one side can round to the same number: the later moves to the nearest free
  // number on its side (±2, ±4, …), so no address repeats. Those of lots not being made stay theirs.
  const used = new Set(city.addresses);
  return (route, p) => {
    const g = geom(route);
    if (!g) return null;
    const name = routes.get(route)!.name, n = addressOn(g, p, origin);
    for (let k = 0; ; k++) {
      for (const m of k ? [n + 2 * k, n - 2 * k] : [n]) {
        const a = `${m} ${name}`;
        if (m > 0 && !used.has(a)) { used.add(a); return a; }
      }
    }
  };
}

function distanceTo(points: Point2[], p: Point2): number {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
    const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0;
    best = Math.min(best, Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]));
  }
  return best;
}
