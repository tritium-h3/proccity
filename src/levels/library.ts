// The library: every level by name, one grammar for every structure. A tree uses whichever levels
// its rules reach (a house never reaches a storefront). Levels are named once across the library:
// a decision's name starts with the level that uses it.

import { barrierDecisions, barrierLevels, barrierStart } from './barrier.js';
import { buildingDecisions, buildingLevels, buildingStart } from './building.js';
import { houseDecisions, houseLevels } from './house.js';
import { layoutDecisions, layoutLevels, layoutStart } from './layout.js';
import { massingDecisions, massingLevels, massingStart } from './massing.js';
import type { Entry, Level, Start } from './types.js';

function merge(...groups: Record<string, Level>[]): Record<string, Level> {
  const out: Record<string, Level> = {};
  for (const g of groups) for (const [name, level] of Object.entries(g)) {
    if (name in out || name === 'void') throw new Error(`level ${JSON.stringify(name)} is defined twice`);
    out[name] = level;
  }
  return out;
}

export const LEVELS: Record<string, Level> = merge(massingLevels, buildingLevels, houseLevels, barrierLevels, layoutLevels);

/** Every decision the library's levels make, listed beside their rules: the catalog's half below the lot
 *  (`stages/catalog.ts` adds the city's). `block.zone` is the blocks stage's. */
export const DECISIONS: Entry[] = [...layoutDecisions, ...buildingDecisions, ...houseDecisions, ...barrierDecisions, ...massingDecisions];
/** A decision's entry, for a stage that settles one of the library's (a lot left empty). */
export function decisionEntry(name: string): Entry {
  const e = DECISIONS.find(x => x.key === name);
  if (!e) throw new Error(`no decision named ${JSON.stringify(name)}`);
  return e;
}

/** Levels that never decide or refuse, nor does anything below them (they only draw): a derivation
 *  that only decides (`draw: false`) doesn't expand them. Most of a tall building's pieces are here. */
export const QUIET_LEVELS = new Set(['story', 'base', 'foundation', 'steps', 'join', 'roofing', 'airspace']);

/** The levels a structure may start from (the bench's menu), until lot layout hands them out. */
export const STARTS: Start[] = [massingStart, buildingStart, barrierStart, layoutStart];
const BY_LEVEL = new Map(STARTS.map(s => [s.level, s]));
export const startOf = (level: string): Start | undefined => BY_LEVEL.get(level);
