// Lot sizes: a target frontage × depth by zone. The zone carries the density (the owner,
// 2026-12-04: tight town cores, large suburban lots, very large rural ones), so H, M and U lots are
// the same at any step; only the L zones grow steeply with the step, since LR turns up in town
// cores (step 5), suburbs (4–2) and rural land (1) alike. Big-lot zones (towers, strip malls,
// office parks, low-rise apartments) take a block-sized target, so most of their blocks stay one lot. All × Lot size.
// Design: docs/superpowers/specs/2026-11-27-lots-design.md,
// docs/superpowers/specs/2026-12-04-density-contrast-design.md

import { isRange } from '../../levels/decide.js';
import type { Declared } from '../../levels/types.js';
import type { Zone } from '../blocks/rules.js';
import { LOT_DEPTH, LOT_FRONTAGE } from './settings.js';
import type { DistrictType } from '../districts/rules.js';

export type Size = { frontage: number; depth: number };

// Every M and U zone (the owner, 2026-12-08): apartments, complexes and towers stand on a block-sized lot,
// like their commercial and office neighbors.
export const BIG_LOT = new Set<Zone>(['MR', 'MC', 'MO', 'MCR', 'UR', 'UO', 'UCR', 'UCO', 'UCOR']);

// LR by step; steps above 5 (no LR there) take step 5's.
const LR: Record<number, Size> = {
  5: { frontage: 15, depth: 30 },
  4: { frontage: 24, depth: 40 },
  3: { frontage: 40, depth: 60 },
  2: { frontage: 50, depth: 70 },
  1: { frontage: 90, depth: 130 },
};
// Low-density shops and offices: LR's lot, wider (room for parking).
const LOW_WIDER = 1.5;

// 8–12 storefronts on a town-core block.
const FIXED: Partial<Record<Zone, Size>> = {
  HR: { frontage: 14, depth: 30 }, HC: { frontage: 16, depth: 30 }, HO: { frontage: 16, depth: 30 }, HCR: { frontage: 16, depth: 30 }, HCO: { frontage: 16, depth: 30 },
};
// Big lots: about a dense block (another stage's settings aren't visible here).
const BIG: Size = { frontage: 160, depth: 70 };
// In urban districts big lots are square (the owner, 2026-12-08: towers on long flat lots), even if a
// block then holds a couple of them.
const SQUARE: Size = { frontage: 75, depth: 75 };
const URBAN = new Set<DistrictType>(['low-urban', 'urban', 'financial']);
// The least a block must hold of a big-lot zone: an urban-core lot, not a whole block.
const BIG_MIN: Size = { frontage: 30, depth: 30 };

function base(zone: Zone, step: number, type?: DistrictType): Size {
  if (BIG_LOT.has(zone)) return type && URBAN.has(type) ? SQUARE : BIG;
  const fixed = FIXED[zone];
  if (fixed) return fixed;
  const lr = LR[Math.min(5, Math.max(1, Math.round(step)))];
  return zone === 'LR' ? lr : { frontage: lr.frontage * LOW_WIDER, depth: lr.depth };
}

const times = (s: Size, k: number): Size => ({ frontage: s.frontage * k, depth: s.depth * k });

export const lotTarget = (zone: Zone, step: number, scale = 1, type?: DistrictType): Size => times(base(zone, step, type), scale);

/** A length as declared: itself, or as near the usual one as a range allows. */
const held = (usual: number, d: Declared | undefined) => (typeof d === 'number' ? d : isRange(d) ? Math.min(d.max, Math.max(d.min, usual)) : usual);
/** A target lot, with what's declared of its frontage and depth. */
export const askedLot = (t: Size, says: (name: string) => Declared | undefined): Size => ({ frontage: held(t.frontage, says(LOT_FRONTAGE)), depth: held(t.depth, says(LOT_DEPTH)) });

/** The smallest lot a block of this zone must hold. */
export const minLot = (zone: Zone, step: number, scale = 1): Size => times(BIG_LOT.has(zone) ? BIG_MIN : base(zone, step), scale);

/** How much larger the lots declared for an area are than its usual ones, by its small-lot zones if it has any: its blocks
 *  follow (2026-12-30-lots-blocks-zones-design.md, part 4). */
export function lotScale(zones: Zone[], type: DistrictType, step: number, size: number, says: (name: string) => Declared | undefined): Size {
  const small = zones.filter(z => !BIG_LOT.has(z)), usual = (small.length ? small : zones).map(z => lotTarget(z, step, 1, type));
  const mean = (of: (s: Size) => number, l: Size[]) => l.reduce((t, s) => t + of(s), 0) / l.length, asked = usual.map(s => askedLot(times(s, size), says));
  return { frontage: mean(s => s.frontage, asked) / mean(s => s.frontage, usual), depth: mean(s => s.depth, asked) / mean(s => s.depth, usual) };
}

/** How many lot depths from an allowed road lots reach before the rest of a block is open ground:
 *  one in rural land, so its blocks keep fields behind the roadside lots. */
export const openReach = (t: DistrictType | undefined) => (t === 'rural' ? 1 : 2);
