// What the lots of a special zone are for (docs/notes/zoningBlocks.md): a park or a plaza, a school or a cemetery, a field or a
// farmhouse. A use has grounds, which the layout stage lays out (`layout/grounds.ts`), or a building on its own grounds, which
// the grammar lays out like any other, given a few of its answers here.

import type { Candidates, Decision, Decisions, Entry } from '../../levels/types.js';
import type { Special } from '../blocks/rules.js';

export const USE = 'lot.use';

/** What a lot's use is drawn from: its size, how wide it is at its narrowest, its density step, whether it's on the water. */
export interface Site { ha: number; short: number; step: number; water: boolean }

interface UseRule {
  zone: Special; label: string;
  /** how likely it is there: 0 where it doesn't fit, though a user may still have it */
  weight(s: Site): number;
  /** what its building is given: a value, or whole numbers to draw between */
  gives?: Record<string, Decision | [number, number]>;
}
const from = (v: number, least: number) => (v >= least ? 1 : 0), upTo = (v: number, most: number) => (v <= most ? 1 : 0);

export const USES_OF = {
  park: { zone: 'PK', label: 'Park', weight: s => 3 + 2 * from(s.ha, 1) },
  plaza: { zone: 'PK', label: 'Plaza', weight: s => upTo(s.ha, 1) * Math.max(0, s.step - 4) * 0.8 },
  square: { zone: 'PK', label: 'Square', weight: s => upTo(s.ha, 1.6) * from(s.short, 30) * from(s.step, 4) * 2 },
  playground: { zone: 'PK', label: 'Playground', weight: s => upTo(s.ha, 1.5) * from(s.short, 25) * 1.5 },
  'sports-field': { zone: 'PK', label: 'Sports field', weight: s => from(s.ha, 1.2) * from(s.short, 85) * upTo(s.step, 7) * 2.5 },
  school: { zone: 'CV', label: 'School', weight: s => from(s.ha, 0.7) * 4, gives: { 'layout.fill': 'box', 'layout.building-width': [44, 60], 'layout.building-depth': [18, 26], 'layout.grounds': 'yard', 'stack.office-stories': [1, 3], 'building.style': 'brick' } },
  library: { zone: 'CV', label: 'Library', weight: s => upTo(s.ha, 1) * 1.5, gives: { 'layout.fill': 'box', 'layout.building-width': [24, 36], 'layout.building-depth': [18, 26], 'stack.office-stories': [1, 3] } },
  'fire-station': { zone: 'CV', label: 'Fire station', weight: s => upTo(s.ha, 0.8), gives: { 'layout.fill': 'box', 'layout.building-width': [20, 28], 'layout.building-depth': [18, 24], 'stack.office-stories': 2, 'building.style': 'brick' } },
  hospital: { zone: 'CV', label: 'Hospital', weight: s => from(s.ha, 0.9) * from(s.step, 4) * 1.5, gives: { 'layout.fill': 'box', 'layout.building-width': [44, 60], 'layout.building-depth': [22, 32], 'layout.grounds': 'yard', 'stack.office-stories': [4, 7], 'building.style': 'concrete' } },
  worship: { zone: 'CV', label: 'Place of worship', weight: s => upTo(s.ha, 1.5) * 2.5, gives: { 'layout.fill': 'box', 'layout.building-width': [15, 22], 'layout.building-depth': [24, 36], 'layout.grounds': 'yard', 'stack.office-stories': 2, 'building.style': 'stucco' } },
  cemetery: { zone: 'CV', label: 'Cemetery', weight: s => from(s.ha, 0.8) * upTo(s.step, 5) },
  substation: { zone: 'UT', label: 'Substation', weight: s => upTo(s.ha, 3) * 2, gives: { 'stack.office-stories': 1, 'building.style': 'concrete' } },
  'water-works': { zone: 'UT', label: 'Water works', weight: s => from(s.ha, 0.8), gives: { 'building.style': 'brick' } },
  depot: { zone: 'UT', label: 'Depot', weight: () => 1.5, gives: { 'stack.office-stories': [1, 2] } },
  woods: { zone: 'OS', label: 'Woods', weight: s => (s.step >= 5 ? 0.5 : 4) },
  meadow: { zone: 'OS', label: 'Meadow', weight: s => (s.step >= 5 ? 0.5 : 2) },
  shore: { zone: 'OS', label: 'Bank or shore', weight: s => (s.water ? 6 : 0) },
  field: { zone: 'AG', label: 'Field', weight: () => 6 },
  pasture: { zone: 'AG', label: 'Pasture', weight: () => 2.5 },
  orchard: { zone: 'AG', label: 'Orchard', weight: s => upTo(s.ha, 8) * 1.2 },
  farmhouse: { zone: 'AG', label: 'Farmhouse', weight: () => 0, gives: { 'layout.garage': 'detached' } },
} satisfies Record<string, UseRule>;
export type LotUse = keyof typeof USES_OF;
const RULES: Record<LotUse, UseRule> = USES_OF;
export const LOT_USES = Object.keys(USES_OF) as LotUse[];

export const useDecision: Entry = { key: USE, label: 'Use', type: 'choice', options: LOT_USES.map(value => ({ value, label: RULES[value].label })), help: 'What a lot in a special zone is for' };

/** Its zone's uses, by how well they fit it; or the service the city planned there (`blocks/services.ts`). */
export const useCandidates = (zone: Special, s: Site, planned?: string): Candidates => ({ values: LOT_USES.filter(u => RULES[u].zone === zone).map(value => {
  const weight = planned && RULES[planned as LotUse]?.zone === zone ? Number(value === planned) : RULES[value].weight(s);
  return { value, weight, ...(weight > 0 ? {} : { unusual: true }) };
}) });

/** Whether it has a building, which the grammar lays out: the rest are all grounds. */
export const hasBuilding = (u: unknown): boolean => typeof u === 'string' && !!RULES[u as LotUse]?.gives;

/** a building's width, at most this share of its lot's narrowest */
const WIDEST = 0.45;
/** What a use gives its lot's building, on a lot this narrow (m): what's usual for it, which anything a user declares replaces. */
export const givenBy = (u: LotUse, short: number, rng: () => number): Decisions => Object.fromEntries(Object.entries(RULES[u].gives ?? {}).map(([name, v]) =>
{
  const value = Array.isArray(v) ? v[0] + Math.floor(rng() * (v[1] - v[0] + 1)) : v;
  return [name, name === 'layout.building-width' ? Math.min(Number(value), Math.max(12, Math.floor(WIDEST * short))) : value];
}));
