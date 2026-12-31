// What a district may be: its types, the steps of density each covers, which terrain each may sit on, which usually
// stand side by side, and how much of a city each is at a given Growth.

import type { Candidates } from '../../levels/types.js';

export const TYPES = ['countryside', 'rural', 'suburban', 'town-core', 'town-business', 'low-urban', 'urban', 'financial'] as const;
export type DistrictType = typeof TYPES[number];
export type TerrainKind = 'flat' | 'slope' | 'hills';

export const RANK = Object.fromEntries(TYPES.map((t, i) => [t, i])) as Record<DistrictType, number>;

export const TYPE_LABEL: Record<DistrictType, string> = {
  countryside: 'Countryside', rural: 'Rural', suburban: 'Suburban', 'town-core': 'Town core',
  'town-business': 'Town business', 'low-urban': 'Low urban', urban: 'Urban', financial: 'Financial',
};

/** The steps of density a type covers, densest first. */
export const RANGE: Record<DistrictType, number[]> = {
  countryside: [0], rural: [1], suburban: [4, 3, 2], 'town-core': [5, 4], 'town-business': [6, 5],
  'low-urban': [7, 6, 5], urban: [8, 7, 6], financial: [9, 8],
};
export const DENSEST = 9;
/** the middle of its range */
export const middle = (t: DistrictType) => (RANGE[t][0] + RANGE[t].at(-1)!) / 2;
/** how many steps a density is outside a type's range */
export const outside = (t: DistrictType, step: number) => Math.max(0, step - RANGE[t][0], RANGE[t].at(-1)! - step);
export const within = (t: DistrictType, step: number) => Math.min(RANGE[t][0], Math.max(RANGE[t].at(-1)!, step));

// Which types usually stand side by side. Symmetric.
const USUAL: Record<DistrictType, DistrictType[]> = {
  countryside: ['countryside', 'rural', 'suburban'],
  rural: ['countryside', 'rural', 'suburban', 'town-core', 'town-business'],
  suburban: ['countryside', 'rural', 'suburban', 'town-core', 'town-business'],
  'town-core': ['rural', 'suburban', 'town-core', 'town-business', 'low-urban'],
  'town-business': ['rural', 'suburban', 'town-core', 'town-business', 'low-urban', 'urban'],
  'low-urban': ['town-core', 'town-business', 'low-urban', 'urban', 'financial'],
  urban: ['town-business', 'low-urban', 'urban', 'financial'],
  financial: ['low-urban', 'urban', 'financial'],
};
export const usuallyBeside = (a: DistrictType, b: DistrictType) => USUAL[a].includes(b);

const ON_SLOPE = new Set<DistrictType>(['countryside', 'rural', 'suburban', 'town-core']);
export function allowedOn(t: DistrictType, terrain: TerrainKind): boolean {
  if (terrain === 'hills') return t === 'countryside';
  return terrain === 'flat' || ON_SLOPE.has(t);
}
/** The types a district may be declared, by its terrain. */
export const typeCandidates = (terrain: TerrainKind): Candidates => ({ values: TYPES.filter(t => allowedOn(t, terrain)).map(value => ({ value })) });
/** The densest a piece of land may be. */
export const capOn = (terrain: TerrainKind) => Math.max(...TYPES.filter(t => allowedOn(t, terrain)).map(t => RANGE[t][0]));

/** How much of a city's districts each type is, against the others, at growth g (0–1). Town cores are counted by Settlements,
 *  and the main center apart. */
export function mix(g: number): Record<Exclude<DistrictType, 'town-core'>, number> {
  return { countryside: 0.15, rural: 0.17, suburban: 0.24, 'town-business': 0.05 + 0.08 * g, 'low-urban': g >= 0.1 ? 0.2 * g : 0, urban: g >= 0.2 ? 0.16 * g : 0, financial: 0 };
}
/** The share of the land downtown takes at growth g. */
export const downtownShare = (g: number) => 0.06 * g;

/** The main center's type. */
export function mainCenterType(g: number): DistrictType {
  return g >= 0.3 ? 'financial' : g >= 0.2 ? 'urban' : g >= 0.1 ? 'low-urban' : 'town-core';
}
