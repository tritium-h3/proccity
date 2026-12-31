// A block's zone: one of its district's zones whose lots may face a road the block borders,
// picked at random weighted by the district's use frequencies. Independent per block: the owner
// prefers mixes, and commercial corridors come from the roads: a zone without homes is drawn only where a
// collector or arterial runs along the block (2026-12-30-lots-blocks-zones-design.md). A user may still declare one elsewhere.

import { RANGE, type DistrictType } from '../districts/rules.js';
import type { OutlineSide } from '../../doc/types.js';
import type { Candidates } from '../../levels/types.js';
import { BIG_LOT, minLot } from '../lots/rules.js';
import { DISTRICT_ZONES, FACES, needsOf, zoneWeight, type Category, type Developed, type Zone } from './rules.js';
import { alongOf } from './sides.js';

/** May a zone go on a block of this district facing these roads? */
export const zoneFits = (t: DistrictType, faces: Category[], z: Zone) =>
  t !== 'countryside' && DISTRICT_ZONES[t].includes(z) && FACES[z].some(c => faces.includes(c));

/** the share of a block's outline such lots need: more than its short end, or they're a few with empty land behind (43% of it) */
const LINED = 0.25;
/** Whether the roads a zone needs run along enough of a block: half the front of its smallest lot, and for small lots that
 *  face nothing else (HC) a good part of the block. */
const served = (z: Zone, step: number, along: Record<Category, number>) => {
  const needs = needsOf(z);
  if (!needs) return true;
  const run = needs.reduce((s, c) => s + along[c], 0), only = !FACES[z].includes('L') && !BIG_LOT.has(z);
  return run >= 0.5 * minLot(z, step).frontage && (!only || run >= LINED * (along.A + along.C + along.L));
};

const HEAVIER = 1.6; // × how likely the heavier of two zones of the same use is at the top of a type's range, and the lighter at the bottom
/** How much each zone's weight changes with density: among those of the same uses, the heavier is likelier the denser it is. The
 *  uses keep their balance, which is the type's alone. */
export function heavier(t: Developed, step: number, zones: Zone[]): Partial<Record<Zone, number>> {
  const range = RANGE[t], lo = range.at(-1)!, hi = range[0], tilt = hi > lo ? (2 * (Math.min(hi, Math.max(lo, step)) - lo)) / (hi - lo) - 1 : 0, out: Partial<Record<Zone, number>> = {};
  for (const uses of new Set(zones.map(z => z.slice(1)))) {
    const same = zones.filter(z => z.slice(1) === uses), by = same.map(z => HEAVIER ** (tilt * 'LHMU'.indexOf(z[0]))), mean = by.reduce((s, x) => s + x, 0) / same.length;
    same.forEach((z, i) => { out[z] = by[i] / mean; });
  }
  return out;
}

/** A block's zone candidates: its district's zones whose lots may face a road it borders, by the
 *  district's use weights. `restricted`: its roads ruled out some district zones. */
export function zoneCandidates(t: Developed, step: number, sides: OutlineSide[]): { candidates: Candidates; restricted: boolean } {
  const all = DISTRICT_ZONES[t], along = alongOf(sides), faces = (['A', 'C', 'L'] as const).filter(c => along[c] > 0);
  const here = all.filter(z => zoneFits(t, faces, z)), usual = here.filter(z => served(z, step, along)), by = heavier(t, step, usual);
  const ok = here.map(value => ({ value, weight: zoneWeight(t, value) * (by[value] ?? 1), ...(usual.includes(value) ? {} : { unusual: true }) }));
  return { candidates: { values: ok }, restricted: ok.filter(x => !x.unusual).length < all.length };
}
