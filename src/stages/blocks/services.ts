// Where the city's services go (docs/superpowers/specs/2026-12-31-places-design.md, section 1): schools, fire stations, hospitals and the
// rest, one for about so many residents each. Sub-districts must agree on it, so they're placed for the whole city: each is handed its own,
// and about where, and picks a block. How many residents one is for may be declared on any part of the city. Each place is judged by the people round it alone, so an edit moves only the services near it.

import type { Point2 } from '../../doc/types.js';
import { RANGE, type DistrictType } from '../districts/rules.js';
import type { LotUse } from '../lots/uses.js';
import type { SettingField } from '../types.js';
import { DISTRICT_ZONES, type Special } from './rules.js';

interface Rule {
  /** one for so many residents (the default) */
  per: number;
  /** m: never closer to the next than this, however many people there are, nor farther apart than this, however few. Asked for more
   *  of them than usual, they may be closer: as many times nearer as that many take */
  apart: [number, number];
  /** ha its block should be about */
  ha: number;
  zone: Special; label: string;
}
export const SERVICES = {
  school: { per: 5000, apart: [380, 2000], ha: 1.5, zone: 'CV', label: 'school' },
  worship: { per: 6000, apart: [380, 2500], ha: 0.7, zone: 'CV', label: 'place of worship' },
  'fire-station': { per: 20_000, apart: [900, 2800], ha: 0.5, zone: 'CV', label: 'fire station' },
  library: { per: 25_000, apart: [900, 4000], ha: 0.6, zone: 'CV', label: 'library' },
  hospital: { per: 100_000, apart: [1800, 6000], ha: 2, zone: 'CV', label: 'hospital' },
  cemetery: { per: 60_000, apart: [1500, 5000], ha: 2.5, zone: 'CV', label: 'cemetery' },
  substation: { per: 20_000, apart: [700, 3500], ha: 0.6, zone: 'UT', label: 'substation' },
  depot: { per: 40_000, apart: [900, 5000], ha: 1.2, zone: 'UT', label: 'depot' },
  'water-works': { per: 250_000, apart: [3000, 9000], ha: 2.5, zone: 'UT', label: 'water works' },
} satisfies Partial<Record<LotUse, Rule>>;
export type Service = keyof typeof SERVICES;
/** the largest first: they have the fewest blocks to choose from */
const ORDER = (Object.keys(SERVICES) as Service[]).sort((a, b) => SERVICES[b].per - SERVICES[a].per);

export const servicesName = (s: Service) => `subdistrict.residents-per-${s}`;
export const serviceSettings: SettingField[] = (Object.keys(SERVICES) as Service[]).map(s => ({
  key: servicesName(s), group: 'Services', label: `Residents to a ${SERVICES[s].label}`, type: 'number', min: 1000, max: 1_000_000, step: 1000, default: SERVICES[s].per,
  help: `A ${SERVICES[s].label} for about this many people, spread by where they live. Set on a district, it holds for what stands there`,
}));

/** People a hectare of blocks, roughly, where a type is at its thinnest and at its densest: as cities come out. */
const PEOPLE: Record<DistrictType, [number, number]> = {
  countryside: [0, 0], rural: [1, 1], suburban: [6, 27], 'town-core': [58, 71], 'town-business': [76, 81], 'low-urban': [125, 134], urban: [414, 700], financial: [148, 167],
};
export function peopleOn(type: DistrictType, step: number): number {
  const r = RANGE[type], lo = r.at(-1)!, hi = r[0], [a, b] = PEOPLE[type];
  return step === 0 ? 0 : a + (b - a) * (hi > lo ? Math.min(1, Math.max(0, (step - lo) / (hi - lo))) : 0.5);
}

/** A block, as the city sees it. */
export interface Place { id: string; sub: string; at: Point2; ha: number; type: DistrictType; step: number; /** on a collector or an arterial */ major: boolean; /** on a road, and not a bank */ able: boolean; awkward: number }
/** What a sub-district is to have, and about where. */
export interface Wanted { use: Service; at: Point2 }

const CELL = 250, REACH = 24; // m, and how many of them it looks round
/** Places picked in no order, none within a distance of another, come out at about this many of what each has within it. */
const PACK = 2.2;

export function planServices(places: Place[], per: (s: Service, sub: string) => number, luck: (id: string, what: string) => number): Map<string, Wanted[]> {
  const out = new Map<string, Wanted[]>(), cells = new Map<string, number>(), at = (v: number) => Math.floor(v / CELL), taken = new Set<string>();
  for (const p of places) { const k = `${at(p.at[0])},${at(p.at[1])}`; cells.set(k, (cells.get(k) ?? 0) + p.ha * peopleOn(p.type, p.step)); }
  // How many people live within each distance of a cell, a ring at a time.
  const rings: [number, number, number][] = [];
  for (let i = -REACH; i <= REACH; i++) for (let j = -REACH; j <= REACH; j++) { const r = Math.floor(Math.hypot(i, j)); if (r < REACH) rings.push([i, j, r]); }
  const within = new Map<string, number[]>(), around = (p: Point2) => {
    const [x, z] = p.map(at), k = `${x},${z}`;
    let got = within.get(k);
    if (!got) {
      got = Array<number>(REACH).fill(0);
      for (const [i, j, r] of rings) got[r] += cells.get(`${x + i},${z + j}`) ?? 0;
      for (let r = 1; r < REACH; r++) got[r] += got[r - 1];
      within.set(k, got);
    }
    return got;
  };
  /** m from one of these to the next round here: the distance within which there are people enough */
  const apart = ({ at: p, sub }: Place, s: Service) => {
    const n = per(s, sub), closer = Math.min(1, Math.sqrt(n / SERVICES[s].per)), [least, most] = SERVICES[s].apart.map(m => m * closer), want = PACK * n, sum = around(p), r = sum.findIndex(x => x >= want), had = r > 0 ? sum[r - 1] : 0;
    return Math.min(most, Math.max(least, r < 0 ? most : CELL * (Math.sqrt((r * r) + ((r + 1) ** 2 - r * r) * (want - had) / (sum[r] - had)))));
  };
  for (const s of ORDER) {
    const { ha, zone } = SERVICES[s], had: { at: Point2; r: number }[] = [];
    const fit = (p: Place) => luck(p.id, s) + (p.major ? 0.6 : 0) - 0.5 * Math.abs(Math.log(p.ha / ha)) - p.awkward;
    const may = places.filter(p => p.able && p.step > 0 && p.type !== 'countryside' && p.ha <= 6 && (zone !== 'UT' || p.major) && DISTRICT_ZONES[p.type].includes(zone)).map(p => ({ p, fit: fit(p) })).sort((a, b) => b.fit - a.fit || (a.p.id < b.p.id ? -1 : 1));
    for (const { p } of may) {
      if (taken.has(p.id)) continue;
      const r = apart(p, s);
      if (had.some(h => Math.hypot(h.at[0] - p.at[0], h.at[1] - p.at[1]) < (h.r + r) / 2)) continue;
      had.push({ at: p.at, r });
      taken.add(p.id);
      out.set(p.sub, [...(out.get(p.sub) ?? []), { use: s, at: p.at }]);
    }
  }
  return out;
}
