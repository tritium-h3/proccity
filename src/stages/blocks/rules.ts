// What a block may be. Copied from the owner's notes (docs/notes/zoningBlocks.md), which are the
// source of truth: the zones, which zones each district type allows, and which road categories a
// zone's lots may face. Residential never faces an arterial: a deliberate rule, not realism.

import type { DistrictType } from '../districts/rules.js';
import { minLot } from '../lots/rules.js';

/** Homes, shops and offices: a density, then the uses. */
export const BUILT = ['LR', 'LC', 'LO', 'HR', 'HC', 'HO', 'HCR', 'HCO', 'MR', 'MC', 'MO', 'MCR', 'UR', 'UO', 'UCR', 'UCO', 'UCOR'] as const;
/** Special zones, developed and occupied but not by those: parks, civic, utilities, open space, farmland. */
export const SPECIAL = ['PK', 'CV', 'UT', 'OS', 'AG'] as const;
export const ZONES = [...BUILT, ...SPECIAL] as const;
export type Built = typeof BUILT[number];
export type Special = typeof SPECIAL[number];
export type Zone = Built | Special;
export const isSpecial = (z: unknown): z is Special => (SPECIAL as readonly unknown[]).includes(z);

/** Road categories: Arterial, Collector, Local. */
export type Category = 'A' | 'C' | 'L';

export const FACES: Record<Zone, Category[]> = {
  LR: ['L'], LC: ['L', 'C'], LO: ['L', 'C'],
  HR: ['L'], HC: ['C', 'A'], HO: ['L', 'C'], HCR: ['L', 'C'], HCO: ['L', 'C'],
  MR: ['L'], MC: ['C', 'A'], MO: ['C', 'A'], MCR: ['C'],
  UR: ['L'], UO: ['L', 'C'], UCR: ['L', 'C'], UCO: ['L', 'C'], UCOR: ['L', 'C'],
  PK: ['L', 'C', 'A'], CV: ['L', 'C', 'A'], UT: ['C', 'A'], OS: ['L', 'C', 'A'], AG: ['L', 'C', 'A'],
};
/** Zones that need no road at all. */
export const ROADLESS: ReadonlySet<Zone> = new Set<Zone>(['OS', 'AG']);

/** The roads a zone's lots may face: `FACES`. The roads its block needs somewhere along it, for one to be usual there: a zone
 *  without homes is on a collector or an arterial (the owner, 2026-12-30), and MCR on a collector, as in the notes. */
export const needsOf = (z: Zone): Category[] | null => (isSpecial(z) ? null : z === 'MCR' ? ['C'] : USES[z].includes('R') ? null : ['C', 'A']);

export const DISTRICT_ZONES: Record<DistrictType, Zone[]> = {
  countryside: ['LR', 'UT', 'OS', 'AG'],
  rural: ['LR', 'LC', 'LO', 'MC', 'MO', 'PK', 'CV', 'UT', 'OS', 'AG'],
  suburban: ['LR', 'LC', 'LO', 'PK', 'CV', 'UT', 'OS'],
  'town-core': ['LR', 'HR', 'HC', 'HO', 'HCR', 'HCO', 'PK', 'CV'],
  'town-business': ['HR', 'HC', 'HO', 'HCR', 'HCO', 'MR', 'MC', 'MO', 'MCR', 'PK', 'CV', 'UT'],
  'low-urban': ['MR', 'MC', 'MCR', 'PK', 'CV'],
  urban: ['MR', 'MC', 'MCR', 'UR', 'UCR', 'UCO', 'PK', 'CV'],
  financial: ['UO', 'UCO', 'UCOR', 'PK', 'CV'],
};
/** Those of a district's zones that are homes, shops and offices. */
export const builtIn = (t: DistrictType): Built[] => DISTRICT_ZONES[t].filter((z): z is Built => !isSpecial(z));

export type Use = 'R' | 'C' | 'O';

/** A zone's uses, read from its letters after the density (UCOR: commercial, office, residential). A special zone has none of them. */
export const USES = Object.fromEntries(ZONES.map(z => [z, isSpecial(z) ? [] : [...z.slice(1)] as Use[]])) as Record<Zone, Use[]>;

// How often each use turns up, per district type (the spec's table; the owner tunes these).
const SPARSE = { R: 6, C: 1, O: 1 }, MIXED = { R: 6, C: 2, O: 0.5 };
export const USE_WEIGHTS: Record<DistrictType, Record<Use, number>> = {
  countryside: { R: 1, C: 0, O: 0 },
  rural: SPARSE, suburban: SPARSE,
  'town-core': { R: 3, C: 3, O: 0.7 },
  'town-business': { R: 2.5, C: 1.2, O: 1.4 },
  'low-urban': MIXED, urban: MIXED,
  financial: { R: 2, C: 1, O: 2.5 },
};

/** Shops and offices gather on the larger roads, where the district isn't mostly homes: there the quiet blocks they're no
 *  longer on make it more residential (the owner, 2026-12-30: fewer of them, but not too far). */
const GATHER = 1.5;
const mostlyHomes = (t: DistrictType) => USE_WEIGHTS[t].R >= Math.max(USE_WEIGHTS[t].C, USE_WEIGHTS[t].O);

/** A mixed zone weighs the mean of its uses, so it neither dominates nor vanishes. HC doesn't gather: there was a little too
 *  much of it already (the owner). */
export function zoneWeight(t: DistrictType, z: Built): number {
  const u = USES[z], usual = u.reduce((s, x) => s + USE_WEIGHTS[t][x], 0) / u.length;
  return u.includes('R') || z === 'HC' || mostlyHomes(t) ? usual : usual * GATHER;
}

export type Family = 'sparse' | 'dense';
export const familyOf = (t: DistrictType): Family => (t === 'suburban' || t === 'rural' || t === 'countryside' ? 'sparse' : 'dense');

/** The smallest lot any of a district's zones allows at this step (area and depth): a block must
 *  hold at least one. `by`: how much larger the lots declared there are. From the lots stage's table, so the two stages agree. */
export function smallestLot(t: DistrictType, step: number, by = { frontage: 1, depth: 1 }): { area: number; depth: number } {
  const lots = builtIn(t).map(z => minLot(z, step)).map(l => ({ frontage: l.frontage * by.frontage, depth: l.depth * by.depth }));
  return { area: Math.min(...lots.map(l => l.frontage * l.depth)), depth: Math.min(...lots.map(l => l.depth)) };
}
