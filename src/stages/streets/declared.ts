// A street as pieces of the places it runs through (docs/superpowers/specs/2026-12-28-streets-in-the-tree-design.md):
// one in each, made of the roads laid there (a cut that carries on across others makes several). What its pieces
// share holds for the whole street, whichever it's set on; the rest holds on that piece. A road along a district's
// border has land on each side of it, in two pieces, and what's set on either holds along it.

import { childId } from '../../doc/tree.js';
import type { MultiPolygon, RegionNode } from '../../doc/types.js';
import { makeSlab } from '../../grammar/slab.js';
import { levelOf } from '../../levels/decide.js';
import type { Declaration, Given } from '../../levels/types.js';
import { isShared } from '../values.js';

export const STREET_KINDS = new Set(['arterial', 'collector', 'local']);
export const routeOf = (n: RegionNode): string => String(n.attrs.route ?? n.id);

/** A rename, or a value its pieces share, applies to the whole street, whichever piece it was made on. */
export const streetScope = (node: RegionNode, keys: string[]): string =>
  (keys.some(k => k === 'name' || isShared(k)) && typeof node.attrs.route === 'string' ? `route:${node.attrs.route}` : node.id);

/** A place's strips of road (`attrs.road`), those of one street joined into one piece, numbered by kind; whatever
 *  else is among them is left as it is. */
export function joinStreets(parent: string, kids: RegionNode[]): RegionNode[] {
  const out: RegionNode[] = [], made = new Map<string, RegionNode>(), count = new Map<string, number>();
  for (const k of kids) {
    if (!STREET_KINDS.has(k.kind)) { out.push(k); continue; }
    const { road, ...attrs } = k.attrs, id = String(road), route = String(attrs.route ?? id), key = `${k.kind}|${route}|${!!attrs.edge}`;
    const fp = k.geometry.footprint, along = { road: id, polys: fp.length, ...(k.data?.along?.[0].points ? { points: k.data.along[0].points } : {}) }, had = made.get(key);
    if (had) { had.geometry = makeSlab([...had.geometry.footprint, ...fp]); had.data!.along!.push(along); continue; }
    const n = count.get(k.kind) ?? 0, name = `${k.kind}:${n}`;
    count.set(k.kind, n + 1);
    const node: RegionNode = { ...k, id: childId(parent, name), name, attrs: { ...attrs, route }, data: { ...k.data, along: [along] }, dataStage: { ...k.dataStage, along: k.stage } };
    made.set(key, node);
    out.push(node);
  }
  return out;
}

/** A road's land in one place, and the street's piece it's part of. */
export interface Land { on: RegionNode; footprint: MultiPolygon }
export const CATEGORY: Record<string, 'A' | 'C' | 'L'> = { arterial: 'A', collector: 'C', local: 'L' };
/** A street's roads of one category: it may carry on from a collector into a local road under one name. */
export const roadsAs = (pieces: RegionNode[], category: 'A' | 'C' | 'L'): string[] => [...new Set(pieces.filter(n => CATEGORY[n.kind] === category).flatMap(roadsOf))];
export const roadsOf = (n: RegionNode): string[] => (n.data?.along ?? []).map(a => a.road);

export interface Strips { /** each road's land, the piece whose it is first */ byRoad: Map<string, Land[]>; byRoute: Map<string, RegionNode[]> }
export function stripsOf(tree: RegionNode): Strips {
  const byRoad = new Map<string, Land[]>(), byRoute = new Map<string, RegionNode[]>();
  const add = <T>(m: Map<string, T[]>, k: string, n: T) => { const l = m.get(k); if (l) l.push(n); else m.set(k, [n]); };
  const visit = (n: RegionNode) => {
    if (n.kind === 'block') return; // (there are none in one)
    n.children.forEach(visit);
    if (!STREET_KINDS.has(n.kind)) return;
    add(byRoute, routeOf(n), n);
    let at = 0;
    for (const { road, polys } of n.data?.along ?? []) { add(byRoad, road, { on: n, footprint: n.geometry.footprint.slice(at, at + polys) }); at += polys; }
  };
  visit(tree);
  return { byRoad, byRoute };
}
/** The pieces a road runs through: what's set on any of them holds along it. */
export const piecesOn = (byRoad: Strips['byRoad'], road: string): RegionNode[] => (byRoad.get(road) ?? []).map(l => l.on);

/** What's declared for a road: on the way down to its pieces (`above`), then the street's own, at `depth`: on the
 *  pieces it runs through (`own`), or, for what a street's pieces share, on any of them or above it (`route`): the
 *  nearest holds along the whole street, the newest of several as near. */
export function streetGiven(above: RegionNode[], own: RegionNode[], route: RegionNode[], on: (n: RegionNode) => Given, depth = 99, levels = ['street']): Given {
  const over = new Map<string, Map<string, Declaration>>(), mine = new Map<string, Declaration>();
  const each = (n: RegionNode, fn: (name: string, d: Declaration, its: boolean) => void) => {
    const deep = n.id.split('/').length;
    for (const [name, ds] of Object.entries(on(n))) if (levels.includes(levelOf(name)) && Array.isArray(ds)) for (const d of ds) if (!d.piece) fn(name, d, d.depth === deep);
  };
  // (what's above any of a street's pieces, too, for what they share)
  const higher = (name: string, d: Declaration, its: boolean) => {
    if (its) return;
    if (!over.has(name)) over.set(name, new Map());
    over.get(name)!.set(d.id ?? `${d.depth}|${JSON.stringify(d.value)}`, d);
  };
  for (const n of above) each(n, higher);
  for (const n of route) each(n, (name, d, its) => { if (isShared(name)) higher(name, d, its); });
  const newest = (name: string, d: Declaration, its: boolean) => { if (its && (!mine.has(name) || (d.at ?? '') > (mine.get(name)!.at ?? ''))) mine.set(name, { ...d, depth }); };
  for (const n of own) each(n, (name, d, its) => { if (!isShared(name)) newest(name, d, its); });
  for (const n of route) each(n, (name, d, its) => { if (isShared(name)) newest(name, d, its); });
  const out: Given = {};
  for (const name of new Set([...over.keys(), ...mine.keys()])) {
    const list = [...(over.get(name)?.values() ?? [])].sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0) || (a.at ?? '').localeCompare(b.at ?? ''));
    out[name] = mine.has(name) ? [...list, mine.get(name)!] : list;
  }
  return out;
}
