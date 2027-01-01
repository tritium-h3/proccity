// What a decision's information box says: what it means, what its level is (half of its name), what it can
// be, where it may be set and which stages read it. All of it comes from the catalog, in code: a saved city
// holds only names and values, and a name nothing here knows is kept, shown and never read.

import { ancestry } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode, SettingValue } from '../doc/types.js';
import { levelOf } from '../levels/decide.js';
import type { Declared, Entry } from '../levels/types.js';
import { pieceUnder } from '../pipeline/edit.js';
import { STAGES } from '../stages/index.js';
import { fieldsOf, nameKnown, settableOn } from '../stages/values.js';
import { list, valueLabel } from './tell.js';

/** What each level is: the part of a name before the dot. */
export const LEVEL_IS: Readonly<Record<string, string>> = {
  site: 'the whole piece of land',
  region: 'an area of one kind of terrain',
  district: 'a part of the city with one character',
  superblock: 'a district’s land between its arterials',
  subdistrict: 'a part of a district with one density',
  block: 'the land between streets',
  lot: 'a parcel on a block',
  layout: 'what stands on a lot, and where',
  building: 'one building, as a whole',
  stack: 'a building’s stories, one on another, sorted by use',
  house: 'a building in a house style',
  body: 'a house from its base up, roof included',
  wing: 'one arm of a house: an L or T has several, each with its own stories and roof',
  roof: 'what covers a building',
  wall: 'one side of a story',
  barrier: 'a fence or hedge along a lot line',
  massing: 'a building as a plain box',
  street: 'a street from curb to curb, and its sidewalks',
  junction: 'where streets meet',
  curbside: 'what stands along one side of a street',
};

/** Kinds of piece from the smallest up, and how each reads. */
const SMALLEST: [kind: string, reads: string][] = [
  ['building', 'a building'], ['lot', 'a lot'], ['block', 'a block'], ['subdistrict', 'a sub-district'], ['superblock', 'a superblock'], ['district', 'a district'], ['flat', 'a flat'],
];

/** what the city keeps on its site, no stage's */
const SITES: ReadonlySet<string> = new Set(['site.size', 'site.seed', 'site.familiarity']);

export interface About { means: string; level: string; can: string; set: string; read: string }

export function aboutOf(e: Entry & { default?: SettingValue }): About {
  const level = levelOf(e.key), street = settableOn(e, 'local'), at = SMALLEST.find(([kind]) => settableOn(e, kind));
  const stages = STAGES.filter(s => [...fieldsOf(s), ...Object.values(s.overridable ?? {}).flat()].some(f => f.key === e.key)).map(s => s.title);
  return {
    means: `${e.label}${e.help ? `: ${e.help}` : ''}`,
    level: `${level}: ${LEVEL_IS[level] ?? 'not described'}`,
    can: canBe(e) + (e.default !== undefined && e.default !== '' ? `; ${e.type === 'boolean' ? String(e.default) : valueLabel(e, e.default)} unless set` : ''),
    set: SITES.has(e.key) ? 'the whole city' : !stages.length ? 'nothing in a city: its rules settle it' : at || street ? `${street ? 'a street' : at![1]}, or anything it’s in` : 'the whole city',
    read: SITES.has(e.key) ? 'the site, before any stage' : list(stages, 'and') || 'the rules of a structure',
  };
}

function canBe(e: Entry): string {
  switch (e.type) {
    case 'number': return `${valueLabel(e, { min: e.min, max: e.max })}, in steps of ${e.step}`;
    case 'choice': return e.perPiece ? 'depends on the piece' : e.options.map(o => (o.label.toLowerCase() === o.value ? o.value : `${o.value} (${o.label})`)).join(', ');
    case 'boolean': return 'true or false';
    case 'text': return 'text';
  }
}

export interface Unknown { name: string; value: Declared; piece?: string }

/** What's declared on a piece (on the site, for the whole city) by names nothing here knows. */
export function unknownOn(doc: Pick<CityDoc, 'tree' | 'parameters' | 'overrides'>, node: RegionNode): Unknown[] {
  const of = (settings: Record<string, Declared>, piece?: string) => Object.entries(settings).filter(([name]) => !nameKnown(STAGES, name)).map(([name, value]): Unknown => ({ name, value, ...(piece ? { piece } : {}) }));
  if (node.kind === 'site') return of(doc.parameters);
  const on = (o: Override) => o.stage === node.stage && o.kind === node.kind && pieceUnder(doc.tree, o)?.id === node.id;
  return ancestry(doc.tree, node.id).length ? doc.overrides.filter(on).flatMap(o => of(o.settings, o.piece)) : [];
}
