// What's declared for a street: on any strip of its route (it holds for the whole street, as a rename
// does), and on whatever the road runs through. A road along a border has a strip on each side of it.

import { walk } from '../../doc/tree.js';
import type { RegionNode } from '../../doc/types.js';
import { levelOf } from '../../levels/decide.js';
import { isStreets } from '../values.js';
import type { Declaration, Given } from '../../levels/types.js';

export const STREET_KINDS = new Set(['arterial', 'collector', 'local']);
export const routeOf = (n: RegionNode): string => String(n.attrs.route ?? n.attrs.road ?? n.id);

/** A rename, or a street's own value, applies to the whole route, whichever strip it was made on. */
export const streetScope = (node: RegionNode, keys: string[]): string =>
  (keys.some(k => k === 'name' || isStreets(k)) && typeof node.attrs.route === 'string' ? `route:${node.attrs.route}` : node.id);

export interface Strips { byRoad: Map<string, RegionNode[]>; byRoute: Map<string, RegionNode[]> }
export function stripsOf(tree: RegionNode): Strips {
  const byRoad = new Map<string, RegionNode[]>(), byRoute = new Map<string, RegionNode[]>();
  const add = (m: Map<string, RegionNode[]>, k: string, n: RegionNode) => { const l = m.get(k); if (l) l.push(n); else m.set(k, [n]); };
  walk(tree, n => { if (STREET_KINDS.has(n.kind)) { add(byRoad, String(n.attrs.road ?? n.id), n); add(byRoute, routeOf(n), n); } });
  return { byRoad, byRoute };
}

/** The street decisions declared on the way down to some strips of a road; `route`: all its street's strips.
 *  The street's own come last, at `depth`. */
export function streetGiven(strips: RegionNode[], route: RegionNode[], on: (n: RegionNode) => Given, depth = 99, levels = ['street']): Given {
  const above = new Map<string, Map<string, Declaration>>(), own = new Map<string, Declaration>();
  const each = (n: RegionNode, fn: (name: string, d: Declaration, mine: boolean) => void) => {
    const deep = n.id.split('/').length;
    for (const [name, ds] of Object.entries(on(n))) if (levels.includes(levelOf(name)) && Array.isArray(ds)) for (const d of ds) if (!d.piece) fn(name, d, d.depth === deep);
  };
  for (const n of strips) each(n, (name, d, mine) => {
    if (mine) return;
    if (!above.has(name)) above.set(name, new Map());
    above.get(name)!.set(d.id ?? `${d.depth}|${JSON.stringify(d.value)}`, d);
  });
  for (const n of route) each(n, (name, d, mine) => { if (mine && (!own.has(name) || (d.at ?? '') > (own.get(name)!.at ?? ''))) own.set(name, { ...d, depth }); });
  const out: Given = {};
  for (const name of new Set([...above.keys(), ...own.keys()])) {
    const list = [...(above.get(name)?.values() ?? [])].sort((a, b) => (a.depth ?? 0) - (b.depth ?? 0) || (a.at ?? '').localeCompare(b.at ?? ''));
    out[name] = own.has(name) ? [...list, own.get(name)!] : list;
  }
  return out;
}
