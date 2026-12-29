// Street furniture (docs/superpowers/specs/2026-12-27-streetscape-design.md): what stands along the streets,
// after them. It settles what must match on each district and each street, and what users' values make
// different on a block side; where each tree or light stands is worked out when it's drawn (`place.ts`), so
// nothing here depends on lots or driveways.

import { walk } from '../../doc/tree.js';
import type { FurnitureAnswers, GaveWay, RegionData, RegionNode } from '../../doc/types.js';
import { area } from '../../grammar/polygon.js';
import { choose, isSeveral, pieceStream } from '../../levels/decide.js';
import type { Declaration, Decision, Decisions, Given } from '../../levels/types.js';
import { kernelOf } from '../kernel.js';
import { piecesOn, roadsOf, streetGiven, stripsOf } from '../streets/declared.js';
import { mostly } from '../streets/stretches.js';
import { blocksOf } from '../streets/links.js';
import type { Stage } from '../types.js';
import { CURBSIDE_DECISIONS, alongCandidates, BY_STREET, curbsideCandidates, DISTRICTS, HYDRANTS, onMains, onSide, POWER_SIDE, takes } from './rules.js';
import { above as aboveSides, districtIdOf, subdistrictIdOf, blockOf, sideKey, sidesOf } from './sides.js';

const LINES = 'curbside.power-lines';
const byUsers = (ds: Given[string] | undefined): Declaration[] => (Array.isArray(ds) ? ds.filter(d => d.by === 'user') : []);

export const furniture: Stage = {
  id: 'furniture',
  title: 'Street furniture',
  settings: [],
  decisions: CURBSIDE_DECISIONS,

  run(input) {
    const { tree } = input, kernel = kernelOf(input), seed = input.seed ?? 0;
    const districts: Record<string, Decisions> = {}, subdistricts: Record<string, Decisions> = {}, routes: Record<string, Decisions> = {}, data = new Map<string, RegionData>();
    const keep = (id: string): FurnitureAnswers => { let d = data.get(id); if (!d) data.set(id, d = { furniture: {} }); return d.furniture!; };
    const types = new Map<string, string>();
    walk(tree, n => {
      if (n.kind !== 'district') return;
      const type = String(n.attrs['district.type']), given = kernel.declaredOn(n);
      types.set(n.id, type);
      districts[n.id] = Object.fromEntries(DISTRICTS.flatMap(name => {
        const users = byUsers(given[name]);
        // which of its streets have trees or benches is theirs, unless a user says or it has none
        if (BY_STREET.includes(name) && takes(name, type) && !users.length) return [];
        // most of it on water mains or not, and which parts aren't as the rest
        if (name === HYDRANTS && type === 'suburban' && !users.length) {
          const parts: { id: string; mains: boolean; size: number }[] = [];
          walk(n, s => { const step = Number(s.attrs['subdistrict.step']); if (s.kind === 'subdistrict' && step > 0) parts.push({ id: s.id, mains: onMains(step), size: area(s.geometry.footprint) }); });
          const most = parts.reduce((t, p) => t + (p.mains ? p.size : -p.size), 0) >= 0;
          for (const p of parts) if (p.mains !== most) subdistricts[p.id] = { [name]: p.mains };
          return [[name, most]];
        }
        const c = choose('district', name, curbsideCandidates(type, name), { declared: users, rng: pieceStream(seed, n.id, name), yielding: true });
        if (c.user) kernel.count({ id: n.id, kind: 'district' }, name, c.user, true);
        return [[name, c.value]];
      }));
    });

    const steps = new Map<string, number>();
    walk(tree, n => { if (n.kind === 'subdistrict') steps.set(n.id, Number(n.attrs['subdistrict.step'])); });
    // What a stretch of street would have if nobody had declared it.
    const usually = (name: string, route: string, on: string): Decision => {
      const district = districtIdOf(on), type = types.get(district) ?? 'undeveloped', step = steps.get(subdistrictIdOf(on));
      if (BY_STREET.includes(name) && takes(name, type)) return routes[route]?.[name] ?? false;
      if (name === HYDRANTS && type === 'suburban' && step) return onMains(step);
      return choose('district', name, curbsideCandidates(type, name), { rng: pieceStream(seed, district, name) }).value;
    };

    const { byRoad, byRoute } = stripsOf(tree), lined = new Set<string>();
    // What users declared on each road's strips, on their street, or on a block side of them.
    const declared = new Map<RegionNode, Given>(), on = (n: RegionNode) => { let g = declared.get(n); if (!g) declared.set(n, g = kernel.declaredOn(n)); return g; };
    const touched = (n: RegionNode) => Object.entries(on(n)).some(([name, ds]) => name.startsWith('curbside.') && byUsers(ds).length > 0);
    for (const [route, strips] of byRoute) {
      const named = strips.some(touched), power = strips.some(n => districts[districtIdOf(n.id)]?.[LINES] === true);
      if (power) lined.add(route);
      const category = strips.some(n => n.kind === 'arterial') ? 'A' : strips.some(n => n.kind === 'collector') ? 'C' : 'L';
      const through = new Map<string, number>();
      for (const n of strips) { const t = types.get(districtIdOf(n.id)); if (t) through.set(t, (through.get(t) ?? 0) + area(n.geometry.footprint)); }
      for (const name of BY_STREET) {
        const among = new Map([...through].filter(([t]) => takes(name, t)));
        if (among.size && choose('street', name, alongCandidates(name, category, mostly(among)), { rng: pieceStream(seed, route, name) }).value === true) routes[route] = { ...routes[route], [name]: true };
      }
      if (!named) continue;
      const { net, links } = blocksOf(tree);
      for (const id of new Set(strips.flatMap(roadsOf))) {
        const road = net.roads.get(id);
        if (!road) continue;
        const here = piecesOn(byRoad, id), its = Object.entries(on(road.home));
        if (!here.some(touched)) continue;
        for (const b of sidesOf(road, links.get(id)!)) {
          const key = sideKey(road, b.path), district = districtIdOf(b.on.id), base = aboveSides({ districts, subdistricts, routes }, route, b.on.id), type = types.get(district) ?? 'undeveloped';
          const above = streetGiven([b.on], here, strips, on, 99, ['curbside']), mine: Decisions = {}, gone: GaveWay[] = [];
          for (const name of DISTRICTS) {
            const inside = its.flatMap(([k, ds]) => (k === name ? byUsers(ds).filter(d => d.piece === blockOf(b.path) || d.piece === b.path) : [])).sort((p, q) => p.piece!.length - q.piece!.length), users = [...byUsers(above[name]), ...inside];
            if (!users.length) continue;
            // what's declared no lower than the district is in its answer already
            // (its own hold here as a street's do on the street)
            const low = users.filter(d => d.piece || (d.depth ?? 0) > district.split('/').length).map(d => (d.piece ? { ...d, piece: undefined } : d)), options = onSide(type, name, b.strip);
            // several to choose from, over an answer above: that no longer says which
            const free = low.length > 0 && low.length < users.length && isSeveral(low.at(-1)!.value);
            const c = choose('curbside', name, options, { declared: low, stored: free ? usually(name, route, b.on.id) : base[name], rng: pieceStream(seed, key, name), yielding: true });
            const last = users.at(-1)!, v = last.value, held = !c.gaveWay && (isSeveral(v) || c.value === v);
            kernel.count({ id: key, kind: 'block side' }, name, last, held, held ? undefined : 'there’s no room beside the roadway');
            if (!held && last.id) gone.push({ name, id: last.id, value: v });
            if (c.value !== base[name]) mine[name] = c.value;
            // set on one block side, they run along it whichever side the street's are on
            if (name === LINES && c.value === true && inside.some(d => d.value === true && d.piece === b.path) && b.side !== 'median') mine[POWER_SIDE] = b.side;
          }
          if ((mine[LINES] ?? base[LINES]) === true) lined.add(route);
          if (Object.keys(mine).length || gone.length) (keep(road.home.id).inside ??= {})[b.path] = { ...(Object.keys(mine).length ? { decisions: mine } : {}), ...(gone.length ? { gaveWay: gone } : {}) };
        }
      }
    }
    for (const route of lined) {
      const strips = byRoute.get(route)!, given = strips.some(touched) ? byUsers(streetGiven(strips, [], strips, on, 99, ['curbside'])[POWER_SIDE]) : [];
      const c = choose('street', POWER_SIDE, curbsideCandidates('', POWER_SIDE), { declared: given, rng: pieceStream(seed, route, POWER_SIDE), yielding: true });
      if (c.user) kernel.count({ id: strips[0].id, kind: strips[0].kind }, POWER_SIDE, c.user, true);
      routes[route] = { ...routes[route], [POWER_SIDE]: c.value as Decision };
    }
    for (const [id, decisions] of Object.entries({ ...districts, ...subdistricts })) keep(id).decisions = decisions;
    for (const [route, decisions] of Object.entries(routes)) for (const n of byRoute.get(route)!) keep(n.id).decisions = decisions;
    return { children: new Map(), data };
  },
};
