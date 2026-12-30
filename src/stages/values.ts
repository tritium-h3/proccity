// Values set anywhere (docs/superpowers/specs/2026-12-13-one-grammar-design.md, step 2): a user may set
// any setting on a piece at or above the level that uses it (Block size for one district), and it holds
// for every piece below. The stage panel's settings are the same values, set on the whole site.

import { levelOf } from '../levels/derive.js';
import type { Entry } from '../levels/types.js';
import type { Stage } from './types.js';

/** The city's levels, from the top: a kind of piece is at one of them, or at none (roads, water, a
 *  lot's yards), and then takes no values but its own pins. */
export const LEVEL_ORDER = ['site', 'region', 'district', 'superblock', 'subdistrict', 'block', 'lot', 'layout', 'building'] as const;
const KIND_LEVEL: Record<string, string> = {
  site: 'site', flat: 'region', slope: 'region', hills: 'region',
  district: 'district', superblock: 'superblock', subdistrict: 'subdistrict', block: 'block', lot: 'lot', building: 'building',
  arterial: 'street', collector: 'street', local: 'street',
};
export const levelOfKind = (kind: string): string | undefined => KIND_LEVEL[kind];

/** The levels beside the blocks: a street, where streets meet, and what stands along them. */
export const STREET_LEVELS: ReadonlySet<string> = new Set(['street', 'junction', 'curbside']);
/** What a street's pieces share: set on one of them, it holds for the whole street. The rest of a street's values
 *  hold on the piece they're set on. */
const SHARED: ReadonlySet<string> = new Set(['street.lanes', 'street.lane-width', 'street.median', 'street.median-width', 'curbside.power-side']);
export const isShared = (name: string) => SHARED.has(name);
/** Whether a value is a street's. */
export const isStreets = (name: string) => STREET_LEVELS.has(levelOf(name));

const rank = (level: string) => {
  const i = (LEVEL_ORDER as readonly string[]).indexOf(level);
  return i < 0 ? LEVEL_ORDER.length : i; // the levels below a building come after it
};

/** Whether a value of this setting may be set on a piece of this kind: at or above the lowest level
 *  it may be set at. The site's values are the panel's. */
export function settableOn(field: Entry, kind: string): boolean {
  const level = levelOfKind(kind);
  if (!level || level === 'site') return false;
  // a street runs between the blocks: its own values go on it or on what it runs through, and it takes no others
  const street = isStreets(field.key);
  if (level === 'street') return street;
  if (street) return rank(level) <= rank('subdistrict');
  if (field.on && level === levelOf(field.key) && !field.on.includes(kind)) return false;
  return rank(level) <= rank(field.setAt ?? levelOf(field.key));
}

/** A stage's settings, then the decisions its levels make: a user may set either. */
export const fieldsOf = (stage: Stage): Entry[] => [...stage.settings, ...(stage.decisions ?? [])];
/** Whether a name is one of a stage's decisions (as opposed to a setting). */
export const isDecision = (stage: Stage, name: string) => !!stage.decisions?.some(f => f.key === name);

/** Every setting and decision a piece of this kind may take, with the stage that uses it. */
export function settable(stages: Stage[], kind: string): { stage: Stage; field: Entry }[] {
  return stages.flatMap(stage => fieldsOf(stage).filter(f => !f.display && settableOn(f, kind)).map(field => ({ stage, field })));
}

/** Whether any stage knows a name: a setting, a decision, or a pin of its own. One it doesn't know is kept where it
 *  was declared (it may be another module's), and nothing reads it. */
export const nameKnown = (stages: Stage[], name: string): boolean =>
  !!settingNamed(stages, name) || stages.some(s => Object.values(s.overridable ?? {}).some(fs => fs.some(f => f.key === name)));

/** A setting or decision by name, and the stage that uses it (the earliest). */
export function settingNamed(stages: Stage[], name: string): { stage: Stage; index: number; field: Entry } | undefined {
  for (const [index, stage] of stages.entries()) {
    const field = fieldsOf(stage).find(f => f.key === name);
    if (field) return { stage, index, field };
  }
  return undefined;
}
