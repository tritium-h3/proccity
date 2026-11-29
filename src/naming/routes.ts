// Routes for naming: stages lay roads in pieces (an arterial's through roads, tees, joins, bridges; a
// street's segments between junctions), and a name belongs to a route. Pieces join where their ends
// meet and one runs straight on into the other (a turn under `maxTurn` degrees); at a junction of
// several ends the straightest pairs join first, and a branch is its own route. A route keeps one
// name end to end (the owner).
//
// Options, each for a way names stopped short (the owner, 2026-11-29: "roads tend to stop"):
// - `maxGap`: ends this far apart, in line across the gap, also join. A street lined up across a
//   crossroad (the blocks stage's crossroad favouritism) ends on one side of the crossed road and
//   the next starts on the other, and they were named apart.
// - `corners`: two ends meeting with no other road there are one road turning, at any angle (each
//   district pairs its own gateways, so an arterial often bends 60–90° just past one).
// - `group`: pieces already known to be one street (a cut carried on across roads) join first.
// Direction is judged over the last `AIM` metres, not the last segment: arterial stubs and arcs end
// in short kinks that refused straight joins.

import type { Point2 } from '../doc/types.js';

export interface Route { ids: string[]; points: Point2[] }
export interface ChainOptions {
  maxTurn?: number;
  maxGap?: number;
  corners?: boolean;
  group?: (id: string) => string | undefined;
  /** m: how far sideways ends across a gap may be (a street jogging across a road keeps its name) */
  lateral?: number;
}

const TOL = 3; // m: ends this close meet
const AIM = 40; // m back along a piece for its direction at an end

export function chainRoutes(roads: { id: string; points: Point2[] }[], opts: ChainOptions = {}): Route[] {
  const { maxTurn = 30, maxGap = TOL, corners = false, group, lateral = 6 } = opts;
  // Each end: where it is and the direction leaving the road there.
  type End = { road: number; last: boolean; p: Point2; out: Point2 };
  const ends: End[] = [];
  const outAt = (pts: Point2[], from: number, step: number): Point2 => {
    const p = pts[from];
    let i = from + step;
    while (i + step >= 0 && i + step < pts.length && Math.hypot(pts[i][0] - p[0], pts[i][1] - p[1]) < AIM) i += step;
    const q = pts[i], L = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
    return [(p[0] - q[0]) / L, (p[1] - q[1]) / L];
  };
  roads.forEach((r, i) => {
    const pts = r.points;
    if (pts.length < 2) return;
    ends.push({ road: i, last: false, p: pts[0], out: outAt(pts, 0, 1) });
    ends.push({ road: i, last: true, p: pts[pts.length - 1], out: outAt(pts, pts.length - 1, -1) });
  });

  // Ends by grid cell, so pairs are found near each other only (a city has thousands of streets).
  const cell = Math.max(maxGap, TOL) * 2, key = (x: number, z: number) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
  const grid = new Map<string, number[]>();
  ends.forEach((e, i) => { const k = key(e.p[0], e.p[1]); grid.set(k, [...(grid.get(k) ?? []), i]); });
  const near = (e: End) => {
    const cx = Math.floor(e.p[0] / cell), cz = Math.floor(e.p[1] / cell), out: number[] = [];
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) out.push(...(grid.get(`${cx + dx},${cz + dz}`) ?? []));
    return out;
  };
  // A corner is lone when no other piece passes through it (ends or middle).
  const passesThrough = (p: Point2, skip: Set<number>) => roads.some((r, i) => !skip.has(i) && distanceTo(r.points, p) <= TOL);

  const cos = Math.cos((maxTurn * Math.PI) / 180);
  const pairs: { a: number; b: number; score: number }[] = [];
  for (let a = 0; a < ends.length; a++) for (const b of near(ends[a])) {
    if (b <= a) continue;
    const ea = ends[a], eb = ends[b];
    if (ea.road === eb.road) continue;
    const dx = eb.p[0] - ea.p[0], dz = eb.p[1] - ea.p[1], d = Math.hypot(dx, dz);
    if (d > Math.max(maxGap, TOL)) continue;
    const ga = group?.(roads[ea.road].id), same = ga !== undefined && ga === group?.(roads[eb.road].id);
    // Arriving along `ea.out`, carrying on along −eb.out.
    let straight = -(ea.out[0] * eb.out[0] + ea.out[1] * eb.out[1]);
    if (d > TOL) {
      // Across a gap both ends must face each other (within 60°), and lie nearly in line: a jog
      // sideways up to `lateral`, measured off either end.
      const v: Point2 = [dx / d, dz / d];
      if (ea.out[0] * v[0] + ea.out[1] * v[1] < 0.5 || -(eb.out[0] * v[0] + eb.out[1] * v[1]) < 0.5) continue;
      if (Math.max(Math.abs(ea.out[0] * dz - ea.out[1] * dx), Math.abs(eb.out[0] * dz - eb.out[1] * dx)) > lateral) continue;
    }
    if (same) { pairs.push({ a, b, score: 2 + straight }); continue; }
    if (straight >= cos) { pairs.push({ a, b, score: straight }); continue; }
    if (corners && d <= TOL) {
      const meeting = near(ea).filter(i => Math.hypot(ends[i].p[0] - ea.p[0], ends[i].p[1] - ea.p[1]) <= TOL);
      if (meeting.length === 2 && !passesThrough(ea.p, new Set([ea.road, eb.road]))) pairs.push({ a, b, score: straight - 2 });
    }
  }
  pairs.sort((x, y) => y.score - x.score);
  const partner = new Map<number, number>();
  for (const { a, b } of pairs) {
    if (partner.has(a) || partner.has(b)) continue;
    partner.set(a, b); partner.set(b, a);
  }
  const endIndex = new Map(ends.map((e, i) => [`${e.road}:${e.last}`, i]));

  const used = new Set<number>();
  const routes: Route[] = [];
  const walkFrom = (road: number, enterLast: boolean) => {
    // Enter `road` at its `enterLast` end and walk to the other, then on through partners.
    const ids: string[] = [], points: Point2[] = [];
    let r = road, fromLast = enterLast;
    while (!used.has(r)) {
      used.add(r);
      ids.push(roads[r].id);
      const pts = fromLast ? [...roads[r].points].reverse() : roads[r].points;
      const tail = points[points.length - 1];
      points.push(...(tail && Math.hypot(tail[0] - pts[0][0], tail[1] - pts[0][1]) <= TOL ? pts.slice(1) : pts));
      const next = partner.get(endIndex.get(`${r}:${!fromLast}`)!);
      if (next === undefined) break;
      r = ends[next].road;
      fromLast = ends[next].last;
    }
    routes.push({ ids, points });
  };
  // Start from ends with no partner (route ends), then whatever's left (loops).
  ends.forEach((e, i) => { if (!partner.has(i) && !used.has(e.road)) walkFrom(e.road, e.last); });
  roads.forEach((r, i) => { if (!used.has(i) && r.points.length >= 2) walkFrom(i, false); });
  roads.forEach((r, i) => { if (!used.has(i)) { used.add(i); routes.push({ ids: [r.id], points: r.points }); } });
  return routes;
}

export function distanceTo(points: Point2[], p: Point2): number {
  let best = Infinity;
  for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i], b = points[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
    const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0;
    best = Math.min(best, Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]));
  }
  return best;
}
