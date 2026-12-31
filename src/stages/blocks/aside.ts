// What a sub-district sets aside before its blocks take homes, shops and offices: parks, civic buildings, utilities, open space
// and farmland (docs/superpowers/specs/2026-12-31-density-and-open-land-design.md, section 5). It sees the whole of it, so parks are
// spread among the homes and a school goes on a larger road. Each block is handed what it's set aside for, and its own rule settles its zone.

import type { Point2 } from '../../doc/types.js';
import { RANGE, type DistrictType } from '../districts/rules.js';
import type { Category, Special } from './rules.js';

/** A share of the land, streets aside: where the type is at its thinnest, and at its densest. */
type Share = [number, number];
/** By district type. Banks and shores are open space beyond this, anywhere. In the countryside what's left is farmland. */
export const SHARES: Record<DistrictType, Partial<Record<Special, Share>>> = {
  countryside: { UT: [0.01, 0.01], OS: [0.4, 0.4], AG: [1, 1] },
  rural: { PK: [0.01, 0.01], CV: [0.02, 0.02], UT: [0.01, 0.01], OS: [0.15, 0.15], AG: [0.4, 0.4] },
  suburban: { PK: [0.1, 0.08], CV: [0.06, 0.06], UT: [0.01, 0.01], OS: [0.08, 0.05] },
  'town-core': { PK: [0.1, 0.08], CV: [0.08, 0.08] },
  'town-business': { PK: [0.08, 0.06], CV: [0.05, 0.05], UT: [0.03, 0.03] },
  'low-urban': { PK: [0.12, 0.08], CV: [0.06, 0.06] },
  urban: { PK: [0.12, 0.08], CV: [0.06, 0.06] },
  financial: { PK: [0.08, 0.08], CV: [0.03, 0.03] },
};
/** The largest block each may take, ha: a school doesn't need a whole field. */
const LARGEST: Record<Special, number> = { PK: 12, CV: 5, UT: 4, OS: Infinity, AG: Infinity };
/** and the smallest */
const SMALLEST: Partial<Record<Special, number>> = { CV: 0.2, UT: 0.1 };
/** How large parks come out, ha, by weight: a park over several blocks has its streets run through it. */
const PARKS: [ha: number, weight: number][] = [[0.4, 5], [1.5, 3], [4, 1.5]];
/** the share of a block's outline on water that makes it a bank */
const BANK = 0.2;

export interface Plot {
  id: string; area: number; at: Point2;
  /** m of its outline along each kind of road */
  along: Record<Category, number>;
  /** the shares of its outline on water, and on no road at all */
  water: number; open: number;
  /** how much the ground falls across it, as a grade */
  grade: number;
}

export function setAside(type: DistrictType, step: number, plots: Plot[], rng: () => number): Map<string, Special> {
  const out = new Map<string, Special>(), total = plots.reduce((t, p) => t + p.area, 0), left = new Set(plots), range = RANGE[type], lo = range.at(-1)!, hi = range[0];
  const t = hi > lo ? Math.min(1, Math.max(0, (step - lo) / (hi - lo))) : 0;
  // (left as open land by a user)
  const shares = step === 0 && type !== 'countryside' ? { OS: [1, 1] as Share } : SHARES[type];
  // drawn once for each, in order, so one's share changes nothing of another's luck
  const luck = new Map(plots.map(p => [p, [rng(), rng(), rng(), rng(), rng()]])), sizes = Array.from({ length: 64 }, () => rng()), odds = Array.from({ length: 8 }, () => rng());
  const roads = (p: Plot) => p.along.A + p.along.C + p.along.L, apart = (a: Plot, b: Plot) => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
  const take = (p: Plot, z: Special) => { left.delete(p); out.set(p.id, z); };
  const banks = plots.filter(p => p.water >= BANK);
  for (const p of banks) take(p, 'OS');
  const wanted = (z: Special) => { const s = shares[z as keyof typeof shares] as Share | undefined; return s ? (s[0] + (s[1] - s[0]) * t) * total : 0; };
  /** Takes the best blocks until the share is met: the last by chance, so that it's met on average. */
  const fill = (z: Special, want: number, chance: number, score: (p: Plot, had: Plot[]) => number, many: (p: Plot, room: number) => Plot[] = p => [p]) => {
    const had: Plot[] = [];
    while (want > 0) {
      const able = [...left].filter(p => p.area <= LARGEST[z] * 1e4 && p.area >= (SMALLEST[z] ?? 0) * 1e4 && (z !== 'UT' || p.along.A + p.along.C > 0) && (z === 'OS' || z === 'AG' || roads(p) > 0));
      if (!able.length) return;
      const best = able.map(p => ({ p, s: score(p, had) })).reduce((a, b) => (b.s > a.s ? b : a)).p;
      if (best.area > want && chance >= want / best.area) return;
      for (const p of many(best, want)) { take(p, z); had.push(p); want -= p.area; }
    }
  };
  const usual = Math.sqrt(total / (plots.length || 1)), far = (p: Plot, had: Plot[]) => (had.length ? Math.min(...had.map(h => apart(p, h))) / usual : 3);
  const center = plots.reduce((c, p): Point2 => [c[0] + (p.at[0] * p.area) / total, c[1] + (p.at[1] * p.area) / total], [0, 0] as Point2);
  // Civic buildings on the larger roads, apart from each other, on a block about the size a school or a church needs.
  fill('CV', wanted('CV'), odds[0], (p, had) => 2 * luck.get(p)![0] + (p.along.C + p.along.A > 0 ? 1.5 : 0) + Math.min(4, far(p, had)) - Math.abs(Math.log(p.area / 1.5e4)));
  fill('UT', wanted('UT'), odds[1], p => 2 * luck.get(p)![1] + p.open - p.area / 1e4);
  // Parks as far from each other as they go, the first near the middle; some over several blocks, side by side.
  const sum = PARKS.reduce((s, [, w]) => s + w, 0);
  let n = 0;
  fill('PK', wanted('PK'), odds[2], (p, had) => luck.get(p)![2] + (had.length ? Math.min(8, far(p, had)) : -apart(p, { at: center } as Plot) / usual / 2) - (p.along.A > 0 ? 0.5 : 0), (first, room) => {
    let x = sizes[n++ % sizes.length] * sum, large = PARKS[0][0];
    for (const [ha, w] of PARKS) { large = ha; if ((x -= w) < 0) break; }
    const most = Math.min(large * 1e4, room), out = [first];
    for (let size = first.area; ;) {
      const next = [...left].filter(p => !out.includes(p) && size + p.area <= most * 1.2 && out.some(o => apart(p, o) < 0.75 * (Math.sqrt(p.area) + Math.sqrt(o.area)))).sort((a, b) => apart(a, first) - apart(b, first))[0];
      if (!next) return out;
      out.push(next); size += next.area;
    }
  });
  // Open space where the land is steep or roadless, and together.
  fill('OS', wanted('OS') - banks.reduce((s, p) => s + p.area, 0), odds[3], (p, had) => luck.get(p)![3] + 10 * p.grade + 2 * p.open + ([...had, ...banks].some(h => apart(p, h) < 0.75 * (Math.sqrt(p.area) + Math.sqrt(h.area))) ? 0.5 : 0));
  fill('AG', wanted('AG'), type === 'countryside' ? 0 : odds[4], p => luck.get(p)![4] + p.open - 5 * p.grade + (p.area > 5e4 ? 0.5 : 0));
  // (the countryside is all one or the other)
  if (type === 'countryside') for (const p of [...left]) take(p, 'AG');
  return out;
}
