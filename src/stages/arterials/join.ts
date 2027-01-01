// Joining up what the districts laid in separate pieces.

import type { Point2 } from '../../doc/types.js';
import { route } from './route.js';
import { roadsTouch } from './checks.js';
import type { Land } from './land.js';
import type { Network, Road } from './network.js';

/** Joins up each district's roads: two through roads that don't cross leave its gateways in separate pieces, and the tree only links districts, so the network would split there. */
export function joinUp({ s, g, params, maxTurn, n, masks }: Land, { roads, lay, joinTo, cellsOf }: Network, ownRoads: Road[][]): number {
  let joins = 0;
  for (let k = 0; k < n; k++) {
    for (let guard = 0; guard < 6; guard++) {
      const rs = ownRoads[k];
      if (rs.length < 2) break;
      const parent = rs.map((_, i) => i);
      const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
      // Touching is tested on the lines, not on shared cells: two roads crossing at a slant can
      // pass between each other's sampled cells, and a join then closed a needless triangle.
      for (let a = 0; a < rs.length; a++) for (let b = a + 1; b < rs.length; b++) {
        if (roadsTouch(rs[a], rs[b], s.roadWidth)) parent[find(a)] = find(b);
      }
      // A neighbor's road touching two pieces joins them too (they meet at a shared gateway, or
      // an earlier join ended on it).
      const touching = (r: Road) => rs.map((_, i) => i).filter(i => roadsTouch(r, rs[i], s.roadWidth));
      const foreign = roads.filter(r => !rs.includes(r)).map(r => ({ r, t: touching(r) })).filter(f => f.t.length);
      for (const f of foreign) for (const i of f.t.slice(1)) parent[find(i)] = find(f.t[0]);
      const groups = new Map<number, number[]>();
      rs.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
      if (groups.size <= 1) break;
      const sorted = [...groups.values()].sort((x, y) => y.length - x.length || x[0] - y[0]);
      // The goal is the main piece and the neighbors' roads touching it: a join that aimed only
      // at this district's own roads crossed a neighbor's road (meeting them at a shared gateway)
      // to reach one just beyond, closing a small ring.
      const inMain = new Set(sorted[0]);
      const mainRoads = [...sorted[0].map(i => rs[i]), ...foreign.filter(f => f.t.some(i => inMain.has(i))).map(f => f.r)];
      const main = new Set(mainRoads.flatMap(r => [...cellsOf(r)]));
      const mainPts = sorted[0].flatMap(i => rs[i].points);
      let start: Point2 | null = null, toward: Point2 | null = null, bd = Infinity;
      for (const i of sorted[1]) for (const p of rs[i].points) for (const q of mainPts) {
        const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (d < bd) { bd = d; start = p; toward = q; }
      }
      const allow = (c: number) => masks[k].out.has(c);
      const path = start && (route(g, start, { params, maxTurn, allow, goal: { touches: c => main.has(c) }, toward: toward! }) ?? route(g, start, { params, maxTurn, goal: { touches: c => main.has(c) }, toward: toward! }));
      if (!path || path.length < 2) break;
      lay(joinTo([start!, ...path.slice(1)], mainRoads), false, true, 'join');
      ownRoads[k].push(roads[roads.length - 1]);
      joins++;
    }
  }
  return joins;
}

/** One network: if a route failed somewhere, joins any stray piece to the main one. */
export function connect({ g, params, maxTurn }: Land, { roads, lay, joinTo, cellsOf }: Network): number {
  let connectors = 0;
  for (let guard = 0; guard < 10 && roads.length > 1; guard++) {
    const owner = new Map<number, number>();
    const parent = roads.map((_, i) => i);
    const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    roads.forEach((r, i) => { for (const c of cellsOf(r)) { const o = owner.get(c); if (o === undefined) owner.set(c, i); else parent[find(i)] = find(o); } });
    const groups = new Map<number, number[]>();
    roads.forEach((_, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
    if (groups.size <= 1) break;
    const sorted = [...groups.values()].sort((x, y) => y.length - x.length || x[0] - y[0]);
    const main = new Set(sorted[0].flatMap(i => [...cellsOf(roads[i])]));
    const mainPts = sorted[0].flatMap(i => roads[i].points);
    let start: Point2 | null = null, toward: Point2 | null = null, bd = Infinity;
    for (const i of sorted[1]) for (const p of roads[i].points) for (const q of mainPts) {
      const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
      if (d < bd) { bd = d; start = p; toward = q; }
    }
    const path = start && route(g, start, { params, maxTurn, goal: { touches: c => main.has(c) }, toward: toward! });
    if (!path || path.length < 2) break;
    lay(joinTo(path, sorted[0].map(i => roads[i])), false, true, 'connector');
    connectors++;
  }
  return connectors;
}
