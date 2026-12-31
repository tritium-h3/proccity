// What stands along a street (docs/superpowers/specs/2026-12-27-streetscape-design.md, "Street furniture"):
// what each of a block side's decisions could be, by its district and the room beside the roadway. What must
// match is drawn above it: the looks of trees and lights on the district; which streets have trees, benches, trash
// cans and buses, and the side power lines keep to, on the route.

import type { Candidates, Entry } from '../../levels/types.js';
import type { Section } from '../streets/section.js';
import type { DistrictType } from '../districts/rules.js';

const choice = (key: string, label: string, options: [string, string][], help?: string): Entry => ({ key, label, type: 'choice', options: options.map(([value, l]) => ({ value, label: l })), ...(help ? { help } : {}) });
export const CURBSIDE_DECISIONS: Entry[] = [
  { key: 'curbside.trees', label: 'Trees', type: 'boolean', help: 'Whether trees line the street' },
  choice('curbside.tree-shape', 'Tree shape', [['round', 'Round'], ['cone', 'Cone'], ['column', 'Column']], 'The shape of the trees\u2019 crowns'),
  { key: 'curbside.tree-spacing', label: 'Tree spacing', type: 'number', min: 5, max: 60, step: 0.5, unit: 'm', help: 'From one tree to the next' },
  choice('curbside.lights', 'Street lights', [['along', 'Along the street'], ['junctions', 'At junctions'], ['none', 'None']], 'Where street lights stand'),
  choice('curbside.light-style', 'Light style', [['modern', 'Modern'], ['plain', 'Plain'], ['old-fashioned', 'Old-fashioned']], 'What the street lights look like'),
  { key: 'curbside.light-spacing', label: 'Light spacing', type: 'number', min: 10, max: 100, step: 1, unit: 'm', help: 'From one street light to the next, where they stand along the street' },
  { key: 'curbside.power-lines', label: 'Power lines', type: 'boolean', help: 'Overhead, on poles; elsewhere they run underground' },
  choice('curbside.power-side', 'Power lines’ side', [['left', 'Left'], ['right', 'Right']], 'One side for the whole street'),
  { key: 'curbside.hydrants', label: 'Hydrants', type: 'boolean', help: 'Low-density suburbs and rural land draw on wells' },
  { key: 'curbside.bus-shelters', label: 'Bus shelters', type: 'boolean', help: 'Whether buses stop here, with shelters to wait in' },
  { key: 'curbside.benches', label: 'Benches', type: 'boolean', help: 'Whether there are benches along the sidewalk' },
  { key: 'curbside.trash-cans', label: 'Trash cans', type: 'boolean', help: 'Whether there are trash cans along the sidewalk' },
];
export const TREES = 'curbside.trees', HYDRANTS = 'curbside.hydrants', SHELTERS = 'curbside.bus-shelters', BENCHES = 'curbside.benches', CANS = 'curbside.trash-cans';
type Chances = Record<string, Record<'A' | 'C' | 'L', number>>;
/** How likely a street is tree-lined, by its category and the type of district it mostly runs through (the owner:
 *  mostly the boulevards, in the suburbs too; by type and region, never by name). */
const LINED: Chances = {
  financial: { A: 1, C: 0.35, L: 0.05 },
  urban: { A: 1, C: 0.35, L: 0.05 },
  'low-urban': { A: 1, C: 0.3, L: 0.04 },
  'town-business': { A: 1, C: 0.2, L: 0.02 },
  'town-core': { A: 1, C: 0.25, L: 0.04 },
  suburban: { A: 1, C: 0.3, L: 0 },
};
/** What's drawn on the route, unless its district settles it: a street has it from end to end or not at all, and
 *  how likely that is. Props are few (the owner: judicious): the big streets have them, and side streets don't. */
const ALONG: Record<string, Chances> = {
  [TREES]: LINED,
  [SHELTERS]: { financial: { A: 1, C: 0.35, L: 0 }, urban: { A: 1, C: 0.35, L: 0 }, 'low-urban': { A: 1, C: 0.25, L: 0 }, 'town-business': { A: 1, C: 0.15, L: 0 } },
  [BENCHES]: { financial: { A: 0.6, C: 0.25, L: 0 }, urban: { A: 0.6, C: 0.25, L: 0 }, 'low-urban': { A: 0.5, C: 0.15, L: 0 }, 'town-core': { A: 1, C: 0.5, L: 0.05 } },
  [CANS]: { financial: { A: 1, C: 0.4, L: 0 }, urban: { A: 1, C: 0.4, L: 0 }, 'low-urban': { A: 1, C: 0.3, L: 0 }, 'town-business': { A: 1, C: 0.25, L: 0 }, 'town-core': { A: 1, C: 0.5, L: 0.05 } },
};
export const BY_STREET = Object.keys(ALONG);
export function alongCandidates(name: string, category: 'A' | 'C' | 'L', type: string): Candidates {
  const chance = ALONG[name][type]?.[category] ?? 0;
  return { values: [{ value: true, weight: chance }, { value: false, weight: 1 - chance }] };
}
/** Whether streets in a district of this type have it at all. */
export const takes = (name: string, type: string) => type in ALONG[name];
/** Whether a sub-district is on water mains, by its density step (the owner: not low-density suburbs, nor rural land). */
export const onMains = (step: number) => step >= 3;
/** settled on the route; the rest on the district */
export const POWER_SIDE = 'curbside.power-side';
export const DISTRICTS = CURBSIDE_DECISIONS.map(e => e.key).filter(k => k !== POWER_SIDE);

interface Look { shape: Record<string, number>; trees: [number, number] | null; lights: 'along' | 'junctions'; style: string; apart: [number, number] }
const BY_TYPE: Record<DistrictType, Look> = {
  financial: { shape: { column: 1 }, trees: [15, 18], lights: 'along', style: 'modern', apart: [28, 32] },
  urban: { shape: { round: 0.5, column: 0.5 }, trees: [15, 18], lights: 'along', style: 'modern', apart: [28, 32] },
  'low-urban': { shape: { round: 0.6, column: 0.4 }, trees: [15, 18], lights: 'along', style: 'modern', apart: [28, 32] },
  'town-business': { shape: { round: 1 }, trees: [18, 22], lights: 'along', style: 'plain', apart: [28, 32] },
  'town-core': { shape: { round: 1 }, trees: [15, 18], lights: 'along', style: 'old-fashioned', apart: [18, 22] },
  suburban: { shape: { round: 0.65, cone: 0.35 }, trees: [18, 22], lights: 'along', style: 'plain', apart: [42, 48] },
  rural: { shape: { round: 1 }, trees: null, lights: 'junctions', style: 'plain', apart: [42, 48] },
  countryside: { shape: { round: 1 }, trees: null, lights: 'junctions', style: 'plain', apart: [42, 48] },
};

const pick = (name: string, w: Record<string, number>): Candidates => {
  const e = CURBSIDE_DECISIONS.find(x => x.key === name)!;
  return { values: (e.type === 'choice' ? e.options : []).map(({ value }) => ({ value, weight: w[value] ?? 0, ...(w[value] ? {} : { unusual: true }) })) };
};
const yes = (usual: boolean): Candidates => ({ values: [true, false].map(value => (value === usual ? { value } : { value, weight: 0, unusual: true })) });

const pickYes = (chance: number): Candidates => ({ values: [{ value: true, weight: chance }, { value: false, weight: 1 - chance }] });

/** By the district's type, wherever there's room. */
export function curbsideCandidates(type: string, name: string): Candidates {
  const t = BY_TYPE[type as DistrictType] ?? BY_TYPE.countryside; // (a street in no one district)
  switch (name) {
    case TREES: return yes(takes(TREES, type));
    case 'curbside.tree-shape': return pick(name, t.shape);
    case 'curbside.tree-spacing': return { min: 5, max: 60, step: 0.5, usual: t.trees ?? [18, 22] };
    case 'curbside.lights': return pick(name, { [t.lights]: 1 });
    case 'curbside.light-style': return pick(name, { [t.style]: 1 });
    case 'curbside.light-spacing': return { min: 10, max: 100, step: 1, usual: t.apart };
    case 'curbside.power-lines': return yes(type === 'rural' || type === 'countryside');
    case POWER_SIDE: return pick(name, { left: 1, right: 1 });
    case HYDRANTS: return type === 'suburban' ? pickYes(0.5) : yes(type in LINED);
    case SHELTERS: case BENCHES: case CANS: return yes(takes(name, type));
    default: throw new Error(`no curbside decision ${name}`);
  }
}

export type Side = 'left' | 'right' | 'median';
/** The ground beside a roadway where things stand, from the curb (or the pavement's edge) out. */
export interface Strip { kind: 'planting' | 'verge' | 'sidewalk' | 'median'; wide: number; /** from the roadway's edge to the lots */ deep: number }

export function stripOf(x: Section, side: Side): Strip | null {
  if (side === 'median') { const m = x.parts.find(p => p.kind === 'median'); return m ? { kind: 'median', wide: m.to - m.from, deep: m.to - m.from } : null; }
  const out = x.parts.filter(p => (side === 'right' ? p.from >= x.right - 1e-6 : p.to <= x.left + 1e-6) && (p.kind === 'planting' || p.kind === 'verge' || p.kind === 'sidewalk'));
  const near = side === 'right' ? out[0] : out.at(-1);
  if (!near) return null;
  return { kind: near.kind as Strip['kind'], wide: near.to - near.from, deep: side === 'right' ? out.at(-1)!.to - near.from : near.to - out[0].from };
}

/** Whether there's room for trees (a pit leaves a sidewalk walkable) or for poles, which stand in grass. */
export const treesFit = (s: Strip | null) => !!s && (s.kind === 'sidewalk' ? s.wide >= 1.9 : s.wide >= 0.8);
export const polesFit = (s: Strip | null) => !!s && (s.kind === 'verge' || s.kind === 'planting') && s.wide >= 0.8;

/** Whether they leave room to walk past; a hydrant takes hardly any. */
export const hydrantsFit = (s: Strip | null) => !!s && s.kind !== 'median' && s.deep >= 0.8;
export const cansFit = (s: Strip | null) => !!s && (s.kind === 'sidewalk' || s.kind === 'planting') && s.deep >= 1.9;
export const benchesFit = (s: Strip | null) => cansFit(s) && s!.deep >= 2.3;
export const sheltersFit = (s: Strip | null) => cansFit(s) && s!.deep >= 2.9;
const FITS: Record<string, (s: Strip | null) => boolean> = { [TREES]: treesFit, 'curbside.power-lines': polesFit, [HYDRANTS]: hydrantsFit, [SHELTERS]: sheltersFit, [BENCHES]: benchesFit, [CANS]: cansFit };

/** What a value could be on one block side: what the room allows. */
export function onSide(type: string, name: string, s: Strip | null): Candidates {
  const c = curbsideCandidates(type, name), fit = FITS[name]?.(s) ?? true;
  return fit || !('values' in c) ? c : { values: c.values.filter(v => v.value === false).map(({ value }) => ({ value })) };
}
