// How much is built on a lot (docs/superpowers/specs/2026-12-29-how-much-is-built-design.md): the share of it covered, its
// floor area, and the cars parked on it. Pure arithmetic: the layout's rule settles them.

import { isRange } from './decide.js';
import { heightName, partsFor, roofFor, STORY, type SeesDeclared, type Span, type StoryLimit, type Use } from './stories.js';
import type { Declared } from './types.js';

/** m² of a parking area a car takes, with its share of the aisle */
export const SPACE = 28;
/** m² of floor a space is for, where there's room for them all */
const FLOOR_PER_SPACE: Record<Use, number> = { shop: 25, office: 35, home: 90 };

/** Spaces a square meter of floor needs: half as many in town, where people also park on the street, and none on the lot in the
 *  densest zones. */
export const spacesPer = (zone: string, use: Use): number => (zone[0] === 'U' ? 0 : (zone[0] === 'H' ? 0.5 : 1) / FLOOR_PER_SPACE[use]);
/** m² of parking a square meter of footprint needs, for the stories over it. */
export const parkingPer = (zone: string, parts: { use: Use }[], counts: number[]): number => parts.reduce((t, p, i) => t + counts[i] * spacesPer(zone, p.use) * SPACE, 0);

/** Where cars don't fit, whether it's the building that's smaller (out of town), or the parking. */
export const buildsToPark = (zone: string): boolean => zone[0] === 'L' || zone[0] === 'M';

/** What's declared of a number, as a span; null where nothing is. */
export const spanDeclared = (d: Declared | undefined): Span | null => (typeof d === 'number' ? [d, d] : isRange(d) ? [d.min, d.max] : null);

/** The heights a building may have with its stories in some limits, from its roof up: null where none can keep to them. */
export function heightsWithin(zone: string, sees: SeesDeclared, limits: StoryLimit[]): [number, number] | null {
  const parts = partsFor(zone, sees), roof = roofFor(sees);
  const over = (counts: (p: (typeof parts)[number]) => Span): [number, number] | null => {
    let lo = Infinity, hi = -Infinity;
    const visit = (i: number, load: number[], low: number, high: number, n: number) => {
      if (limits.some((x, j) => load[j] > x.span[1] + 1e-6)) return;
      if (i === parts.length) {
        if (n && limits.every((x, j) => load[j] >= x.span[0] - 1e-6)) { lo = Math.min(lo, low); hi = Math.max(hi, high); }
        return;
      }
      const p = parts[i], [a, b] = counts(p);
      for (let c = a; c <= Math.min(b, 60); c++) {
        const next = limits.map((x, j) => load[j] + c * x.per(p.use));
        if (limits.some((x, j) => next[j] > x.span[1] + 1e-6)) break;
        visit(i + 1, next, low + c * p.h[0], high + c * p.h[1], n + c);
      }
    };
    visit(0, limits.map(() => 0), 0, 0, 0);
    return lo <= hi ? [lo + roof[0], hi + roof[1]] : null;
  };
  return over(p => p.usual) ?? over(p => p.count);
}

/** How many stories a building could have: at least and at most, by what's declared of them and how high it may be. */
export function storiesPossible(zone: string, sees: SeesDeclared, top: number): Span {
  const parts = partsFor(zone, sees), roof = roofFor(sees)[0], least = parts.reduce((t, p) => t + p.count[0], 0);
  const low = Math.min(...parts.filter(p => p.count[1]).map(p => p.h[0])), room = top - roof - parts.reduce((t, p) => t + p.count[0] * p.h[0], 0);
  return [Math.max(1, least), Math.min(parts.reduce((t, p) => t + p.count[1], 0), least + Math.max(0, Math.floor(room / low + 1e-6)))];
}
/** (a story's usual height, for how many a height usually has) */
export const usualStory = (zone: string, sees: SeesDeclared): number => { const hs = partsFor(zone, sees).map(p => { const d = sees(heightName(p.use)); return typeof d === 'number' ? d : STORY[p.use][2]; }); return hs.reduce((t, h) => t + h, 0) / hs.length; };

/** The stories by use a height usually has, for what parking a building of it needs. */
export function usualCounts(zone: string, sees: SeesDeclared, height: number): number[] {
  const parts = partsFor(zone, sees), out = parts.map(p => (p.count[1] ? Math.max(p.count[0], 1) : 0));
  let room = height - roofFor(sees)[0] - parts.reduce((t, p, i) => t + out[i] * p.h[0], 0);
  const i = parts.findLastIndex(p => p.count[1] > 0);
  if (i >= 0) { const more = Math.max(0, Math.floor(room / ((parts[i].h[0] + parts[i].h[1]) / 2) + 1e-6)); out[i] = Math.min(parts[i].count[1], out[i] + more); room = 0; }
  return out;
}
/** m² of parking a square meter of footprint needs at the very least: under the fewest stories that may be declared. */
export function leastParking(zone: string, sees: SeesDeclared): number {
  const parts = partsFor(zone, sees), sum = parkingPer(zone, parts, parts.map(p => p.count[0]));
  return parts.some(p => p.count[0]) ? sum : Math.min(...parts.filter(p => p.count[1]).map(p => spacesPer(zone, p.use) * SPACE), Infinity);
}
/** The least x between two for which f(x), which rises with it, reaches a target; the most where it never does. */
export function reaching(target: number, lo: number, hi: number, f: (x: number) => number): number {
  if (hi <= lo || f(lo) >= target) return lo;
  if (f(hi) < target) return hi;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (f(m) >= target) hi = m; else lo = m; }
  return hi;
}
/** How many cars' candidates: usually 80–120% of what the floor area needs, as far as they fit. */
export function spacesFor(want: number, cap: number, given: boolean): { min: number; max: number; step: number; usual: [number, number]; fallback: number; follows: true } {
  const max = Math.floor(cap / SPACE + 1e-6), in1 = (x: number) => Math.min(max, Math.max(1, Math.round(x)));
  return { min: 1, max, step: 1, usual: given ? [1, max] : [in1(0.8 * want), in1(1.2 * want)], fallback: in1(want), follows: true };
}
