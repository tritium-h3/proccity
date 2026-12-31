// The city's naming settings: its stems (chosen at the site stage, editable) and Familiarity. Without
// stored stems (tests, scripts) they're drawn from its seed, the same every time.

import type { CityDoc } from '../doc/types.js';
import { createRng, stageSeed } from '../pipeline/seeds.js';
import { drawStems, Namer } from './namer.js';

export const DEFAULT_FAMILIARITY = 0.35;

export function siteNaming(doc: Pick<CityDoc, 'seed' | 'site'>): { stems: string[]; familiarity: number } {
  return {
    stems: doc.site.stems ?? drawStems(createRng(stageSeed(doc.seed, 'stems', 0))),
    familiarity: doc.site.familiarity ?? DEFAULT_FAMILIARITY,
  };
}

/** A stage's naming stream: separate from its geometry stream, so naming never moves anything. */
export const namingRng = (seed: number, stageId: string, offset: number) => createRng(stageSeed(seed, `${stageId}:names`, offset));

/** A Namer for a stage's naming input; tests and fake stages without one get fixed defaults. */
export function namerFor(naming: { stems: string[]; familiarity: number; rng: () => number } | undefined, taken: Iterable<string> = []): Namer {
  return naming
    ? new Namer({ ...naming, taken })
    : new Namer({ rng: createRng(1), stems: drawStems(createRng(0)), familiarity: DEFAULT_FAMILIARITY, taken });
}
