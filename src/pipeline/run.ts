// What an edit runs again. A stage has a rule for the site, or one for a block, or both, and some (streets, furniture)
// only read the streets. Each rule has its first stage to run from, or none.

import type { Stage } from '../stages/types.js';

export interface Run {
  /** the site's rules from this stage on, and with them everything below and after */
  site: number | null;
  /** the blocks' rules from this stage on, on the blocks handed something else */
  block: number | null;
  /** what reads only the streets, from this stage on */
  overlay: number | null;
}
export const NOTHING: Run = { site: null, block: null, overlay: null };

/** Whether a stage's rule for the site is one that makes the city's pieces. */
export const forSite = (s: Stage) => !!s.run && !s.overlay;

/** What running a stage takes. `name`: for a change to one value it uses, which may be only its rule for a block's. */
export function runOf(stages: Stage[], i: number, name?: string): Run {
  const s = stages[i];
  if (!s) return NOTHING;
  if (s.overlay) return { ...NOTHING, overlay: i };
  return s.block && (!s.run || (name !== undefined && s.block.settles?.includes(name))) ? { ...NOTHING, block: i } : { ...NOTHING, site: i };
}

const least = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));
export const together = (a: Run, b: Run): Run => ({ site: least(a.site, b.site), block: least(a.block, b.block), overlay: least(a.overlay, b.overlay) });
/** Every rule of a stage and of those after it. */
export const runFrom = (stages: Stage[], from: number): Run => stages.reduce((r, _, i) => (i < from ? r : together(r, runOf(stages, i))), NOTHING);
export const first = (r: Run): number | null => [r.site, r.block, r.overlay].reduce(least, null);

/** Whether a run takes a stage's rule for the site, or for a block. */
export const runsSite = (r: Run, stages: Stage[], i: number) => !!stages[i].run && (r.site !== null ? i >= r.site : !!stages[i].overlay && r.overlay !== null && i >= r.overlay);
export const runsBlock = (r: Run, stages: Stage[], i: number) => !!stages[i].block && (r.site !== null || (r.block !== null && i >= r.block));
