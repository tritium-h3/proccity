// The pieces inside a street (docs/superpowers/specs/2026-12-28-streets-in-the-tree-design.md): its blocks, each
// with its sides, and the junctions along it. As a building's walls, they aren't saved: they're made from the
// street when it's settled, drawn or picked, and known by their path on it, `block:3/side:left` or `junction:2`,
// which a user's value set on one is stored with.

import type { RegionNode } from '../../doc/types.js';
import type { Declaration, Given } from '../../levels/types.js';
import { ORDER } from '../blocks/rank.js';
import { routeOf } from './declared.js';
import type { Junction, Network, Road } from './network.js';

export const blockPath = (block: number) => `block:${block}`;

/** Whose piece a junction is, and which of its junctions. */
export interface JunctionPiece { junction: Junction; road: Road; path: string }

/** Every junction as a piece of the larger of the streets that meet there: by category, then the longer street, as
 *  everywhere, and of that street's roads the one carrying on through. Numbered along that
 *  street's piece. */
export function junctionPieces(net: Network): Map<string, JunctionPiece> {
  const length = new Map<string, number>(), street = (r: Road) => `${r.category}|${routeOf(r.home)}`;
  for (const r of net.roads.values()) length.set(street(r), (length.get(street(r)) ?? 0) + r.length);
  const along = new Map<RegionNode, { junction: Junction; road: Road; i: number; t: number }[]>(), order = new Map([...net.roads.values()].map((r, i) => [r, i]));
  for (const junction of net.junctions) {
    const arms = (r: Road) => junction.arms.filter(a => a.road === r);
    const [road] = [...new Set(junction.arms.map(a => a.road))].sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category)
      || length.get(street(b))! - length.get(street(a))! || (street(a) < street(b) ? -1 : street(a) > street(b) ? 1 : 0)
      || arms(b).length - arms(a).length || (a.id < b.id ? -1 : 1));
    along.set(road.home, [...(along.get(road.home) ?? []), { junction, road, i: order.get(road)!, t: arms(road)[0].t }]);
  }
  const out = new Map<string, JunctionPiece>();
  for (const js of along.values()) js.sort((a, b) => a.i - b.i || a.t - b.t || (a.junction.id < b.junction.id ? -1 : 1)).forEach(({ junction, road }, i) => out.set(junction.id, { junction, road, path: `junction:${i + 1}` }));
  return out;
}

/** Deeper than anything a street itself holds (`streetGiven`). */
export const OWN = 100;

/** What's declared for a junction: for every street that meets there (`along`), then on the junction itself. */
export function junctionGiven({ junction, road, path }: JunctionPiece, along: (road: string) => Given, on: (n: RegionNode) => Given): Record<string, Declaration[]> {
  const out: Record<string, Declaration[]> = {};
  const add = (name: string, d: Declaration) => { if (!(out[name] ??= []).some(x => x.id === d.id && x.value === d.value)) out[name].push(d); };
  for (const r of new Set(junction.arms.map(a => a.road.id))) for (const [name, ds] of Object.entries(along(r))) if (Array.isArray(ds)) for (const d of ds) add(name, d);
  for (const [name, ds] of Object.entries(on(road.home))) if (Array.isArray(ds)) for (const d of ds) if (d.piece === path) add(name, { ...d, piece: undefined, depth: OWN });
  for (const ds of Object.values(out)) ds.sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0) || (a.at ?? '').localeCompare(b.at ?? ''));
  return out;
}
