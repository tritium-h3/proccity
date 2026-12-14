// Lot addresses (naming/addresses.ts does the numbering): every arterial and street route as one
// line, where other roads meet it, and whether it's a country road (mostly in Rural districts, so
// numbered by distance). Built lazily per route: most of a city's routes front some lot, but each is
// worked out once.

import { walk } from '../../doc/tree.js';
import type { Point2, RegionNode } from '../../doc/types.js';
import { area, centroid } from '../../grammar/polygon.js';
import { addressOn, project, stitch, type RouteGeom } from '../../naming/addresses.js';

interface RouteData { name: string; segments: Point2[][]; half: number }
const CELL = 100;

export function addressing(tree: RegionNode, arterialHalf: number): (route: string, p: Point2) => string | null {
  const routes = new Map<string, RouteData>();
  const add = (id: string, name: string | undefined, pts: Point2[], half: number) => {
    if (!name) return;
    const r = routes.get(id) ?? { name, segments: [], half };
    r.segments.push(pts);
    routes.set(id, r);
  };
  for (const r of tree.data?.roads ?? []) add(r.route ?? r.id, r.name, r.points, arterialHalf);
  for (const st of tree.data?.streets ?? []) add(st.route ?? st.id, st.name, st.points, st.width / 2);

  // Every piece's ends, by grid cell: where roads meet.
  const ends = new Map<string, { p: Point2; route: string }[]>();
  for (const [id, r] of routes) for (const s of r.segments) for (const p of [s[0], s[s.length - 1]]) {
    const k = `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`;
    ends.set(k, [...(ends.get(k) ?? []), { p, route: id }]);
  }

  // Country roads: those lying mostly in Rural districts (by strip area).
  const ruralArea = new Map<string, number>(), allArea = new Map<string, number>();
  const districtType = new Map<string, unknown>();
  walk(tree, n => {
    // Parents come before children, so an arterial strip's district is already recorded.
    if (n.kind === 'district') districtType.set(n.id, n.attrs['district.type']);
    if (typeof n.attrs.route !== 'string' || !['arterial', 'collector', 'local'].includes(n.kind)) return;
    const a = area(n.geometry.footprint), id = n.attrs.route;
    allArea.set(id, (allArea.get(id) ?? 0) + a);
    // Arterial strips are children of their district; street strips carry its type.
    const t = n.kind === 'arterial' ? districtType.get(n.id.slice(0, n.id.lastIndexOf('/'))) : n.attrs['district.type'];
    if (t === 'rural') ruralArea.set(id, (ruralArea.get(id) ?? 0) + a);
  });

  let origin: Point2 = [0, 0];
  walk(tree, n => { if (n.kind === 'district' && n.attrs.anchor === 'main') origin = centroid(n.geometry.footprint); });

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
    const g: RouteGeom = { id, points, crossings, rural: (ruralArea.get(id) ?? 0) > 0.5 * (allArea.get(id) ?? Infinity) };
    geoms.set(id, g);
    return g;
  };

  // Two close lots on one side can round to the same number: the later moves to the nearest free
  // number on its side (±2, ±4, …), so no address repeats.
  const used = new Set<string>();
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
