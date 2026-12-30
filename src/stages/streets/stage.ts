// Streets (docs/superpowers/specs/2026-12-27-streetscape-design.md). Each street is settled as a few stretches, each
// with one cross-section fitted into the road's width. It adds no regions: each of the street's pieces keeps the
// decisions of its roads, and of the junctions that are its own, and their parts are worked out when they're drawn.

import type { Point2, RegionData, StreetSection } from '../../doc/types.js';
import { heldBy } from '../../doc/tree.js';
import { area } from '../../grammar/polygon.js';
import { RoadIndex } from '../blocks/roads.js';
import { pieceKey } from '../declared.js';
import { kernelOf } from '../kernel.js';
import type { Stage } from '../types.js';
import type { Given } from '../../levels/types.js';
import { CATEGORY, piecesOn, roadsAs, streetGiven, stripsOf, type Land } from './declared.js';
import { STREET_DECISIONS, type Beside } from './section.js';
import { JUNCTION_DECISIONS, meetingOf, settleJunction } from './junction.js';
import { networkOf } from './network.js';
import { junctionGiven, junctionPieces } from './pieces.js';
import { settleStreet } from './settle.js';
import { mostly, stretchesOf, type Unit } from './stretches.js';

export const streets: Stage = {
  id: 'streets',
  title: 'Streets',
  settings: [],
  decisions: [...STREET_DECISIONS, ...JUNCTION_DECISIONS],

  run(input) {
    const { tree } = input, kernel = kernelOf(input), seed = input.seed ?? 0;
    const { byRoad, byRoute } = stripsOf(tree);
    const lines = new Map<string, { points: Point2[]; route: string }>();
    for (const r of [...(tree.data?.roads ?? []), ...(tree.data?.streets ?? [])]) lines.set(r.id, { points: r.points, route: r.route ?? r.id });
    const typeOf = heldBy(tree, 'district', 'district.type');

    // What a big road's stretches may change at: where another big road's edge passes, or its line ends.
    const big = new RoadIndex(), bigEnds: { p: Point2; route: string }[] = [];
    const widthOf = (land: Land[]) => Number(land[0].on.attrs.width);
    for (const [id, land] of byRoad) {
      const l = lines.get(id), c = CATEGORY[land[0].on.kind];
      if (!l || c === 'L') continue;
      big.add({ points: l.points, category: c, half: widthOf(land) / 2, id: l.route });
      for (const p of [l.points[0], l.points.at(-1)!]) bigEnds.push({ p, route: l.route });
    }
    const meets = (route: string) => (p: Point2) => {
      const at = big.at(p);
      return (!!at && at.id !== route) || bigEnds.some(e => e.route !== route && Math.hypot(e.p[0] - p[0], e.p[1] - p[1]) < 30);
    };

    // what each piece keeps, and each road's cross-section
    const data = new Map<string, RegionData>(), sections = new Map<string, StreetSection>();
    const on = (id: string) => { let d = data.get(id); if (!d) data.set(id, d = {}); return d; };
    const stats: Record<string, number> = { streets: 0, stretches: 0, changes: 0, gaveWay: 0 };
    // A street may carry on from a collector into a local road under one name: each category has its own width,
    // so its own cross-sections, though a value set on the street holds on both.
    for (const [route, all] of byRoute) for (const category of ['A', 'C', 'L'] as const) {
      const ids = roadsAs(all, category).filter(id => lines.has(id));
      if (!ids.length) continue;
      const given = new Map(ids.map(id => [id, streetGiven(piecesOn(byRoad, id), piecesOn(byRoad, id), all, kernel.declaredOn)]));
      const units = ids.map((id): Unit => {
        const land = byRoad.get(id)!, points = lines.get(id)!.points, types = new Map<string, number>();
        const length = points.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
        for (const { on, footprint } of land) { const t = String(typeOf(on.id) ?? 'undeveloped'); types.set(t, (types.get(t) ?? 0) + area(footprint) / Number(on.attrs.width)); }
        const declared = Object.entries(given.get(id)!).map(([name, ds]) => [name, Array.isArray(ds) ? ds.map(d => d.id ?? d.value) : ds]);
        return { id, points, length, types, declared: JSON.stringify(declared) };
      });
      const routeTypes = new Map<string, number>();
      for (const u of units) for (const [t, m] of u.types) routeTypes.set(t, (routeTypes.get(t) ?? 0) + m);
      const routeType = mostly(routeTypes);
      const stretches = stretchesOf(units, category, meets(route));
      stats.streets++; stats.stretches += stretches.length; stats.changes += stretches.length - 1;
      const settled = settleStreet(stretches.map(s => ({
        beside: { category, width: widthOf(byRoad.get(s.units[0].unit.id)!), type: s.type, routeType, sidewalks: s.sidewalks }, given: given.get(s.units[0].unit.id)!, key: `${route}|${category}|${s.index}`,
      })), seed, `${route}|${category}`);
      for (const [k, s] of stretches.entries()) {
        const first = byRoad.get(s.units[0].unit.id)!, g = given.get(s.units[0].unit.id)!, { decisions, gaveWay } = settled[k];
        const beside: Beside = { category, width: widthOf(first), type: s.type, routeType, sidewalks: s.sidewalks };
        for (const [name, ds] of Object.entries(g)) if (Array.isArray(ds)) {
          const users = ds.filter(d => d.by === 'user'), lost = gaveWay.filter(x => x.name === name).map(x => x.declaration);
          for (const d of lost) kernel.count({ id: pieceKey(first[0].on.id, s.units[0].unit.id), kind: 'street' }, name, d, false, 'the road isn’t wide enough');
          const holds = users.filter(d => !lost.includes(d)).at(-1);
          if (holds && name in decisions) kernel.count({ id: pieceKey(first[0].on.id, s.units[0].unit.id), kind: 'street' }, name, holds, true);
        }
        const lost = gaveWay.flatMap(({ name, declaration: d }) => (d.id ? [{ name, id: d.id, value: d.value }] : []));
        stats.gaveWay += lost.length;
        const by = new Map<string, string[]>();
        for (const { unit: { id } } of s.units) { const home = byRoad.get(id)![0].on.id; by.set(home, [...(by.get(home) ?? []), id]); }
        for (const [home, roads] of by) {
          const section: StreetSection = { roads, ...beside, decisions, ...(lost.length ? { gaveWay: lost } : {}) };
          (on(home).sections ??= []).push(section);
          for (const id of roads) sections.set(id, section);
        }
      }
    }

    // Junctions, from the streets as they now are. What's declared on a street's piece holds at every junction along it,
    // but where one has its own.
    const along = new Map<string, Given>();
    const holdsOn = (road: string) => {
      let g = along.get(road);
      if (!g) { const on = piecesOn(byRoad, road); along.set(road, g = streetGiven(on, on, [], kernel.declaredOn, 99, ['junction'])); }
      return g;
    };
    for (const at of junctionPieces(networkOf(tree, sections)).values()) {
      const j = at.junction, given = junctionGiven(at, holdsOn, kernel.declaredOn);
      const { decisions, gaveWay } = settleJunction(j, given, seed), piece = { id: pieceKey(at.road.home.id, at.path), kind: 'junction' };
      for (const [name, ds] of Object.entries(given)) {
        const lost = gaveWay.filter(x => x.name === name).map(x => x.declaration), holds = ds.filter(d => d.by === 'user' && !lost.includes(d)).at(-1);
        for (const d of lost) kernel.count(piece, name, d, false);
        if (holds && name in decisions) kernel.count(piece, name, holds, true);
      }
      (on(at.road.home.id).junctions ??= {})[at.path] = decisions;
      const m = `junctions:${meetingOf(j)}`;
      stats[m] = (stats[m] ?? 0) + 1;
    }
    return { children: new Map(), data, counts: stats };
  },
};
