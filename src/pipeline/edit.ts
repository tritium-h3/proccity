// An edit, from the page's side: what's sent to be made again, and how what comes back is put in. Shared by
// the worker's client and the test that makes any edit both ways (`anyEdit.ts`).

import { createSite } from '../doc/create.js';
import { pruneStages } from '../doc/tree.js';
import type { CityDoc, RegionNode } from '../doc/types.js';
import type { Stage } from '../stages/types.js';
import type { GenerateRequest, GenerateResult } from './generate.js';
import { digestsOf, mended, restored } from './keep.js';
import { cutDown, overlaid, treeFor } from './within.js';

export interface Asked {
  /** only what the run starts from: copying a whole city holds up the page */
  send: Omit<GenerateRequest, 'stages' | 'devChecks'>;
  /** the tree with what came back put in: the rest stays the very same objects */
  put(result: Omit<GenerateResult, 'tree'> & { tree: RegionNode | null }): RegionNode;
}

/** `pieces`: the only ones an edit reaches (`within.ts`), if it doesn't reach the whole city. */
export function ask(doc: CityDoc, fromStage: number, pieces: string[] | null, stages: Stage[]): Asked {
  const before = doc.tree, sending = (tree: RegionNode): CityDoc => ({ ...doc, tree });
  if (pieces) {
    const { tree, within } = cutDown(before, pieces, stages.slice(fromStage, doc.generatedThrough + 1));
    return { send: { doc: sending(tree), fromStage, within }, put: r => mended(before, r.redone ?? []) };
  }
  // (every stage after an overlay is one too)
  if (stages[fromStage]?.overlay) return { send: { doc: sending(treeFor(before, stages[fromStage], stages)), fromStage }, put: r => overlaid(before, r.tree!, stages.slice(fromStage)) };
  const tree = fromStage <= 0 ? createSite(doc.site.size) : pruneStages(before, new Set(stages.slice(fromStage).map(s => s.id)));
  return { send: { doc: sending(tree), fromStage, ...(fromStage > 0 ? { had: digestsOf(before) } : {}) }, put: r => (r.kept?.length ? restored(r.tree!, before, r.kept, stages) : r.tree!) };
}
