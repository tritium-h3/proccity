// Stories and height (docs/superpowers/specs/2026-12-28-reconciling-design.md): the parts of one sum, any of
// which may be declared. A building's height is its stories, by use and height, its roof and what airspace
// is left above it. The layout uses the sum to settle a height that holds the stories declared, and the
// building to settle the stories in it.

import { builtAs } from './density.js';
import { fits, isRange, none } from './decide.js';
import type { Candidates, Decision, Declared, RuleKit } from './types.js';

export type Use = 'shop' | 'office' | 'home';
export type Span = readonly [number, number];

/** Story heights by use, m: [least, most, fallback]. */
export const STORY: Record<Use, readonly [number, number, number]> = { shop: [4, 5, 4.5], office: [3.5, 4, 3.7], home: [2.8, 3.2, 3] };
/** A flat roof's deck and its parapet's height, m; the roof is both. */
export const DECK = 0.3, PARAPET: Span = [0.3, 1.2];
/** the most stories of shops under other uses, unless more are asked for */
const SHOPS_UNDER = 2;

/** A zone's uses from the ground up: C shops (all stories), R apartments, O offices; CR and CO shops
 *  on the ground floor then the other; COR shops, then offices, then apartments. */
export function usesOf(zone: string): Use[] {
  const u = builtAs(zone).slice(1);
  return [...(u.includes('C') ? ['shop' as const] : []), ...(u.includes('O') ? ['office' as const] : []), ...(u.includes('R') ? ['home' as const] : [])];
}

export const countName = (u: Use) => `stack.${u}-stories`;
export const heightName = (u: Use) => `stack.${u}-height`;
/** Everything a flat-roofed building's height depends on. */
export const STACK_PARTS = (['shop', 'office', 'home'] as const).flatMap(u => [countName(u), heightName(u)]);
/** How many stories: by use, and a house's (settled by its lot only where a floor area is declared). */
export const STORY_COUNTS: ReadonlySet<string> = new Set([...(['shop', 'office', 'home'] as const).map(countName), 'body.stories']);
/** What's linked to a height, whichever kind of building fills it. */
export const HEIGHT_PARTS = [...STACK_PARTS, 'body.stories', 'body.story-height'];

/** Whether a building's height or anything it adds up to is declared: then the rest follow it. */
export const followsHeight = (declared: SeesDeclared): boolean => declared('layout.height') !== undefined || declared('layout.floor-area-ratio') !== undefined || HEIGHT_PARTS.some(n => declared(n) !== undefined);

/** What a rule sees declared, by name. */
export type SeesDeclared = (name: string) => Declared | undefined;

/** The part of a span a declared number or range leaves, or all of it if that's none (the decision itself
 *  then refuses what's declared). */
export function spanOf([lo, hi]: readonly number[], d: Declared | undefined): [number, number] {
  const [a, b] = typeof d === 'number' ? [d, d] : isRange(d) ? [d.min, d.max] : [lo, hi];
  return Math.max(a, lo) <= Math.min(b, hi) + 1e-9 ? [Math.max(a, lo), Math.min(b, hi)] : [lo, hi];
}

/** What the other parts of a sum leave for one of them, where the total may be anything in `total`. */
export function leftOf(total: Span, others: Span[]): [number, number] {
  return [total[0] - others.reduce((t, x) => t + x[1], 0), total[1] - others.reduce((t, x) => t + x[0], 0)];
}

const times = (n: Span, h: Span): [number, number] => [n[0] ? n[0] * h[0] : 0, n[1] ? n[1] * h[1] : 0];

/** One use's part of the sum before it's settled: `usual`, how many stories it takes when nothing's said. */
interface Part { use: Use; h: [number, number]; said: boolean; count: [number, number]; usual: [number, number] }

/** A limit on a building's stories together: how much of it each use's story takes. `firm`: nothing past it can be built; else
 *  it's only unusual. */
export interface StoryLimit { per(use: Use): number; span: Span; firm: boolean }

export function partsFor(zone: string, declared: SeesDeclared): Part[] {
  const uses = usesOf(zone);
  return uses.map(use => {
    const d = declared(countName(use)), said = d !== undefined, count = spanOf([0, Infinity], d);
    const usual: [number, number] = use === 'shop' && uses.length > 1 ? [1, SHOPS_UNDER] : [1, Infinity];
    return { use, h: spanOf(STORY[use], declared(heightName(use))), said, count, usual: said ? count : usual };
  });
}
export const roofFor = (declared: SeesDeclared): [number, number] => spanOf(PARAPET, declared('roof.parapet')).map(p => DECK + p) as [number, number];

/** How many stories a use may take in `room`, given what's settled below it and what's still to come above:
 *  any that fit are possible; usual are those from which the stories can still reach the roof, in the
 *  numbers its use takes. Where none do, the fullest. */
export function countCandidates(p: Part, room: number, roof: Span, settled: { n: number; span: Span; loads?: number[] }, later: Part[], limits: StoryLimit[] = []): Candidates {
  const within = (n: number, x: StoryLimit, i: number) => {
    const load = (settled.loads?.[i] ?? 0) + n * x.per(p.use), rest = (k: 0 | 1) => later.reduce((t, q) => t + (q.count[k] ? q.count[k] * x.per(q.use) : 0), 0);
    // (and those still needed to reach its least have the height for it)
    const short = x.span[0] - load, open = later.filter(q => q.count[1] > 0);
    const tall = short > 1e-6 && open.length ? Math.min(...open.map(q => Math.ceil(short / x.per(q.use) - 1e-6) * q.h[0])) : 0;
    return load + rest(0) <= x.span[1] + 1e-6 && load + rest(1) >= x.span[0] - 1e-6 && settled.span[0] + n * p.h[0] + tall <= room - roof[0] + 1e-6;
  };
  const most = leftOf([room, room - roof[0]], [settled.span, ...later.map(x => times(x.count, x.h))])[1];
  const ns = Array.from({ length: Math.max(0, Math.min(99, Math.floor(most / p.h[0] + 1e-6)) + 1) }, (_, n) => n)
    .filter(n => n > 0 || settled.n > 0 || later.some(x => x.count[1] > 0))
    .filter(n => limits.every((x, i) => !x.firm || within(n, x, i)));
  // (what's declared narrows these when it's decided)
  const held = ns.filter(n => n >= p.count[0] && n <= p.count[1]), eased = held.filter(n => limits.every((x, i) => within(n, x, i)));
  // (past what the rest can go with, only where nothing else is possible: then the least)
  const allowed = eased.some(n => n > 0) ? eased : held.length && eased.length < held.length ? held.filter(n => n > 0).slice(0, 1) : held, some = allowed.filter(n => n > 0);
  const roomy = some.filter(n => settled.span[0] + n * p.h[0] + later.reduce((t, x) => t + times(x.usual, x.h)[0], 0) + roof[0] <= room + 1e-6);
  const reach = (n: number, usual: boolean) => settled.span[1] + n * p.h[1] + later.reduce((t, x) => t + times(usual ? x.usual : x.count, x.h)[1], 0) + roof[1] >= room - 1e-6;
  const filling = roomy.filter(n => reach(n, true)), usual = filling.filter(n => n >= p.usual[0] && n <= p.usual[1]);
  const draw = new Set(usual.length ? usual : filling.length ? filling.slice(0, 1) : (roomy.length ? roomy : some.length ? some : allowed).slice(-1));
  // one story of shops under the rest is commoner than two
  const weight = (n: number) => (p.use === 'shop' && later.length ? (n === 1 ? 4 : 1) : 1);
  return { values: ns.map(value => (draw.has(value) ? { value, weight: weight(value) } : { value, unusual: true })) };
}

/** Settles how many stories each of a zone's uses takes in `room`, from the ground up: enough to fill it, where they may. The lot
 *  does it, since its parking and its buildings must agree; a building handed its stories only checks them. */
export function settleStories(k: RuleKit, zone: string, room: number, limits: StoryLimit[] = []): { parts: Part[]; counts: number[] } {
  const roof = roofFor(k.declared), parts = partsFor(zone, k.declared), counts: number[] = [], follows = followsHeight(k.declared);
  let settled = { n: 0, span: [0, 0] as [number, number], loads: limits.map(() => 0) };
  parts.forEach((p, i) => {
    const c = countCandidates(p, room, roof, settled, parts.slice(i + 1), limits);
    if (none(c)) k.refuse(`no room for a story in ${room.toFixed(1)} m`);
    const n = Number(k.decide(countName(p.use), { ...c, follows }));
    counts.push(n);
    settled = { n: settled.n + n, span: [settled.span[0] + n * p.h[0], settled.span[1] + n * p.h[1]], loads: settled.loads.map((x, j) => x + n * limits[j].per(p.use)) };
  });
  return { parts, counts };
}

const onGrid = (lo: number, hi: number, step: number): [number, number] => [Math.ceil(lo / step - 1e-6) * step, Math.floor(hi / step + 1e-6) * step].map(x => Number(x.toFixed(6))) as [number, number];

/** A story height for `n` stories: any that fits is possible, and usual are those that bring the building up to
 *  its roof; as near as it can where none does. `others`: the rest of the walls. */
export function heightCandidates(use: Use, h: Span, n: number, walls: Span, others: Span[]): Candidates {
  const [lo, hi] = leftOf(walls, others).map(x => x / n), top = Math.min(STORY[use][1], hi);
  const a = Math.min(Math.max(h[0], lo), h[1]), b = Math.max(Math.min(h[1], hi), Math.min(h[0], top));
  // many stories need finer steps to meet the roof
  let step = 0.1, usual = onGrid(a, b, step);
  if (usual[0] > usual[1] || n * step > walls[1] - walls[0]) { step = 0.01; usual = onGrid(a, b, step); }
  if (usual[0] > usual[1]) usual = [usual[1], usual[1]];
  return { min: STORY[use][0], max: Math.max(STORY[use][0], Number(top.toFixed(6))), step, fallback: STORY[use][2], usual };
}

/** What a height must be for the stories in it. `least`: what holds those declared, and one at least, with a roof.
 *  `fills`: the span they fill together with what isn't declared; null where nothing about them is. `houses`: they're houses, with a
 *  roof of about `roof` over them. */
export function heightNeeds(zone: string, declared: SeesDeclared, houses?: { roof: number }): { least: number; fills: [number, number] | null } | null {
  if (houses) {
    const n = declared('body.stories'), h = declared('body.story-height');
    if (n === undefined) return null;
    const ns = spanOf([1, 3], n), hs = spanOf([2.6, 3.6], h), least = ns[0] * hs[0] + houses.roof;
    return { least, fills: [least, ns[1] * hs[1] + houses.roof + 1] };
  }
  const parts = partsFor(zone, declared), roof = roofFor(declared), sum = (of: (p: Part) => Span, i: 0 | 1) => parts.reduce((t, p) => t + times(of(p), p.h)[i], 0) + roof[i];
  const one = parts.some(p => p.count[0]) ? 0 : Math.min(...parts.filter(p => p.count[1]).map(p => p.h[0]));
  return {
    least: sum(p => p.count, 0) + (Number.isFinite(one) ? one : 0),
    fills: STACK_PARTS.some(name => declared(name) !== undefined) ? [sum(p => p.usual, 0), sum(p => p.usual, 1)] : null,
  };
}

/** A height's candidates, for the stories in it: high enough for them, and where some are declared usually one they fill, in
 *  the usual range if it can be, else at the comfortable end of theirs. */
export function withStories(c: Candidates, needs: ReturnType<typeof heightNeeds>): Candidates {
  if (!needs || 'values' in c) return c;
  const up = (x: number) => Math.ceil(x / c.step - 1e-6) * c.step, down = (x: number) => Math.floor(x / c.step + 1e-6) * c.step;
  const min = Math.max(c.min, up(needs.least)), [lo, hi] = c.usual ?? [c.min, c.max];
  // with nothing declared it's the usual one, but never too low for a story
  if (!needs.fills) return min === c.min ? c : { ...c, min, usual: [Math.max(lo, min), Math.max(hi, min)], ...(c.fallback === undefined ? {} : { fallback: Math.max(c.fallback, min) }) };
  const least = Math.max(min, up(needs.fills[0])), most = Math.min(c.max, Math.max(least, down(needs.fills[1])));
  const usual: [number, number] = Math.max(lo, least) <= Math.min(hi, most) ? [Math.max(lo, least), Math.min(hi, most)] : hi < least ? [least, Math.min(most, Math.max(least, down(least * 1.15)))] : [most, most];
  return { ...c, min, usual, follows: true };
}

/** A height's candidates, for stories that take a height in `span`: at least its least, and usually no more than they fill. */
export function heightIn(c: Candidates, [lo, hi]: Span): Candidates {
  if ('values' in c) return c;
  const up = (x: number) => Math.ceil(x / c.step - 1e-6) * c.step, down = (x: number) => Math.floor(x / c.step + 1e-6) * c.step;
  const min = Math.max(c.min, up(lo)), most = Math.max(min, Math.min(c.max, down(hi))), [a, b] = c.usual ?? [c.min, c.max];
  const usual: [number, number] = Math.max(a, min) <= Math.min(b, most) ? [Math.max(a, min), Math.min(b, most)] : b < min ? [min, Math.min(most, Math.max(min, down(min * 1.15)))] : [Math.max(min, up(most * 0.87)), most];
  return { ...c, min, usual, ...(c.fallback === undefined ? {} : { fallback: Math.min(usual[1], Math.max(usual[0], c.fallback)) }) };
}

/** Whether a declared value (or none) goes with what an answer to a linked decision allows: one row of a table. */
export function goesWith(allowed: readonly Decision[] | { min: number; max: number }, d: Declared | undefined): boolean {
  if (d === undefined) return true;
  if (!('min' in allowed)) return allowed.some(v => (Array.isArray(d) ? d.includes(v) : isRange(d) ? typeof v === 'number' && v >= d.min - 1e-9 && v <= d.max + 1e-9 : v === d));
  return isRange(d) ? d.max >= allowed.min - 1e-9 && d.min <= allowed.max + 1e-9 : fits({ ...allowed, step: 1 }, d as Decision);
}
