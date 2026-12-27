// The density ladder: one scale of steps, 1 (sparsest) to 9 (densest), shared by every district
// type. Each type covers a few steps (its levels, level 1 the densest), and types next in rank
// overlap or touch, so a district border is a partial step. A sub-district's code is its type's
// letter and its step (F9); 0 is Undeveloped (U0). Its name is the type and a level word.
// Design: docs/superpowers/specs/2026-11-27-subdistricts-design.md

import { TYPE_LABEL, type DistrictType } from '../districts/rules.js';
import type { Developed } from '../blocks/rules.js';
import type { Candidates } from '../../levels/types.js';

export const STEPS: Record<Developed, number[]> = {
  rural: [1], suburban: [4, 3, 2], 'town-core': [5, 4], 'town-business': [6, 5],
  'low-urban': [7, 6, 5], urban: [8, 7, 6], financial: [9, 8],
};

/** The steps a sub-district may be declared: its type's, or 0, left undeveloped. */
export const stepCandidates = (t: Developed): Candidates => ({ values: [0, ...STEPS[t]].map(value => ({ value })) });

export const LETTER: Record<Developed, string> = {
  rural: 'R', suburban: 'S', 'town-core': 'T', 'town-business': 'B', 'low-urban': 'L', urban: 'U', financial: 'F',
};

const WORDS: Record<number, string[]> = { 1: [''], 2: ['High', 'Low'], 3: ['High', 'Mid', 'Low'] };

/** Chance weight of an Undeveloped sub-district, before the field and the Open land setting. */
export const OPEN: Record<Developed, number> = {
  rural: 0.5, suburban: 0.35, 'town-core': 0.15, 'town-business': 0.1, 'low-urban': 0.1, urban: 0.08, financial: 0,
};

/** A type's density in the implied field: the middle of its range. Undeveloped land is 0. */
export function nominal(t: DistrictType): number {
  if (t === 'undeveloped') return 0;
  const r = STEPS[t];
  return (r[0] + r[r.length - 1]) / 2;
}

export const codeOf = (t: Developed, step: number) => `${LETTER[t]}${step}`;

export function labelOf(t: Developed, step: number): string {
  if (step === 0) return 'Undeveloped';
  const r = STEPS[t];
  const word = WORDS[r.length][r.indexOf(step)];
  return word ? `${TYPE_LABEL[t]} ${word}` : TYPE_LABEL[t];
}

export const allowed = (t: Developed, step: number) => step === 0 || STEPS[t].includes(step);

export function clampStep(t: Developed, f: number): number {
  const r = STEPS[t];
  return Math.min(r[0], Math.max(r[r.length - 1], Math.round(f)));
}

export interface BlockSpacing { depth: number; length: number; collectors: number }

// Block depth, block length and collector spacing at each step (the owner, 2026-12-04: tight town
// cores, large suburban lots, sparse rural land). Not monotonic: town cores (steps 4–5) have the
// smallest blocks, 8–12 storefronts each; steps 7–9 keep their sizes from before (urban and
// financial weren't too dense). Suburban blocks are
// short so each holds few large lots; rural blocks are large fields with lots along their roads.
// Design: docs/superpowers/specs/2026-12-04-density-contrast-design.md
export const STEP_BLOCKS: Record<number, BlockSpacing> = {
  9: { depth: 70, length: 160, collectors: 400 },
  8: { depth: 75, length: 185, collectors: 450 },
  7: { depth: 85, length: 210, collectors: 500 },
  6: { depth: 70, length: 130, collectors: 450 },
  5: { depth: 60, length: 110, collectors: 400 },
  4: { depth: 65, length: 120, collectors: 450 },
  3: { depth: 130, length: 240, collectors: 700 },
  2: { depth: 150, length: 300, collectors: 900 },
  1: { depth: 300, length: 700, collectors: 1800 },
};

/** The blocks stage's settings that size blocks: Block size × and each step's three numbers
 *  (`depth5`, `length5`, `collectors5`), which default to `STEP_BLOCKS`. */
export type SpacingSettings = { blockSize?: number } & { [key: string]: unknown };

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Block depth, block length and collector spacing at a step: its settings (else the table) ×
 *  Block size. */
export function spacing(step: number, s: SpacingSettings = {}): BlockSpacing {
  const t = STEP_BLOCKS[Math.min(9, Math.max(1, Math.round(step)))];
  const k = num(s.blockSize, 1);
  return {
    depth: num(s[`depth${step}`], t.depth) * k,
    length: num(s[`length${step}`], t.length) * k,
    collectors: num(s[`collectors${step}`], t.collectors) * k,
  };
}
