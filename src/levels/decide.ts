// The kernel (docs/superpowers/specs/2026-12-13-one-grammar-design.md): how a decision is made, for
// every level of the grammar, whichever stage runs it. A level's rule proposes candidates and never
// picks; given a name and its candidates, the value is, in order:
//
// 1. one set on the piece or above it: a rule's (made above) is used as is, and if it isn't a candidate
//    the piece refuses; a user's is used if it's a candidate, else dropped (the caller tells the user)
//    and the decision made as if it hadn't been set;
// 2. a stored one (a description being rebuilt): used if it fits, else the nearest candidate (adjusted);
// 3. a draw from the piece's own stream;
// 4. the fallback: the heaviest candidate, or the range's default.
//
// `derive` (the structures' interpreter) adds retrying on top: the value chosen here is a piece's
// first option, and a refusal below moves it through the rest (`options`).

import type { AttrValue, Candidates, Decision } from './types.js';

/** A piece couldn't be built from what it was given. */
export class Refusal extends Error {
  constructor(readonly rule: string, readonly reason: string) { super(`${rule}: ${reason}`); }
}

const NAME = /^[a-z][\w-]*\.[a-z][\w-]*$/;
export const isName = (name: string) => NAME.test(name);
/** The level a decision's name belongs to. */
export const levelOf = (name: string) => name.slice(0, name.indexOf('.'));

/** a range offers at most this many values to try */
export const RANGE_TRIES = 6;

/** Whether a value is among the candidates (a range: within it, on any value). */
export function fits(c: Candidates, v: Decision | AttrValue | undefined): boolean {
  if (v === undefined) return false;
  if ('values' in c) return c.values.some(x => x.value === v);
  return typeof v === 'number' && v >= c.min - 1e-9 && v <= c.max + 1e-9;
}

/** No candidate at all. */
export const none = (c: Candidates) => ('values' in c ? !c.values.length : c.max < c.min - 1e-9);

const byWeight = (c: { values: { value: Decision; weight?: number }[] }) =>
  [...c.values].sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1)).map(x => x.value);
const steps = (c: { min: number; max: number; step: number }) => Math.max(0, Math.floor((c.max - c.min) / c.step + 1e-9));
const onStep = (c: { min: number; step: number }, k: number) => Number((c.min + c.step * k).toFixed(6));

/** With nothing stored and nothing to draw from. */
export function fallback(c: Candidates): Decision {
  if ('values' in c) return byWeight(c)[0];
  return c.fallback !== undefined && fits(c, c.fallback) ? c.fallback : onStep(c, Math.round(steps(c) / 2));
}

/** The candidate a stored value falls back to: the nearest number, else the heaviest. */
export function nearest(c: Candidates, v: Decision | undefined): Decision {
  if ('values' in c) {
    if (typeof v === 'number' && c.values.every(x => typeof x.value === 'number'))
      return c.values.reduce((b, x) => (Math.abs(Number(x.value) - v) < Math.abs(Number(b.value) - v) ? x : b)).value;
    return byWeight(c)[0];
  }
  return typeof v === 'number' ? Math.min(c.max, Math.max(c.min, v)) : fallback(c);
}

/** A draw by the weights (a range: evenly over its steps). A candidate of weight 0 is never drawn,
 *  but may still be set. */
export function draw(c: Candidates, rng: () => number): Decision {
  if ('values' in c) {
    const total = c.values.reduce((t, x) => t + (x.weight ?? 1), 0);
    if (total <= 0) return fallback(c);
    let r = rng() * total;
    for (const x of c.values) { r -= x.weight ?? 1; if (r < 0) return x.value; }
    return c.values.at(-1)!.value;
  }
  return onStep(c, Math.floor(rng() * (steps(c) + 1)));
}

/** What to try, in order: `first`, then the other candidates (by weight, or drawn by weight
 *  without repeats; a range at a few values spread over it). */
export function options(c: Candidates, first: Decision, rng?: () => number): Decision[] {
  if ('values' in c) {
    if (c.fixed) return [first];
    const rest = c.values.filter(x => x.value !== first);
    if (!rng) return [first, ...byWeight({ values: rest })];
    const out = [first];
    while (rest.length) { const v = draw({ values: rest }, rng); out.push(v); rest.splice(rest.findIndex(x => x.value === v), 1); }
    return out;
  }
  const n = steps(c), out = [first];
  for (let i = 0; i < RANGE_TRIES - 1 && n > 0; i++) {
    const v = onStep(c, Math.round((n * (i + 0.5)) / (RANGE_TRIES - 1)));
    if (!out.includes(v)) out.push(v);
  }
  return out;
}

/** Where a value came from. */
export type Source = 'user' | 'above' | 'stored' | 'adjusted' | 'drawn' | 'fallback';

/** A value set on a piece or above it, and who set it. */
export interface Set { value: AttrValue; by: 'user' | 'rule' }

export interface Choice {
  value: Decision;
  source: Source;
  /** a user's value that wasn't a candidate: dropped, and the decision made without it */
  dropped?: AttrValue;
}

/** One decision, by the kernel's order. `rule` names the level, for a refusal. */
export function choose(rule: string, name: string, c: Candidates, how: { set?: Set; stored?: Decision; rng?: () => number }): Choice {
  let dropped: AttrValue | undefined;
  if (how.set) {
    if (fits(c, how.set.value)) return { value: how.set.value as Decision, source: how.set.by === 'user' ? 'user' : 'above' };
    if (how.set.by === 'rule') throw new Refusal(rule, `${name} was made above as ${String(how.set.value)}, which this ${rule} can't take`);
    dropped = how.set.value;
  }
  if (none(c)) throw new Refusal(rule, `nothing it can choose for ${name}`);
  const out = (value: Decision, source: Source): Choice => (dropped === undefined ? { value, source } : { value, source, dropped });
  if (how.stored !== undefined) return fits(c, how.stored) ? out(how.stored, 'stored') : out(nearest(c, how.stored), 'adjusted');
  // a fixed decision (what the piece is) is never drawn
  if (how.rng && !('fixed' in c && c.fixed)) return out(draw(c, how.rng), 'drawn');
  return out(fallback(c), 'fallback');
}

/** A piece's own stream for one decision: a hash of the seed, the piece's id and the name, so a value
 *  set on one piece never moves another's draws, nor one decision another's. */
export function pieceStream(seed: number, id: string, name = ''): () => number {
  let h = (2166136261 ^ seed) >>> 0;
  const s = `${id}|${name}`;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
