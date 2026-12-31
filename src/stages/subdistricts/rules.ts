// The density ladder: one scale of steps, 0 (Countryside) to 9 (densest), shared by every district
// type. Each type covers a few steps (its levels, level 1 the densest), and types next in rank
// overlap or touch, so a district border is a partial step. A sub-district's code is its type's
// letter and its step (F9); in any other type 0 is open land, where a user leaves one unbuilt (U0). Its name is the type and a level word.
// Design: docs/superpowers/specs/2026-11-27-subdistricts-design.md

import { RANGE, TYPE_LABEL, type DistrictType } from '../districts/rules.js';
import type { Candidates } from '../../levels/types.js';

export const STEPS: Record<DistrictType, number[]> = RANGE;

/** The steps a sub-district may be declared: its type's, or 0, left as open land. */
export const stepCandidates = (t: DistrictType): Candidates => ({ values: [...new Set([0, ...STEPS[t]])].map(value => ({ value })) });

export const LETTER: Record<DistrictType, string> = {
  countryside: 'R', rural: 'R', suburban: 'S', 'town-core': 'T', 'town-business': 'B', 'low-urban': 'L', urban: 'U', financial: 'F',
};

const WORDS: Record<number, string[]> = { 1: [''], 2: ['High', 'Low'], 3: ['High', 'Mid', 'Low'] };

export const codeOf = (t: DistrictType, step: number) => `${LETTER[t]}${step}`;

export function labelOf(t: DistrictType, step: number): string {
  if (step === 0 && t !== 'countryside') return 'Open land';
  const r = STEPS[t];
  const word = WORDS[r.length][r.indexOf(step)];
  return word ? `${TYPE_LABEL[t]} ${word}` : TYPE_LABEL[t];
}

export const allowed = (t: DistrictType, step: number) => step === 0 || STEPS[t].includes(step);

export interface BlockSpacing { depth: number; length: number; collectors: number }

// Block depth, block length and collector spacing at each step (the owner, 2026-12-04: tight town
// cores, large suburban lots, sparse rural land). Town cores (steps 4–5) have the smallest blocks, 8–12
// storefronts each. From there up they're a size for block-sized lots, a little smaller the denser it is. Suburban blocks are
// short so each holds few large lots; rural blocks are large fields with lots along their roads. In the countryside a road or two
// cross the woods and farms.
// Design: docs/superpowers/specs/2026-12-04-density-contrast-design.md
export const STEP_BLOCKS: Record<number, BlockSpacing> = {
  9: { depth: 70, length: 150, collectors: 400 },
  8: { depth: 73, length: 160, collectors: 425 },
  7: { depth: 76, length: 170, collectors: 450 },
  6: { depth: 78, length: 180, collectors: 475 },
  5: { depth: 60, length: 110, collectors: 400 },
  4: { depth: 65, length: 120, collectors: 450 },
  3: { depth: 130, length: 240, collectors: 700 },
  2: { depth: 150, length: 300, collectors: 900 },
  1: { depth: 300, length: 700, collectors: 1800 },
  0: { depth: 500, length: 1000, collectors: 5000 },
};

/** The blocks stage's settings that size blocks: Block size × and each step's three numbers
 *  (`depth5`, `length5`, `collectors5`), which default to `STEP_BLOCKS`. */
export type SpacingSettings = { blockSize?: number } & { [key: string]: unknown };

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Block depth, block length and collector spacing at a step: its settings (else the table) ×
 *  Block size. */
export function spacing(step: number, s: SpacingSettings = {}): BlockSpacing {
  const t = STEP_BLOCKS[Math.min(9, Math.max(0, Math.round(step)))];
  const k = num(s.blockSize, 1);
  return {
    depth: num(s[`depth${step}`], t.depth) * k,
    length: num(s[`length${step}`], t.length) * k,
    collectors: num(s[`collectors${step}`], t.collectors) * k,
  };
}

/** How far homes are from a park, m on average as the crow flies, where nobody says otherwise: shorter where more people share it. */
export const PARK_WALK: Partial<Record<DistrictType, number>> = { suburban: 170, 'town-core': 110, 'town-business': 120, 'low-urban': 100, urban: 100, financial: 110 };
export const ANY_WALK = { min: 40, max: 1000, step: 5 };

/** A large park (the owner: two or three to a city, well apart): a sub-district with one leaves a piece this large, in ha, uncut. */
export const LARGE_PARK = 'subdistrict.large-park', LARGE_PARKS = 'site.large-parks';
export const LARGE_PARK_HA = 6;
/** Which sub-districts have the city's large parks: in town, with room to spare, well apart. Each has its own luck, so a change to one seldom moves the rest. */
export function largeParks(subs: { id: string; type: DistrictType; step: number; ha: number; at: readonly [number, number] }[], many: number, site: number, luck: (id: string) => number): Set<string> {
  const able = subs.filter(s => s.step > 0 && s.type !== 'rural' && s.type !== 'countryside' && s.ha >= 8 * LARGE_PARK_HA).map(s => ({ ...s, luck: luck(s.id) })).sort((a, b) => b.luck - a.luck || (a.id < b.id ? -1 : 1)), out: typeof able = [];
  // (as far apart as they can be, up to a quarter of the site)
  for (let far = 0.25 * site; out.length < many && far > 0.02 * site; far /= 1.5) for (const s of able) if (out.length < many && !out.includes(s) && out.every(o => Math.hypot(o.at[0] - s.at[0], o.at[1] - s.at[1]) > far)) out.push(s);
  return new Set(out.map(s => s.id));
}
