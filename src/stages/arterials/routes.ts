// Arterial routes: the stage lays roads in pieces (through roads, tees, joins, bridges), so for naming
// they're chained into routes. Pieces join where their ends meet and one runs straight on into the
// other (a turn under `maxTurn` degrees); at a junction of several ends the straightest pairs join
// first, and a branch is its own route. A route keeps one name end to end (the owner).

import type { Point2 } from '../../doc/types.js';

export interface Route { ids: string[]; points: Point2[] }

const TOL = 3; // m: ends this close meet

export function chainRoutes(roads: { id: string; points: Point2[] }[], maxTurn = 30): Route[] {
  // Each end: where it is and the direction leaving the road there.
  type End = { road: number; last: boolean; p: Point2; out: Point2 };
  const ends: End[] = [];
  roads.forEach((r, i) => {
    const pts = r.points;
    if (pts.length < 2) return;
    const dir = (a: Point2, b: Point2): Point2 => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; };
    ends.push({ road: i, last: false, p: pts[0], out: dir(pts[1], pts[0]) });
    ends.push({ road: i, last: true, p: pts[pts.length - 1], out: dir(pts[pts.length - 2], pts[pts.length - 1]) });
  });
  // Candidate joins: ends of different roads that meet, with the turn from one into the other.
  const cos = Math.cos((maxTurn * Math.PI) / 180);
  const pairs: { a: number; b: number; straight: number }[] = [];
  for (let a = 0; a < ends.length; a++) for (let b = a + 1; b < ends.length; b++) {
    const ea = ends[a], eb = ends[b];
    if (ea.road === eb.road || Math.hypot(ea.p[0] - eb.p[0], ea.p[1] - eb.p[1]) > TOL) continue;
    // Arriving along `ea.out`, carrying on along −eb.out.
    const straight = -(ea.out[0] * eb.out[0] + ea.out[1] * eb.out[1]);
    if (straight >= cos) pairs.push({ a, b, straight });
  }
  pairs.sort((x, y) => y.straight - x.straight);
  const partner = new Map<number, number>();
  for (const { a, b } of pairs) {
    if (partner.has(a) || partner.has(b)) continue;
    partner.set(a, b); partner.set(b, a);
  }
  const endOf = (road: number, last: boolean) => ends.findIndex(e => e.road === road && e.last === last);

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
      points.push(...(points.length ? pts.slice(1) : pts));
      const exit = endOf(r, !fromLast), next = partner.get(exit);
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
