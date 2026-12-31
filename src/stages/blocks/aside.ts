// What a sub-district sets aside before its blocks take homes, shops and offices: parks, civic buildings, utilities, open space
// and farmland (docs/superpowers/specs/2026-12-31-density-and-open-land-design.md, section 5). It sees the whole of it, so parks
// can stand where they shorten the walk from home the most, and the services the city hands it (`services.ts`) where they fit. Each block is handed what it's set aside for, and its own rule settles its zone.

import type { Point2 } from '../../doc/types.js';
import { RANGE, type DistrictType } from '../districts/rules.js';
import type { Category, Special } from './rules.js';
import { SERVICES, type Service, type Wanted } from './services.js';

/** A share of the land, streets aside: where the type is at its thinnest, and at its densest. */
type Share = [number, number];
/** By district type. Banks and shores are open space beyond this, anywhere. In the countryside what's left is farmland. */
export const SHARES: Record<DistrictType, Partial<Record<Special, Share>>> = {
  countryside: { OS: [0.4, 0.4], AG: [1, 1] },
  rural: { PK: [0.01, 0.01], OS: [0.15, 0.15], AG: [0.4, 0.4] },
  suburban: { OS: [0.08, 0.05] },
  'town-core': { },
  'town-business': { },
  'low-urban': { },
  urban: { },
  financial: { },
};
/** The largest block each may take, ha. */
const LARGEST: Partial<Record<Special, number>> = { PK: 12 };
/** how much an awkward block draws parks and open space, against how far it is from the last (in blocks) */
const AWKWARD = 3;
/** and against how much a park there shortens the walk */
const AWKWARD_PARK = 2.5;
/** the most of a sub-district that parks may take, however short a walk is asked for */
const MOST_PARKS = 0.3;
/** the share of a block's outline on water that makes it a bank */
export const BANK = 0.2;

export interface Plot {
  id: string; area: number; at: Point2;
  /** m of its outline along each kind of road */
  along: Record<Category, number>;
  /** the shares of its outline on water, and on no road at all */
  water: number; open: number;
  /** how badly homes or shops would fit it: 0 for a full rectangle of some depth, up to 1 for a sliver or a point */
  awkward: number;
  /** how much the ground falls across it, as a grade */
  grade: number;
}

/** What a block is set aside for: its zone, and which service it is. */
export interface Aside { zone: Special; use?: Service | 'park' }

export function setAside(type: DistrictType, step: number, plots: Plot[], rng: () => number, { services = [], parkWalk, largePark, greens = [] }: { services?: Wanted[]; /** m, from a home to a park, on average */ parkWalk?: number; /** m² it left uncut for one */ largePark?: number; /** parks and shores round it, in sub-districts settled before */ greens?: Point2[] } = {}): Map<string, Aside> {
  const out = new Map<string, Aside>(), total = plots.reduce((t, p) => t + p.area, 0), left = new Set(plots), range = RANGE[type], lo = range.at(-1)!, hi = range[0];
  const t = hi > lo ? Math.min(1, Math.max(0, (step - lo) / (hi - lo))) : 0;
  // (left as open land by a user)
  const shares = step === 0 && type !== 'countryside' ? { OS: [1, 1] as Share } : SHARES[type];
  // drawn once for each, in order, so one's share changes nothing of another's luck
  const luck = new Map(plots.map(p => [p, [rng(), rng(), rng(), rng(), rng()]])), odds = Array.from({ length: 8 }, () => rng());
  const roads = (p: Plot) => p.along.A + p.along.C + p.along.L, apart = (a: Plot, b: Plot) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
  const take = (p: Plot, zone: Special, use?: Service | 'park') => { left.delete(p); out.set(p.id, { zone, ...(use ? { use } : {}) }); };
  // The piece left uncut for a large park, on the water or not.
  const large = largePark ? plots.filter(p => p.area >= 0.5 * largePark && roads(p) > 0).sort((a, b) => Math.abs(Math.log(a.area / largePark)) - Math.abs(Math.log(b.area / largePark)))[0] : undefined;
  if (large) take(large, 'PK', 'park');
  const banks = plots.filter(p => p !== large && p.water >= BANK);
  for (const p of banks) take(p, 'OS');
  const wanted = (z: Special) => { const s = shares[z as keyof typeof shares] as Share | undefined; return s ? (s[0] + (s[1] - s[0]) * t) * total : 0; };
  /** Takes the best blocks until the share is met: the last by chance, so that it's met on average. */
  const fill = (z: Special, want: number, chance: number, score: (p: Plot, had: Plot[]) => number) => {
    const had: Plot[] = [];
    while (want > 0) {
      const able = [...left].filter(p => p.area <= (LARGEST[z] ?? Infinity) * 1e4 && (z === 'OS' || z === 'AG' || roads(p) > 0));
      if (!able.length) return;
      const best = able.map(p => ({ p, s: score(p, had) })).reduce((a, b) => (b.s > a.s ? b : a)).p;
      if (best.area > want && chance >= want / best.area) return;
      take(best, z); had.push(best); want -= best.area;
    }
  };
  const usual = Math.sqrt(total / (plots.length || 1)), far = (p: Plot, had: Plot[]) => (had.length ? Math.min(...had.map(h => apart(p, h))) / usual : 3);
  // The services it's handed, each on a block that suits it near where the city wants it.
  for (const { use, at } of services) {
    const { zone, ha } = SERVICES[use], able = [...left].filter(p => p.area <= 6e4 && roads(p) > 0 && (zone !== 'UT' || p.along.A + p.along.C > 0));
    if (!able.length) continue;
    const suits = (p: Plot) => -Math.hypot(p.at[0] - at[0], p.at[1] - at[1]) / usual - 0.5 * Math.abs(Math.log(p.area / 1e4 / ha)) - p.awkward;
    const best = able.reduce((a, b) => (suits(b) > suits(a) ? b : a));
    take(best, zone, use);
  }
  // Parks, each a block, where they shorten the walk to one the most for their size, until it's as short as it should be.
  if (parkWalk !== undefined) {
    const from = plots.filter(p => p.water < BANK), all = from.reduce((s, p) => s + p.area, 0), near = new Map(from.map(p => [p, Math.min(1.5 * Math.sqrt(total), ...(large ? [...banks, large] : banks).map(b => apart(p, b)), ...greens.map(g => Math.hypot(p.at[0] - g[0], p.at[1] - g[1])))]));
    // (a bank or shore is as good as a park, and so is one across the border)
    const walk = () => from.reduce((s, p) => s + p.area * near.get(p)!, 0) / (all || 1);
    for (let land = 0; walk() > parkWalk && land < MOST_PARKS * total;) {
      const gain = (p: Plot) => from.reduce((s, q) => s + q.area * Math.max(0, near.get(q)! - apart(p, q)), 0) / (p.area + 5e3) * (0.85 + 0.3 * luck.get(p)![2]) * (1 + AWKWARD_PARK * p.awkward) * (p.along.A > 0 ? 0.9 : 1);
      const able = [...left].filter(p => p.area <= LARGEST.PK! * 1e4 && roads(p) > 0);
      if (!able.length) break;
      const best = able.map(p => ({ p, s: gain(p) })).reduce((a, b) => (b.s > a.s ? b : a)).p;
      take(best, 'PK'); land += best.area;
      for (const q of from) near.set(q, Math.min(near.get(q)!, apart(best, q)));
    }
  } else fill('PK', wanted('PK'), odds[2], (p, had) => luck.get(p)![2] + AWKWARD * p.awkward + Math.min(8, far(p, had)));
  // Open space where the land is steep or roadless, and together.
  fill('OS', wanted('OS') - banks.reduce((s, p) => s + p.area, 0), odds[3], (p, had) => luck.get(p)![3] + AWKWARD * p.awkward + 10 * p.grade + 2 * p.open + ([...had, ...banks].some(h => apart(p, h) < 0.75 * (Math.sqrt(p.area) + Math.sqrt(h.area))) ? 0.5 : 0));
  fill('AG', wanted('AG'), type === 'countryside' ? 0 : odds[4], p => luck.get(p)![4] + p.open - 5 * p.grade + (p.area > 5e4 ? 0.5 : 0));
  // (the countryside is all one or the other)
  if (type === 'countryside') for (const p of [...left]) take(p, 'AG');
  return out;
}
