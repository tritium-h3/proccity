// A street's cross-section (docs/superpowers/specs/2026-12-27-streetscape-design.md): what each of its
// decisions could be, from its category and the district it runs through, and the parts they come to across
// the road's width. The width is given; the parts are fitted into it and always fill it exactly.

import { Refusal } from '../../levels/decide.js';
import type { Candidates, Decisions, Entry } from '../../levels/types.js';

export type Category = 'A' | 'C' | 'L';
/** The three ways a cross-section goes: built up, houses, far rural (R1). */
type Setting = 'town' | 'suburb' | 'country';
export const settingOf = (type: string): Setting => (type === 'rural' || type === 'countryside' ? 'country' : type === 'suburban' ? 'suburb' : 'town');

export const LEAST = { lane: 2.5, sidewalk: 1.5, planting: 0.8 }; // m
/** how wide a median and a parking lane usually are, m */
export const MEDIAN = 3, PARKING: Record<Category, number> = { A: 2.2, C: 2.2, L: 2.1 };
/** beside the lanes of a road without curbs */
export const SHOULDER: Record<Category, number> = { A: 1.5, C: 1.2, L: 0 };

const choice = (key: string, label: string, options: [string, string][], help?: string): Entry => ({ key, label, type: 'choice', options: options.map(([value, l]) => ({ value, label: l })), ...(help ? { help } : {}) });
/** (`isShared`) */
const WHOLE = 'Set on any part of a street, it holds for the whole street';
export const STREET_DECISIONS: Entry[] = [
  { key: 'street.lanes', label: 'Lanes', type: 'number', min: 2, max: 6, step: 2, help: `For traffic, both ways together. ${WHOLE}` },
  { key: 'street.lane-width', label: 'Lane width', type: 'number', min: LEAST.lane, max: 4.5, step: 0.1, unit: 'm', help: `How wide each lane for traffic is. ${WHOLE}` },
  choice('street.sidewalk', 'Sidewalks', [['both', 'Both sides'], ['one', 'One side'], ['none', 'None']], 'Which sides have one. Only the sparsest rural roads go without'),
  choice('street.median', 'Median', [['none', 'None'], ['planted', 'Planted']], `What lies between the two directions. ${WHOLE}`),
  choice('street.parking', 'Parking', [['both', 'Both sides'], ['one', 'One side'], ['none', 'None']], 'Which sides have a lane of parked cars'),
  choice('street.planting', 'Planting', [['strip', 'Lawn strips'], ['none', 'None']], 'Lawn between the curb and the sidewalk'),
  { key: 'street.sidewalk-width', label: 'Sidewalk width', type: 'number', min: LEAST.sidewalk, max: 8, step: 0.1, unit: 'm', help: 'Undeclared, sidewalks without a lawn strip take all the room there is' },
  { key: 'street.planting-width', label: 'Lawn strip width', type: 'number', min: LEAST.planting, max: 8, step: 0.1, unit: 'm', help: 'Of the lawn between the curb and the sidewalk, where there is one. Undeclared, it takes what the rest leaves' },
  { key: 'street.median-width', label: 'Median width', type: 'number', min: 1, max: 8, step: 0.1, unit: 'm', help: 'Of what lies between the two directions, where there is a median' },
  { key: 'street.parking-width', label: 'Parking lane width', type: 'number', min: 1.8, max: 3, step: 0.1, unit: 'm', help: 'Of each lane of parked cars, where there is one' },
];

/** What a stretch is settled from. */
export interface Beside { category: Category; width: number; /** the district type it mostly runs through */ type: string; /** and its whole route, whose lanes never change */ routeType: string; sidewalks: boolean }

/** Weights: those left out may still be declared by a user, but are never drawn. */
const pick = (all: string[], w: Record<string, number>): Candidates => ({ values: all.map(value => ({ value, weight: w[value] ?? 0, ...(w[value] ? {} : { unusual: true }) })) });

const LANE: Record<Setting, Record<Category, [number, number]>> = {
  town: { A: [3.1, 3.3], C: [3.1, 3.3], L: [2.7, 2.9] },
  suburb: { A: [3.2, 3.4], C: [3.1, 3.3], L: [2.9, 3.1] },
  country: { A: [3.4, 3.6], C: [3.1, 3.3], L: [2.7, 2.9] },
};
const PARK: Record<Setting, Record<Category, Record<string, number>>> = {
  town: { A: { both: 0.7, one: 0.1, none: 0.2 }, C: { both: 0.7, one: 0.2, none: 0.1 }, L: { one: 0.7, none: 0.3 } },
  suburb: { A: { none: 1 }, C: { both: 0.6, one: 0.2, none: 0.2 }, L: { none: 1 } },
  country: { A: { none: 1 }, C: { none: 1 }, L: { none: 1 } },
};

export function streetCandidates(b: Beside, name: string): Candidates {
  const at = settingOf(b.type), route = settingOf(b.routeType), c = b.category;
  switch (name) {
    case 'street.lanes': {
      const usual = c === 'A' && route !== 'country' ? 4 : 2;
      return { values: [2, 4, 6].filter(n => n === 2 || n * LEAST.lane + 2 * LEAST.sidewalk <= b.width).map(value => (value === usual ? { value } : { value, weight: 0, unusual: true })) };
    }
    case 'street.lane-width': return { min: LEAST.lane, max: 4.5, step: 0.1, usual: LANE[route][c] };
    case 'street.sidewalk': return pick(['both', 'one', 'none'], b.sidewalks ? { both: 1 } : { none: 1 });
    case 'street.median': return pick(['none', 'planted'], c === 'A' && at === 'suburb' ? { planted: 0.8, none: 0.2 } : c === 'A' && at === 'town' ? { none: 0.9, planted: 0.1 } : { none: 1 });
    case 'street.parking': return pick(['both', 'one', 'none'], PARK[at][c]);
    case 'street.planting': {
      const strip = at !== 'town' ? 1 : b.type === 'town-core' && c === 'L' ? 0.7 : b.type === 'urban' || b.type === 'low-urban' ? 0.3 : 0;
      return pick(['strip', 'none'], { strip, none: 1 - strip });
    }
    case 'street.sidewalk-width': return { min: LEAST.sidewalk, max: 8, step: 0.1, usual: at === 'town' ? [1.8, 2.4] : [1.5, 2] };
    case 'street.planting-width': return { min: LEAST.planting, max: 8, step: 0.1 };
    case 'street.median-width': return { min: 1, max: 8, step: 0.1, usual: [MEDIAN, MEDIAN] };
    case 'street.parking-width': return { min: 1.8, max: 3, step: 0.1, usual: [PARKING[c], PARKING[c]] };
    default: throw new Error(`no street decision ${name}`);
  }
}

export type PartKind = 'sidewalk' | 'planting' | 'verge' | 'parking' | 'shoulder' | 'lane' | 'median';
/** A part of the width, `from` to `to` meters right of the middle (left is negative). */
export interface Part { kind: PartKind; from: number; to: number }
export interface Section { parts: Part[]; /** the roadway's edges */ left: number; right: number; curbed: boolean }

/** The parts, left to right, or a Refusal where they don't fit the width. */
export function section(category: Category, width: number, d: Decisions): Section {
  const lanes = Number(d['street.lanes']), lane = Number(d['street.lane-width']);
  const walks = d['street.sidewalk'], park = d['street.parking'], curbed = walks !== 'none';
  const parked = Number(d['street.parking-width'] ?? PARKING[category]);
  const median = d['street.median'] === 'planted' ? Number(d['street.median-width'] ?? MEDIAN) : 0, shoulder = curbed ? 0 : SHOULDER[category];
  const core: [PartKind, number][] = [
    ...(park === 'both' ? [['parking', parked] as [PartKind, number]] : []),
    ...(shoulder ? [['shoulder', shoulder] as [PartKind, number]] : []),
    ...Array.from({ length: lanes / 2 }, (): [PartKind, number] => ['lane', lane]),
    ...(median ? [['median', median] as [PartKind, number]] : []),
    ...Array.from({ length: lanes / 2 }, (): [PartKind, number] => ['lane', lane]),
    ...(shoulder ? [['shoulder', shoulder] as [PartKind, number]] : []),
    ...(park !== 'none' ? [['parking', parked] as [PartKind, number]] : []),
  ];
  const side = (width - core.reduce((t, [, w]) => t + w, 0)) / 2, EPS = 1e-9;
  if (side < -EPS) throw new Refusal('street', `the roadway is wider than the road’s ${width} m`);
  const edge = (walk: boolean): [PartKind, number][] => { // from the curb out
    if (!walk) return side > EPS ? [['verge', side]] : [];
    if (d['street.planting'] !== 'strip') {
      if (side < LEAST.sidewalk - EPS) throw new Refusal('street', `only ${side.toFixed(1)} m is left for each sidewalk`);
      return [['sidewalk', side]];
    }
    // (whichever wasn't settled is what's left)
    const w = Number(d['street.sidewalk-width'] ?? side - Number(d['street.planting-width'])), strip = side - w;
    if (strip < LEAST.planting - 0.01) throw new Refusal('street', 'no room for a lawn strip');
    return [['planting', strip], ['sidewalk', w]];
  };
  const parts: Part[] = [];
  let x = -width / 2;
  const lay = (list: [PartKind, number][]) => { for (const [kind, w] of list) { parts.push({ kind, from: x, to: x + w }); x += w; } };
  lay(edge(walks === 'both').reverse());
  const left = x;
  lay(core);
  const right = x;
  lay(edge(walks !== 'none'));
  if (parts.length) parts.at(-1)!.to = width / 2;
  return { parts, left, right, curbed };
}
