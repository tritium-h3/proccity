// Which zones can keep what a user declared on a block (2026-12-30-lots-blocks-zones-design.md): found by building on a
// usual lot of each, so there's no table to keep in step with what the lots and buildings can do.

import { derive, nodes, Refusal, type DerivationNode } from '../../levels/derive.js';
import { isRange, isSeveral } from '../../levels/decide.js';
import type { Context, Declarations, Declared, Decision, Decisions, Footprint, Given } from '../../levels/types.js';
import { buildingDecisions } from '../../levels/building.js';
import { houseDecisions } from '../../levels/house.js';
import { layoutDecisions } from '../../levels/layout.js';
import { STORY_COUNTS } from '../../levels/stories.js';
import { askedLot, lotTarget } from '../lots/rules.js';
import type { Zone } from './rules.js';
import type { DistrictType } from '../districts/rules.js';

const NOT_THEIRS = new Set(['lot.empty', 'layout.front', 'block.zone', 'building.role']);
const STRUCTURE_NAMED = new Set([...layoutDecisions, ...buildingDecisions, ...houseDecisions].map(e => e.key).filter(k => !NOT_THEIRS.has(k)));
/** What asks for something to be there. (No garage, no party walls or no shops is what any zone without them has.) */
const asks = (v: Declared) => (Array.isArray(v) ? !v.some(x => none(x)) : isRange(v) ? v.min > 0 : !none(v));
const NOTHING: ReadonlySet<Decision> = new Set<Decision>([false, 0, 'none', 'no', 'rectangle', 'yard']);
const none = (v: Decision) => NOTHING.has(v);
const EPS = 0.26; // half a step of the lengths a rule settles in half meters
const keeps = (v: Declared, x: Decision) => (!isSeveral(v) ? v === x || (typeof v === 'number' && typeof x === 'number' && Math.abs(v - x) < EPS)
  : Array.isArray(v) ? v.includes(x) : typeof x === 'number' && x >= v.min - EPS && x <= v.max + EPS);

/** The values declared on a block that its zone matters to. */
export const steering = (own: Declarations): [string, Declared][] =>
  Object.entries(own).filter(([name, v]) => STRUCTURE_NAMED.has(name) && asks(v));

/** Whether a usual lot of a zone, and the main building on it, can keep them all. */
export function zoneKeeps(zone: Zone, type: DistrictType, step: number, asked: [string, Declared][], says: (name: string) => Declared | undefined): boolean {
  const { frontage: w, depth: d } = askedLot(lotTarget(zone, step, Number(says('block.lot-size') ?? 1) || 1, type), says);
  const footprint: Footprint = [[0, 0], [0, d], [w, d], [w, 0]];
  const context: Context = { sides: (['neighbor', 'neighbor', 'neighbor', 'street-L'] as const).map(facing => ({ facing, distance: 0 })), entrances: [] };
  // A row's look is the block's to decide, where it may be a row at all.
  const wanted = asked.filter(([name]) => name !== 'building.row');
  if (wanted.length < asked.length && zone[0] !== 'H') return false;
  const given: Given = { 'district.type': type, 'subdistrict.step': step, 'block.zone': zone, 'lot.area': w * d };
  for (const [name, value] of wanted) given[name] = [{ value, by: 'user', id: name, depth: 1 }];
  const made = new Map<string, Decision[]>();
  const gather = (tree: DerivationNode) => { for (const n of nodes(tree)) for (const { name, value } of n.decided) made.set(name, [...(made.get(name) ?? []), value]); };
  try {
    const lot = derive('lot', { footprint, context, height: 200, plinth: 0, draw: false, given });
    if (lot.decisions['lot.empty'] === true) return false;
    gather(lot.tree);
    const inBuilding = wanted.some(([name]) => !made.has(name));
    const main = [...nodes(lot.tree)].find(n => n.rule === 'massing' && (n.attrs['layout.role'] ?? 'main') === 'main');
    if (inBuilding && main) {
      const counts: Decisions = Object.fromEntries(Object.entries(lot.decisions).filter(([n]) => STORY_COUNTS.has(n)));
      gather(derive('building', { footprint: [], context: { sides: [], entrances: [] }, shape: main.shape, height: main.shape.high, plinth: 0, draw: false, given: { ...given, ...counts, 'building.role': 'main' } }).tree);
    }
  } catch (e) { if (e instanceof Refusal) return false; throw e; }
  return wanted.every(([name, v]) => made.get(name)?.some(x => keeps(v, x)));
}
