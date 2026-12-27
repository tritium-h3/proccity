// What's declared on the way down to any piece of a finished city: its tree doesn't hold users'
// declarations, so they're found again by their anchors. For drawing (a building is derived from what
// it's given and its own answers) and for the inspector.

import { ancestry, walk } from '../doc/tree.js';
import type { CityDoc, RegionNode } from '../doc/types.js';
import type { Decisions, Given } from '../levels/types.js';
import { declarer } from '../stages/declared.js';
import type { Stage } from '../stages/types.js';
import { layerOf } from './overrides.js';

export type DeclaredOn = (node: RegionNode, row?: Decisions) => Given;

export function declaredIn(doc: Pick<CityDoc, 'tree' | 'parameters' | 'overrides'>, stages: Stage[]): DeclaredOn {
  let asked = 0, parent: Map<string, RegionNode> | undefined, on: ReturnType<typeof declarer>['on'] | undefined;
  return (node, row) => {
    on ??= declarer(doc.parameters, layerOf(doc.tree, doc.overrides, stages)).on;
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
}
