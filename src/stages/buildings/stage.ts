// Buildings: stage 8 (docs/superpowers/specs/2026-12-12-buildings-stage-design.md). Every building the
// layout made is derived with the grammar's `building` level, decide-only, and its description is
// stored on its region (`data.building`): its shape and doors as the layout made them, what the city
// gave it, the decisions it made. Its model is derived from them when drawn. The stage adds no
// regions: stories, walls and bays stay in the derivation.
//
// Each lot's buildings are derived in turn, its first main building first: it decides what the lot's
// buildings share (style, wall and roof color) and the rest are given them. A row block may decide
// them for all its lots (`building.row`, `blocks/layout.ts`). A building that refuses every
// configuration keeps no description and is drawn as the layout's box. The ground under it gives the
// plinth; each building draws from its own stream.

import { walk } from '../../doc/tree.js';
import type { RegionData, RegionNode } from '../../doc/types.js';
import { LOT_DECISIONS } from '../../levels/building.js';
import { derive, nodes, Refusal } from '../../levels/derive.js';
import { givenFrom } from '../../levels/given.js';
import type { Decisions, Shape } from '../../levels/types.js';
import { heightRaster } from '../blocks/height.js';
import { blockStream } from '../blocks/layout.js';
import { layLot } from '../layout/stage.js';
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

export const buildings: Stage = {
  id: 'buildings',
  title: 'Buildings',
  settings: [],

  run({ tree, leaves, rng }) {
    const t0 = performance.now();
    const seed = Math.floor(rng() * 2 ** 32);
    const parent = new Map<string, RegionNode>();
    walk(tree, n => { for (const c of n.children) parent.set(c.id, n); });
    const ancestry = (n: RegionNode) => { const out: RegionNode[] = []; for (let p = parent.get(n.id); p; p = parent.get(p.id)) out.unshift(p); return out; };
    const ground = heightRaster(tree, CELL);
    const data = new Map<string, RegionData>();
    const stats: Record<string, number> = { buildings: 0, derived: 0, refused: 0, threw: 0 };
    const lots = new Set<RegionNode>();
    for (const n of leaves) if (n.kind === 'building') { const lot = parent.get(n.id); if (lot?.data?.layout) lots.add(lot); }

    for (const lot of [...lots].sort((a, b) => a.id.localeCompare(b.id))) {
      const zone = parent.get(lot.id)?.attrs['block.zone'];
      if (typeof zone !== 'string') continue;
      const above = ancestry(lot);
      // the layout rebuilt from its decisions: each building's shape and doors
      const laid = layLot(lot, above, 0, lot.data!.layout);
      if (!laid) continue;
      const regions = new Map(lot.children.filter(c => c.kind === 'building').map(c => [c.name, c]));
      const order = laid.buildings.map((b, i) => ({ b, i })).sort((x, y) => Number(x.b.role !== 'main') - Number(y.b.role !== 'main'));
      const fromAbove: Decisions = givenFrom([...above, lot]);
      let shared: Decisions | null = null;
      for (const { b, i } of order) {
        const region = regions.get(`building:${i}`);
        if (!region) continue;
        stats.buildings++;
        const shape = roundShape(b.shape), plinth = plinthOf(region.geometry.footprint.flat(2) as [number, number][], ground.at);
        const given: Decisions = { ...fromAbove, ...shared, 'building.role': b.role };
        try {
          const r = derive('building', { footprint: [], context: { sides: [], entrances: [] }, shape, height: mm(b.height), plinth, given, rng: blockStream(seed, region.id), draw: false });
          // Stored with it: what it took from above (its zone, its lot's style), not all the city gave it.
          const took: Decisions = {};
          for (const n of nodes(r.tree)) for (const d of n.decided) if (d.above) took[d.name] = d.value;
          data.set(region.id, { building: { origin: laid.origin, shape, given: took, decisions: r.decisions } });
          stats.derived++;
          const style = String(r.decisions['building.style'] ?? given['building.style']);
          stats[`style:${style}`] = (stats[`style:${style}`] ?? 0) + 1;
          if (!shared) {
            shared = {};
            for (const n of nodes(r.tree)) for (const d of n.decided) if ((LOT_DECISIONS as readonly string[]).includes(d.name)) shared[d.name] = d.value;
          }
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
