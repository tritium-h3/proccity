// What's declared on the way down to any piece of a finished city: its tree doesn't hold users'
// declarations, so they're found again by their anchors. For drawing (a building is derived from what
// it's given and its own answers) and for the inspector.

import { ancestry, walk } from '../doc/tree.js';
import type { CityDoc, RegionNode } from '../doc/types.js';
import { same } from '../doc/same.js';
import { DECISIONS } from '../levels/library.js';
import type { Declarations, Decisions, Given } from '../levels/types.js';
import { declarer, type Layer } from '../stages/declared.js';
import type { Stage } from '../stages/types.js';
import { layerOf } from './overrides.js';

export interface DeclaredOn {
  (node: RegionNode, row?: Decisions): Given;
  /** what users declared, by the piece they did it on (for the whole city, the site) */
  users?(): ReadonlyMap<string, Declarations>;
}

/** The pieces on which users declare something of a structure otherwise than before: what's in them may be drawn otherwise,
 *  though what's stored in them is the same. */
export function declaredAnew(before: DeclaredOn | undefined, after: DeclaredOn | undefined): string[] {
  const a = before?.users?.() ?? new Map<string, Declarations>(), b = after?.users?.() ?? new Map<string, Declarations>(), out = new Set<string>();
  if (before === after) return [];
  const of = (d: Declarations | undefined) => Object.fromEntries(Object.entries(d ?? {}).filter(([k]) => STRUCTURES.has(k)));
  for (const k of new Set([...a.keys(), ...b.keys()])) if (!same(of(a.get(k)), of(b.get(k)))) out.add(k.split('#')[0]); // (a building, for a piece inside it)
  return [...out];
}
const STRUCTURES: ReadonlySet<string> = new Set(DECISIONS.map(e => e.key));

export function declaredIn(doc: Pick<CityDoc, 'tree' | 'parameters' | 'overrides'>, stages: Stage[]): DeclaredOn {
  let asked = 0, parent: Map<string, RegionNode> | undefined, on: ReturnType<typeof declarer>['on'] | undefined, layer: Layer | undefined;
  const laid = () => (layer ??= layerOf(doc.tree, doc.overrides, stages));
  const found: DeclaredOn = (node, row) => {
    on ??= declarer(doc.parameters, laid()).on;
    // for a few pieces each way is found; for a whole city's, all of them at once
    if (++asked < 200) { const way = ancestry(doc.tree, node.id); return on(way.length ? way : [node], row); }
    if (!parent) {
      parent = new Map();
      walk(doc.tree, n => { for (const c of n.children) parent!.set(c.id, n); });
    }
    const path = [node];
    for (let p = parent.get(node.id); p; p = parent.get(p.id)) path.unshift(p);
    return on(path, row);
  };
  found.users = () => new Map([...laid().values, [doc.tree.id, { ...doc.parameters, ...laid().values.get(doc.tree.id) }]]);
  return found;
}
