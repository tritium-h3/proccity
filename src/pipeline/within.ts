// Making part of a city again (2026-12-27): an edit to a value the last stages use, on a block, a lot, a
// building or anything larger, reaches only the blocks (or lots) in it. `reach` finds them, `cutDown` is
// the little of the tree the worker needs to make them again, and `graft` (`doc/tree.ts`) puts what it
// made back. It must come out as making everything again would (`within.test.ts`).

import { ancestry, near, pruneStages, related } from '../doc/tree.js';
import type { CityDoc, Override, RegionData, RegionNode } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import type { Stage } from '../stages/types.js';
import { settingNamed } from '../stages/values.js';

/** The piece an edit is on: its stage's of its kind at its anchor, the lowest. */
export function pieceUnder(tree: RegionNode, o: Pick<Override, 'stage' | 'kind' | 'anchor'>): RegionNode | undefined {
  let found: RegionNode | undefined;
  near(tree, o.anchor, n => { if (n.stage === o.stage && n.kind === o.kind && (!found || n.geometry.height.low < found.geometry.height.low) && containsPoint(n.geometry.footprint, o.anchor)) found = n; });
  return found;
}

/** The pieces (ids) that edits to these overrides reach, when that's all that must be made again from a
 *  stage on; null when it's the whole city. */
export function reach(doc: Pick<CityDoc, 'tree' | 'generatedThrough'>, changed: Override[], from: number, stages: Stage[]): string[] | null {
  // (a stage that reads nothing these make is left alone, unless an edit is to something of its own)
  const later = stages.slice(from, doc.generatedThrough + 1);
  if (!later[0]?.local || !later.every(s => s.local || s.overlay)) return null;
  if (changed.some(o => Object.keys(o.settings).some(k => settingNamed(stages, k)?.stage.overlay))) return null;
  const ids = new Set<string>();
  for (const o of changed) {
    const piece = pieceUnder(doc.tree, o);
    if (!piece || piece.kind === 'site') return null;
    ids.add(piece.id);
  }
  return [...ids];
}

/** What making pieces again from a stage on takes: the whole blocks or lots they're in, and the tree with
 *  only those, the way down to them, and the ground. */
export function cutDown(tree: RegionNode, pieces: string[], from: Stage): { tree: RegionNode; within: string[] } {
  const within = [...new Set(pieces.map(id => ancestry(tree, id).find(n => n.kind === from.local)?.id ?? id))];
  const { data: _, dataStage: __, ...root } = tree;
  const cut = (n: RegionNode): RegionNode =>
    within.some(id => n.id === id || n.id.startsWith(`${id}/`)) ? n : { ...n, children: n.children.filter(c => within.some(id => related(id, c.id))).map(cut) };
  return { tree: { ...root, children: tree.children.map(cut) }, within };
}

/** What an overlay stage reads: the tree without anything made after the stage it reads through. */
export function treeFor(tree: RegionNode, overlay: Stage, stages: Stage[]): RegionNode {
  return pruneStages(tree, new Set(stages.slice(stages.findIndex(s => s.id === overlay.overlay) + 1).map(s => s.id)));
}

/** A city with what an overlay stage made (the site's data of its own) put in: the rest stays the very same. */
export function overlaid(tree: RegionNode, made: RegionNode, overlay: Stage): RegionNode {
  const data = { ...tree.data }, dataStage = { ...tree.dataStage };
  for (const key of Object.keys(made.data ?? {}) as (keyof RegionData)[]) if (made.dataStage?.[key] === overlay.id) { Object.assign(data, { [key]: made.data![key] }); dataStage[key] = overlay.id; }
  return { ...tree, data, dataStage };
}
