// What an edit runs again. A stage has a rule for the site, or one for a block, or both. Each kind has its first stage to
// run from, or none. The site's rules never read what's in the blocks, so one after the last of the blocks' rules (the
// streets) runs without them, and an edit in the blocks doesn't touch it.

import type { Stage } from '../stages/types.js';

export interface Run {
  /** the site's rules from this stage on, and with them the blocks' of it and later stages, on the blocks handed something else */
  site: number | null;
  /** the blocks' rules from this stage on, on the blocks handed something else */
  block: number | null;
}
export const NOTHING: Run = { site: null, block: null };

/** What running a stage takes. `name`: for a change to one value it uses, which may be only its rule for a block's. */
export function runOf(stages: Stage[], i: number, name?: string): Run {
  const s = stages[i];
  if (!s) return NOTHING;
  return s.block && (!s.run || (name !== undefined && s.block.settles?.includes(name))) ? { site: null, block: i } : { site: i, block: null };
}

/** What a change to a value declared on a kind of piece takes. One on a block reaches nothing outside it, but may be read by any
 *  of the blocks' rules, from the first: it can steer the block's zone. */
export function runOfValue(stages: Stage[], i: number, name: string, kind?: string): Run {
  return kind === 'block' ? { site: null, block: stages.findIndex(s => s.block) } : runOf(stages, i, name);
}

const least = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
export const together = (a: Run, b: Run): Run => ({ site: least(a.site, b.site), block: least(a.block, b.block) });
/** Every rule of a stage and of those after it. */
export const runFrom = (stages: Stage[], from: number): Run => stages.reduce((r, _, i) => (i < from ? r : together(r, runOf(stages, i))), NOTHING);
export const first = (r: Run): number | null => least(r.site, r.block);

/** Whether a run takes a stage's rule for the site, or for a block. */
export const runsSite = (r: Run, stages: Stage[], i: number) => !!stages[i].run && r.site !== null && i >= r.site;
export const runsBlock = (r: Run, stages: Stage[], i: number) => !!stages[i].block && first(r) !== null && i >= first(r)!;
/** Whether the site's rules it runs come before the blocks': any block may then be handed something else. */
export const handsOut = (r: Run, stages: Stage[]) => r.site !== null && stages.some((s, i) => !!s.block && i >= r.site!);
