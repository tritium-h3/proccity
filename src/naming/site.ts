// The city's naming settings: its stems (chosen at the site stage, editable) and Familiarity. An
// older city without stored stems draws them from its seed, the same every time.

import type { CityDoc } from '../doc/types.js';
import { createRng, stageSeed } from '../pipeline/seeds.js';
import { drawStems } from './namer.js';

export const DEFAULT_FAMILIARITY = 0.35;

export function siteNaming(doc: Pick<CityDoc, 'seed' | 'site'>): { stems: string[]; familiarity: number } {
  return {
    stems: doc.site.stems ?? drawStems(createRng(stageSeed(doc.seed, 'stems', 0))),
    familiarity: doc.site.familiarity ?? DEFAULT_FAMILIARITY,
  };
}

/** A stage's naming stream: separate from its geometry stream, so naming never moves anything. */
export const namingRng = (seed: number, stageId: string, offset: number) => createRng(stageSeed(seed, `${stageId}:names`, offset));
