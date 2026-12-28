// Buildings: stage 8 (docs/superpowers/specs/2026-12-12-buildings-stage-design.md). Every building the
// layout made is derived with the grammar's `building` level, decide-only, and its description is
// stored on its region (`data.building`): its shape and doors as the layout made them, and the decisions
// it made. Its model is derived from them, and what's declared above it (`describe.ts`), when drawn. The stage adds no
// regions: stories, walls and bays stay in the derivation.
//
// Each lot's buildings are derived in turn, its first main building first: it decides what the lot's
// buildings share (style, wall and roof color; stored on the lot, `data.alike`) and the rest are given them. A row block may decide
// them for all its lots (`building.row`: its row, `layout/rows.ts`, stored on the block as `data.row`). A building that refuses every
// configuration keeps no description and is drawn as the layout's box. The ground under it gives the
// plinth; each building draws from its own stream.

import { walk } from '../../doc/tree.js';
import type { RegionData, RegionNode } from '../../doc/types.js';
import { buildingDecisions, LOT_DECISIONS } from '../../levels/building.js';
import { givingWay, pieceStream, withoutUsers } from '../../levels/decide.js';
import { derive, nodes, Refusal, type DerivationNode } from '../../levels/derive.js';
import { houseDecisions } from '../../levels/house.js';
import type { Decision, Decisions, Given, Shape } from '../../levels/types.js';
import { bounds } from '../../grammar/polygon.js';
import { heightRaster } from '../blocks/height.js';
import { blockStream } from '../layout/rows.js';
import { drawnUnder, fare, givenOn, LAYOUT_DECISIONS, layLot, noted, piecesOf, without } from '../layout/stage.js';
import { forRole } from './describe.js';
import { LINKED } from '../../levels/stories.js';
import { chained, ownOf } from '../declared.js';
import { kernelOf } from '../kernel.js';
import type { Stage } from '../types.js';

/** Raster cell for the ground under buildings, m. */
const CELL = 5;

const mm = (v: number) => Math.round(v * 1000) / 1000;
/** A shape with its corners and distances to the millimeter: what's stored is what's derived. */
export function roundShape(s: Shape): Shape {
  return {
    poly: s.poly.map(([x, z]) => [mm(x), mm(z)]), low: mm(s.low), high: mm(s.high),
    sides: s.sides.map(x => ({
      ...x, distance: mm(x.distance),
      entrances: x.entrances.map(e => ({ ...e, left: mm(e.left), right: mm(e.right), low: mm(e.low), high: mm(e.high) })),
      ...(x.joins ? { joins: x.joins.map(j => ({ left: mm(j.left), right: mm(j.right) })) } : {}),
    })),
    ...(s.parts ? { parts: s.parts.map(roundShape) } : {}),
  };
}

/** How far the ground falls under a footprint: highest to lowest. */
export const plinthOf = (pts: [number, number][], at: (x: number, z: number) => number) => {
  const hs = pts.map(([x, z]) => at(x, z));
  return Math.max(0, mm(Math.max(...hs) - Math.min(...hs)));
};

/** Declared on the building itself, not on a piece inside it. */
const ownHere = (g: Given[string] | undefined) => Array.isArray(g) && g.some(d => !d.piece);
/** What a building decides: what users declare of anything else moves nothing in it. */
const BUILDING_DECISIONS: ReadonlySet<string> = new Set([...buildingDecisions, ...houseDecisions].map(e => e.key));
const decidedIn = (tree: DerivationNode, name: string): Decision | undefined => { for (const n of nodes(tree)) for (const d of n.decided) if (d.name === name) return d.value; return undefined; };

export const buildings: Stage = {
  id: 'buildings',
  local: 'lot',
  title: 'Buildings',
  settings: [],
  // what a building is (its role) isn't anyone's to declare
  decisions: [...buildingDecisions, ...houseDecisions].filter(e => e.key !== 'building.role'),

  run(input) {
    const { tree, leaves, rng } = input, kernel = kernelOf(input);
    const t0 = performance.now();
    const seed = Math.floor(rng() * 2 ** 32);
    const parent = new Map<string, RegionNode>();
    walk(tree, n => { for (const c of n.children) parent.set(c.id, n); });
    const data = new Map<string, RegionData>();
    const stats: Record<string, number> = { buildings: 0, derived: 0, refused: 0, threw: 0 };
    const lots = new Set<RegionNode>();
    for (const n of leaves) if (n.kind === 'building') { const lot = parent.get(n.id); if (lot?.data?.layout) lots.add(lot); }
    if (!lots.size) return { children: new Map(), data: new Map([[tree.id, { buildingStats: stats }]]) }; // (a lot left empty)
    const ground = heightRaster(tree, CELL, bounds([...lots].flatMap(l => l.geometry.footprint)));

    for (const lot of [...lots].sort((a, b) => a.id.localeCompare(b.id))) {
      const zone = parent.get(lot.id)?.attrs['block.zone'];
      if (typeof zone !== 'string') continue;
      const fromAbove = givenOn(kernel.declaredOn, lot);
      // the layout rebuilt from its decisions: each building's shape and doors
      const laid = layLot(lot, fromAbove, 0, lot.data!.layout);
      if (!laid) continue;
      const regions = new Map(lot.children.filter(c => c.kind === 'building').map(c => [c.name, c]));
      const order = laid.buildings.map((b, i) => ({ b, i })).sort((x, y) => Number(x.b.role !== 'main') - Number(y.b.role !== 'main'));
      let shared: Decisions | null = null;
      // Where users declared something, what each building was without it, shape and all: only what theirs
      // make impossible is drawn again.
      // (with what rules declared, even what gave way to a user's since)
      const above = drawnUnder(kernel.declaredOn, lot), drawn = lot.data!.drawn && layLot(lot, withoutUsers(above, LAYOUT_DECISIONS) ?? above, 0, lot.data!.drawn);
      const drawnOn = drawn && new Map(piecesOf(lot, drawn).map(c => [c.name, c]));
      const edited = !!drawn || order.some(({ i }) => { const r = regions.get(`building:${i}`); return r && withoutUsers(kernel.declaredOn(r), BUILDING_DECISIONS); });
      let sharedWas: Decisions | null = null;
      for (const { b, i } of order) {
        const region = regions.get(`building:${i}`);
        if (!region) continue;
        stats.buildings++;
        const shape = roundShape(b.shape), plinth = plinthOf(region.geometry.footprint.flat(2) as [number, number][], ground.at);
        // What the lot's buildings share holds like any rule's answer made on the lot.
        const own = ownOf(kernel.declaredOn(region), region.id);
        const like = (names: Decisions, from = fromAbove): Given => chained({ ...forRole(from, b.role), 'building.role': b.role, ...names }, own);
        const all = like(shared ?? {});
        try {
          // Values set on pieces inside it are checked against the pieces themselves: it's derived whole.
          const inside = Object.values(own).some(ds => Array.isArray(ds) && ds.some(d => d.piece));
          // the same building then: a garage added or gone renumbers the others
          const nth = laid.buildings.slice(0, i).filter(x => x.role === b.role).length;
          const j = drawn ? drawn.buildings.flatMap((x, k) => (x.role === b.role ? [k] : []))[nth] : undefined, on = j === undefined ? undefined : drawnOn!.get(`building:${j}`);
          const then = on && { i: j!, id: on.id, footprint: on.geometry.footprint }, id = then?.id ?? region.id;
          const was = edited ? (() => {
            const before = then ? drawn!.buildings[then.i] : undefined;
            const free = like(sharedWas ?? {}, above);
            try {
              return derive('building', {
                footprint: [], context: { sides: [], entrances: [] }, draw: false, rng: blockStream(seed, id), given: withoutUsers(free, BUILDING_DECISIONS) ?? free,
                ...(before ? { shape: roundShape(before.shape), height: mm(before.height), plinth: plinthOf(then!.footprint.flat(2) as [number, number][], ground.at) } : { shape, height: mm(b.height), plinth }),
              });
            } catch (e) { if (e instanceof Refusal) return undefined; throw e; }
          })() : undefined;
          if (was && !sharedWas) sharedWas = Object.fromEntries(LOT_DECISIONS.flatMap(name => { const v = decidedIn(was.tree, name); return v === undefined ? [] : [[name, v]]; }));
          const keep = was && { decisions: { ...sharedWas, ...was.decisions }, stream: (name: string) => pieceStream(seed, id, name) };
          const build = (g: Given) => {
            const d = derive('building', { footprint: [], context: { sides: [], entrances: [] }, shape, height: mm(b.height), plinth, given: g, rng: blockStream(seed, region.id), ...(keep ? { keep } : {}), ...(inside ? {} : { draw: false }) });
            if (d.missing.length) throw new Refusal('building', `it has no ${d.missing[0]} any more`);
            return d;
          };
          // Its own style frees it from the lot's colors, which follow from the lot's style; unless that
          // style can't be built, and then it's like the others.
          const styled = shared && ownHere(own['building.style']) ? like({ 'building.style': shared['building.style'] }) : undefined;
          let given = styled ?? all, r = givingWay(given, build, LINKED);
          const lost = styled && r.gaveWay.find(g => g.name === 'building.style' && g.declaration.by === 'user');
          if (lost) {
            given = all;
            const again = givingWay(without(all, noted([lost])), build, LINKED);
            r = { built: again.built, gaveWay: [lost, ...again.gaveWay] };
          }
          fare(kernel, { id: region.id, kind: 'building' }, given, r.built.tree, r.gaveWay);
          // Stored: its shape and its own answers. What it took from above is stored there.
          const decisions = { ...r.built.decisions };
          stats.derived++;
          const style = String(decisions['building.style'] ?? decidedIn(r.built.tree, 'building.style'));
          stats[`style:${style}`] = (stats[`style:${style}`] ?? 0) + 1;
          if (!shared) {
            shared = {};
            const alike: Decisions = {};
            for (const name of LOT_DECISIONS) {
              const v = decidedIn(r.built.tree, name);
              if (v !== undefined) shared[name] = v;
              if (name in decisions) { alike[name] = decisions[name]; delete decisions[name]; }
              // declared on this building alone: its others only find it on the lot
              else if (ownHere(own[name]) && v !== undefined) alike[name] = v;
            }
            if (Object.keys(alike).length) data.set(lot.id, { alike });
          }
          data.set(region.id, { building: { origin: laid.origin, shape, decisions }, ...(r.gaveWay.length ? { gaveWay: noted(r.gaveWay) } : {}) });
        } catch (e) {
          if (e instanceof Refusal) { stats.refused++; stats[`refused:${e.rule}`] = (stats[`refused:${e.rule}`] ?? 0) + 1; }
          else if (e instanceof Error && /derivation/.test(e.message)) stats.threw++;
          else throw e;
        }
      }
    }
    stats.ms = Math.round(performance.now() - t0);
    data.set(tree.id, { buildingStats: stats });
    return { children: new Map(), data };
  },
};
