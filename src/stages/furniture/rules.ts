// What stands along a street (docs/superpowers/specs/2026-12-27-streetscape-design.md, "Street furniture"):
// what each of a block side's decisions could be, by its district and the room beside the roadway. What must
// match is drawn above it: trees and lights on the district, the side power lines keep to on the route.

import type { Candidates, Entry } from '../../levels/types.js';
import type { Section } from '../streets/section.js';

const choice = (key: string, label: string, options: [string, string][], help?: string): Entry => ({ key, label, type: 'choice', options: options.map(([value, l]) => ({ value, label: l })), ...(help ? { help } : {}) });
export const CURBSIDE_DECISIONS: Entry[] = [
  { key: 'curbside.trees', label: 'Trees', type: 'boolean' },
  choice('curbside.tree-shape', 'Tree shape', [['round', 'Round'], ['cone', 'Cone'], ['column', 'Column']]),
  { key: 'curbside.tree-spacing', label: 'Tree spacing', type: 'number', min: 5, max: 60, step: 0.5, unit: 'm' },
  choice('curbside.lights', 'Street lights', [['along', 'Along the street'], ['junctions', 'At junctions'], ['none', 'None']]),
  choice('curbside.light-style', 'Light style', [['modern', 'Modern'], ['plain', 'Plain'], ['old-fashioned', 'Old-fashioned']]),
  { key: 'curbside.light-spacing', label: 'Light spacing', type: 'number', min: 10, max: 100, step: 1, unit: 'm' },
  { key: 'curbside.power-lines', label: 'Power lines', type: 'boolean', help: 'Overhead, on poles; elsewhere they run underground' },
  choice('curbside.power-side', 'Power lines’ side', [['left', 'Left'], ['right', 'Right']], 'One side for the whole street'),
];
/** drawn on the route: whether it's tree-lined, unless its district settles that */
export const TREES = 'curbside.trees';
/** How likely a street is tree-lined, by its category and the type of district it mostly runs through (the owner:
 *  mostly the boulevards, in the suburbs too; by type and region, never by name). */
const LINED: Record<string, Record<'A' | 'C' | 'L', number>> = {
  financial: { A: 1, C: 0.35, L: 0.05 },
  urban: { A: 1, C: 0.35, L: 0.05 },
  'low-urban': { A: 1, C: 0.3, L: 0.04 },
  'town-business': { A: 1, C: 0.2, L: 0.02 },
  'town-core': { A: 1, C: 0.25, L: 0.04 },
  suburban: { A: 1, C: 0.3, L: 0 },
};
export function linedCandidates(category: 'A' | 'C' | 'L', type: string): Candidates {
  const chance = LINED[type]?.[category] ?? 0;
  return { values: [{ value: true, weight: chance }, { value: false, weight: 1 - chance }] };
}
/** Whether a district's type has street trees at all. */
export const plants = (type: string) => !!(BY_TYPE[type] ?? BY_TYPE.undeveloped).trees;
/** settled on the route; the rest on the district */
export const POWER_SIDE = 'curbside.power-side';
export const DISTRICTS = CURBSIDE_DECISIONS.map(e => e.key).filter(k => k !== POWER_SIDE);

interface Look { shape: Record<string, number>; trees: [number, number] | null; lights: 'along' | 'junctions'; style: string; apart: [number, number] }
const BY_TYPE: Record<string, Look> = {
  financial: { shape: { column: 1 }, trees: [15, 18], lights: 'along', style: 'modern', apart: [28, 32] },
  urban: { shape: { round: 0.5, column: 0.5 }, trees: [15, 18], lights: 'along', style: 'modern', apart: [28, 32] },
  'low-urban': { shape: { round: 0.6, column: 0.4 }, trees: [15, 18], lights: 'along', style: 'modern', apart: [28, 32] },
  'town-business': { shape: { round: 1 }, trees: [18, 22], lights: 'along', style: 'plain', apart: [28, 32] },
  'town-core': { shape: { round: 1 }, trees: [15, 18], lights: 'along', style: 'old-fashioned', apart: [18, 22] },
  suburban: { shape: { round: 0.65, cone: 0.35 }, trees: [18, 22], lights: 'along', style: 'plain', apart: [42, 48] },
  rural: { shape: { round: 1 }, trees: null, lights: 'junctions', style: 'plain', apart: [42, 48] },
  undeveloped: { shape: { round: 1 }, trees: null, lights: 'along', style: 'plain', apart: [42, 48] },
};

const pick = (name: string, w: Record<string, number>): Candidates => {
  const e = CURBSIDE_DECISIONS.find(x => x.key === name)!;
  return { values: (e.type === 'choice' ? e.options : []).map(({ value }) => ({ value, weight: w[value] ?? 0, ...(w[value] ? {} : { unusual: true }) })) };
};
const yes = (usual: boolean): Candidates => ({ values: [true, false].map(value => (value === usual ? { value } : { value, weight: 0, unusual: true })) });

/** By the district's type, wherever there's room. */
export function curbsideCandidates(type: string, name: string): Candidates {
  const t = BY_TYPE[type] ?? BY_TYPE.undeveloped;
  switch (name) {
    case 'curbside.trees': return yes(!!t.trees);
    case 'curbside.tree-shape': return pick(name, t.shape);
    case 'curbside.tree-spacing': return { min: 5, max: 60, step: 0.5, usual: t.trees ?? [18, 22] };
    case 'curbside.lights': return pick(name, { [t.lights]: 1 });
    case 'curbside.light-style': return pick(name, { [t.style]: 1 });
    case 'curbside.light-spacing': return { min: 10, max: 100, step: 1, usual: t.apart };
    case 'curbside.power-lines': return yes(type === 'rural');
    case POWER_SIDE: return pick(name, { left: 1, right: 1 });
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

/** What a value could be on one block side: what the room allows. */
export function onSide(type: string, name: string, s: Strip | null): Candidates {
  const c = curbsideCandidates(type, name), fit = name === 'curbside.trees' ? treesFit(s) : name === 'curbside.power-lines' ? polesFit(s) : true;
  return fit || !('values' in c) ? c : { values: c.values.filter(v => v.value === false).map(({ value }) => ({ value })) };
}
