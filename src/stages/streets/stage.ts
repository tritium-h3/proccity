// Streets: the last stage (docs/superpowers/specs/2026-12-27-streetscape-design.md). Each street is settled
// as a few stretches, each with one cross-section fitted into the road's width. It adds no regions: the
// stretches' decisions are kept on the site, and their parts worked out when they're drawn.

import type { JunctionAnswers, Point2, RegionNode, StreetSection } from '../../doc/types.js';
import { heldBy } from '../../doc/tree.js';
import { area } from '../../grammar/polygon.js';
import { RoadIndex } from '../blocks/roads.js';
import { kernelOf } from '../kernel.js';
import type { Stage } from '../types.js';
import type { Declaration, Given } from '../../levels/types.js';
import { routeOf, streetGiven, stripsOf } from './declared.js';
import { STREET_DECISIONS, type Beside, type Category } from './section.js';
import { JUNCTION_DECISIONS, meetingOf, settleJunction } from './junction.js';
import { networkOf } from './network.js';
import { settle } from './settle.js';
import { mostly, stretchesOf, type Unit } from './stretches.js';

const KIND: Record<string, Category> = { arterial: 'A', collector: 'C', local: 'L' };

export const streets: Stage = {
  id: 'streets',
  title: 'Streets',
  settings: [],
  decisions: [...STREET_DECISIONS, ...JUNCTION_DECISIONS],
  overlay: 'blocks',

  run(input) {
    const { tree } = input, kernel = kernelOf(input), t0 = performance.now(), seed = input.seed ?? 0;
    const { byRoad, byRoute } = stripsOf(tree);
    const lines = new Map<string, { points: Point2[]; route: string }>();
    for (const r of [...(tree.data?.roads ?? []), ...(tree.data?.streets ?? [])]) lines.set(r.id, { points: r.points, route: r.route ?? r.id });
    const typeOf = heldBy(tree, 'district', 'district.type');

    // What a big road's stretches may change at: where another big road's edge passes, or its line ends.
    const big = new RoadIndex(), bigEnds: { p: Point2; route: string }[] = [];
    const widthOf = (strips: RegionNode[]) => Number(strips[0].attrs.width);
    for (const [id, strips] of byRoad) {
      const l = lines.get(id), c = KIND[strips[0].kind];
      if (!l || c === 'L') continue;
      big.add({ points: l.points, category: c, half: widthOf(strips) / 2, id: l.route });
      for (const p of [l.points[0], l.points.at(-1)!]) bigEnds.push({ p, route: l.route });
    }
    const meets = (route: string) => (p: Point2) => {
      const at = big.at(p);
      return (!!at && at.id !== route) || bigEnds.some(e => e.route !== route && Math.hypot(e.p[0] - p[0], e.p[1] - p[1]) < 30);
    };

    const sections: StreetSection[] = [];
    const stats: Record<string, number> = { streets: 0, stretches: 0, changes: 0, gaveWay: 0 };
    // A street may carry on from a collector into a local road under one name: each category has its own width,
    // so its own cross-sections, though a value set on the street holds on both.
    for (const [route, all] of byRoute) for (const category of ['A', 'C', 'L'] as const) {
      const ids = [...new Set(all.filter(n => KIND[n.kind] === category).map(n => String(n.attrs.road ?? n.id)))].filter(id => lines.has(id));
      if (!ids.length) continue;
      const given = new Map(ids.map(id => [id, streetGiven(byRoad.get(id)!, all, kernel.declaredOn)]));
      const units = ids.map((id): Unit => {
        const strips = byRoad.get(id)!, points = lines.get(id)!.points, types = new Map<string, number>();
        const length = points.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - points[i][0], p[1] - points[i][1]), 0);
        for (const n of strips) { const t = String(typeOf(n.id) ?? 'undeveloped'); types.set(t, (types.get(t) ?? 0) + area(n.geometry.footprint) / Number(n.attrs.width)); }
        const declared = Object.entries(given.get(id)!).map(([name, ds]) => [name, Array.isArray(ds) ? ds.map(d => d.id ?? d.value) : ds]);
        return { id, points, length, types, declared: JSON.stringify(declared) };
      });
      const routeTypes = new Map<string, number>();
      for (const u of units) for (const [t, m] of u.types) routeTypes.set(t, (routeTypes.get(t) ?? 0) + m);
      const routeType = mostly(routeTypes);
      const stretches = stretchesOf(units, category, meets(route));
      stats.streets++; stats.stretches += stretches.length; stats.changes += stretches.length - 1;
      for (const s of stretches) {
        const first = byRoad.get(s.units[0].unit.id)!, g = given.get(s.units[0].unit.id)!;
        const beside: Beside = { category, width: widthOf(first), type: s.type, routeType, sidewalks: s.sidewalks };
        const { decisions, gaveWay } = settle(beside, g, seed, `${route}|${category}`, `${route}|${category}|${s.index}`);
        for (const [name, ds] of Object.entries(g)) if (Array.isArray(ds)) {
          const users = ds.filter(d => d.by === 'user'), lost = gaveWay.filter(x => x.name === name).map(x => x.declaration);
          for (const d of lost) kernel.count({ id: first[0].id, kind: 'street' }, name, d, false, 'the road isn’t wide enough');
          const holds = users.filter(d => !lost.includes(d)).at(-1);
          if (holds && name in decisions) kernel.count({ id: first[0].id, kind: 'street' }, name, holds, true);
        }
        const lost = gaveWay.flatMap(({ name, declaration: d }) => (d.id ? [{ name, id: d.id, value: d.value }] : []));
        stats.gaveWay += lost.length;
        sections.push({
          roads: s.units.map(u => ({ id: u.unit.id, ...(u.back ? { back: true as const } : {}) })),
          ...beside, decisions, ...(lost.length ? { gaveWay: lost } : {}),
        });
      }
    }

    // Junctions, from the streets as they now are. What's declared on a street holds at every junction along it.
    const junctions: JunctionAnswers[] = [], along = new Map<string, Given>();
    const holdsOn = (road: string) => {
      let g = along.get(road);
      if (!g) { const strips = byRoad.get(road)!; along.set(road, g = streetGiven(strips, ownRoute(strips[0]), kernel.declaredOn, 99, ['junction'])); }
      return g;
    };
    const ownRoute = (n: RegionNode) => declaring.get(routeOf(n)) ?? [];
    // (only the strips a user set something on are looked through: a long street has hundreds)
    const declaring = new Map([...byRoute].map(([k, ns]) => [k, ns.filter(n => Object.entries(kernel.declaredOn(n)).some(([name, ds]) => name.startsWith('junction.') && Array.isArray(ds) && ds.some(d => d.depth === n.id.split('/').length)))]));
    for (const j of networkOf(tree, sections).junctions) {
      const given: Record<string, Declaration[]> = {};
      for (const road of new Set(j.arms.map(a => a.road.id))) for (const [name, ds] of Object.entries(holdsOn(road))) if (Array.isArray(ds)) for (const d of ds) if (!(given[name] ??= []).some(x => x.id === d.id && x.value === d.value)) given[name].push(d);
      for (const ds of Object.values(given)) ds.sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0) || (a.at ?? '').localeCompare(b.at ?? ''));
      const { decisions, gaveWay } = settleJunction(j, given, seed), piece = { id: `${byRoad.get(j.arms[0].road.id)![0].id}`, kind: 'junction' };
      for (const [name, ds] of Object.entries(given)) {
        const lost = gaveWay.filter(x => x.name === name).map(x => x.declaration), holds = ds.filter(d => d.by === 'user' && !lost.includes(d)).at(-1);
        for (const d of lost) kernel.count(piece, name, d, false);
        if (holds && name in decisions) kernel.count(piece, name, holds, true);
      }
      junctions.push({ id: j.id, decisions });
      const m = `junctions:${meetingOf(j)}`;
      stats[m] = (stats[m] ?? 0) + 1;
    }
    stats.ms = Math.round(performance.now() - t0);
    return { children: new Map(), data: new Map([[tree.id, { sections, junctions, streetStats: stats }]]) };
  },
};
