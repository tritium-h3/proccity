// One district's gateways, and how a road is routed from one.

import type { Point2 } from '../../doc/types.js';
import { footOn, lengthOf, toSegment } from '../../grammar/line.js';
import { containsPoint, simplifyLine } from '../../grammar/polygon.js';
import { cellOf } from './grid.js';
import { route } from './route.js';
import { circles, samples, selfCrossing, sharp } from './checks.js';
import type { Land } from './land.js';
import type { Cand } from './candidates.js';
import type { Gates } from './gates.js';

export const STUB = 2.5; // cells a road runs square from a gateway before routing freely

export type District = ReturnType<typeof districtAt>;

export function districtAt({ dists, s, g, params, cellM, maxTurn, developed, masks, onSiteEdge, usable, wetAt, wetSide }: Land, { gates, links }: Gates, cands: Cand[], k: number) {
  const gs = gates[k];
  const inwardOf = (k: number, at: Point2, normal?: Point2): Point2 => {
    // Into district k, square to its border at `at`: the shared border's normal where placement
    // gave one, else the normal of the nearest boundary segment. Its side is tested a few meters
    // out: a longer probe near a corner landed in the district from the wrong side, and both
    // districts' stubs pointed the same way.
    const probe = 5;
    if (normal) return containsPoint(dists[k].geometry.footprint, [at[0] + normal[0] * probe, at[1] + normal[1] * probe]) ? normal : [-normal[0], -normal[1]];
    let best: Point2 = [0, 1], bd = Infinity;
    for (const r of dists[k].geometry.footprint.flat()) for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz);
      if (L < 1e-9) continue;
      const d = toSegment(at, a, b);
      if (d < bd) { bd = d; best = [-dz / L, dx / L]; }
    }
    return containsPoint(dists[k].geometry.footprint, [at[0] + best[0] * probe, at[1] + best[1] * probe]) ? best : [-best[0], -best[1]];
  };
  const fp = dists[k].geometry.footprint;
  const outer = fp[0][0];
  const perimeter = lengthOf([...outer, outer[0]]);
  const gateInfo = gs.map(x => ({ at: x.at, perim: footOn([...outer, outer[0]], x.at).t, inward: inwardOf(k, x.at, x.normal) }));
  const allow = (c: number) => masks[k].out.has(c);
  const isExit = (i: number) => gs[i].exit;
  // Route from gateway i: square out of the border for a stub when the goal is well ahead,
  // else free (a stub aimed away from a nearby goal made the road loop back on itself).
  // Inside the district first; if that fails, anywhere.
  // A goal of "any road" gets no guide point: aiming at the center sent tees the long way round.
  const routeBetween = (i: number, goal: { cell: number } | { touches: (c: number) => boolean }, aim?: Point2, guide = true, goalHeading?: number, finish?: Point2) => {
    const x = gateInfo[i];
    const ahead = aim ? (aim[0] - x.at[0]) * x.inward[0] + (aim[1] - x.at[1]) * x.inward[1] : Infinity;
    const square = ahead > (STUB + 3) * g.cell || isExit(i);
    // The square stub is laid exactly along the gateway's normal (the router's 16 headings
    // were up to 13° off), and the route carries on from its end, heading the same way.
    const stubEnd: Point2 = [x.at[0] + x.inward[0] * STUB * g.cell, x.at[1] + x.inward[1] * STUB * g.cell];
    const tries: [Point2, Parameters<typeof route>[2]][] = [
      ...(square && usable(cellOf(g, stubEnd[0], stubEnd[1])) ? [
        [stubEnd, { params, maxTurn, allow, startHeading: Math.atan2(x.inward[1], x.inward[0]), goal, goalHeading, toward: guide ? aim : undefined }],
        [stubEnd, { params, maxTurn, allow, startHeading: Math.atan2(x.inward[1], x.inward[0]), goal, toward: guide ? aim : undefined }],
        // (an exit is square before anything else, so it turns sharper after)
        ...(isExit(i) ? [[stubEnd, { params, maxTurn: 2, startHeading: Math.atan2(x.inward[1], x.inward[0]), goal, toward: guide ? aim : undefined }]] : []),
      ] as [Point2, Parameters<typeof route>[2]][] : []),
      [x.at, { params, maxTurn, allow, goal, goalHeading, toward: guide ? aim : undefined }],
      [x.at, { params, maxTurn, goal, goalHeading, toward: guide ? aim : undefined }],
      // Last: the router's looser turn limit (two sectors a step), anywhere.
      [x.at, { params, maxTurn: 2, goal, toward: guide ? aim : undefined }],
    ];
    for (const [from, t] of tries) {
      const path = route(g, from, t);
      if (!path || path.length < 2) continue;
      // After a stub, skip route points not past its end (the route starts at its cell's
      // center, which can be behind it: a back-and-forth kink).
      const past = (q: Point2) => (q[0] - stubEnd[0]) * x.inward[0] + (q[1] - stubEnd[1]) * x.inward[1] > 1;
      const rest = path.slice(1);
      // An exit always leaves square-on: even a route that didn't start from the stub gets it.
      const stubbed = from !== x.at || (isExit(i) && usable(cellOf(g, stubEnd[0], stubEnd[1])));
      while (stubbed && rest.length > 1 && !past(rest[0])) rest.shift();
      const full: Point2[] = stubbed ? [x.at, stubEnd, ...rest] : [x.at, ...rest];
      // (the stub laid before a route that didn't start from it may have a pond in between)
      if (stubbed && from === x.at && samples(full, g.cell / 4).some(wetAt)) continue;
      // Sharpness is judged on the road as laid too: a route curling round over a few grid
      // steps passed (each step under 120°), and simplifying it left one 134° hairpin.
      const ends = finish ? [...full, finish] : full;
      if (!circles(full) && !selfCrossing(full) && !sharp(ends) && !sharp(simplifyLine(ends, 0.6 * cellM))) return full;
    }
    return null;
  };
  // The border from gateway i forward (the ring's direction) to gateway j. Pairing joins
  // perimeter neighbors (i then j), so this stretch holds no other gateway. The shorter way
  // round could run past one, putting that gateway on the road.
  const ringC = [...outer, outer[0]];
  const vs: { at: number; p: Point2 }[] = [];
  {
    let run = 0;
    for (let v = 0; v + 1 < ringC.length; v++) { vs.push({ at: run, p: ringC[v] }); run += Math.hypot(ringC[v + 1][0] - ringC[v][0], ringC[v + 1][1] - ringC[v][1]); }
  }
  const borderBetween = (i: number, j: number): Point2[] => {
    const a = gateInfo[i].perim, b = gateInfo[j].perim;
    const mid = a <= b ? vs.filter(v => v.at > a && v.at < b) : [...vs.filter(v => v.at > a), ...vs.filter(v => v.at < b)];
    return [gateInfo[i].at, ...mid.map(v => v.p), gateInfo[j].at];
  };
  const eligible = (i: number, j: number) => {
    if (!developed[k] || isExit(i) || isExit(j)) return false;
    const line = borderBetween(i, j);
    if (lengthOf(line) > perimeter / 2) return false;
    // Every corner (after the jags go) must take a curve of the Curve radius: a border road
    // takes the district's corners as they come, and a corner its neighboring stretches are
    // too short for showed up as a tight curve. And never along water or the site edge.
    const simple = simplifyLine(line, s.roadWidth / 2);
    for (let v = 1; v + 1 < simple.length; v++) {
      const [p0, p1, p2] = [simple[v - 1], simple[v], simple[v + 1]];
      const l1 = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), l2 = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
      let d = Math.abs(Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) - Math.atan2(p1[1] - p0[1], p1[0] - p0[0]));
      if (d > Math.PI) d = 2 * Math.PI - d;
      if (d > Math.PI - (s.junctionAngle * Math.PI) / 180 + 1e-6 || s.curveRadius * Math.tan(d / 2) > Math.min(l1, l2) / 2) return false;
    }
    for (let v = 0; v + 1 < line.length; v++) if (wetSide(line[v], line[v + 1]) || (onSiteEdge(line[v]) && onSiteEdge(line[v + 1]))) return false;
    return true;
  };
  const req = (i: number) => links.tree.has(gs[i].cand);
  // Gateways that already have a road in this district. Two can coincide (two links meeting
  // at one border point); a second road out of the same point ran beside the first for
  // kilometers, so a gateway already used gets no second.
  const used: Point2[] = [];
  const isUsed = (i: number) => used.some(p => Math.hypot(p[0] - gateInfo[i].at[0], p[1] - gateInfo[i].at[1]) < 2 * s.roadWidth);
  const markUsed = (...is: number[]) => { for (const i of is) used.push(gateInfo[i].at); };
  const isBridge = (i: number) => cands[gs[i].cand]?.kind === 'river';
  return { k, gateInfo, perimeter, isExit, req, routeBetween, borderBetween, eligible, isUsed, markUsed, isBridge };
}
