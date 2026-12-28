// The kernel (docs/superpowers/specs/2026-12-13-one-grammar-design.md): how a decision is made, for
// every level of the grammar, whichever stage runs it. A level's rule proposes candidates and never
// picks; given a name and its candidates, the value is, in order:
//
// 1. what's declared on the piece or above it (`effective`): the nearest user's, narrowed by any rule's
//    below it. An answer is used as is; a limit narrows the candidates for what follows. What isn't a
//    candidate makes the piece refuse, or, where the caller asks (a city's pieces), gives way;
// 2. a stored one (a description being rebuilt): used if it fits, else the nearest candidate (adjusted);
// 3. a draw from the piece's own stream;
// 4. the fallback: the heaviest candidate, or the range's default.
//
// `derive` (the structures' interpreter) adds retrying on top: the value chosen here is a piece's
// first option, and a refusal below moves it through the rest (`options`).

import type { AttrValue, Candidates, Decision, Declaration, Declared, Given, NumberRange } from './types.js';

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

type Values = Extract<Candidates, { values: unknown }>;
/** The candidates a rule draws and retries among: what's usual, or everything once a declaration leaves
 *  nothing usual. */
export function usualOf(c: Candidates): Candidates {
  if ('values' in c) {
    const usual = c.values.filter(x => !x.unusual);
    return usual.length === c.values.length || !usual.length ? c : { ...c, values: usual };
  }
  if (!c.usual) return c;
  const { usual: [min, max], ...rest } = c;
  return { ...rest, min, max };
}

const byWeight = (c: Values) =>
  [...c.values].sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1)).map(x => x.value);
const steps = (c: { min: number; max: number; step: number }) => Math.max(0, Math.floor((c.max - c.min) / c.step + 1e-9));
const onStep = (c: { min: number; step: number }, k: number) => Number((c.min + c.step * k).toFixed(6));
/** The nearest of a range's steps: its very end may be a rounded limit that just doesn't fit. */
export const nearestStep = (c: { min: number; max: number; step: number }, v: number): number => onStep(c, Math.min(steps(c), Math.max(0, Math.round((v - c.min) / c.step))));

/** With nothing stored and nothing to draw from. */
export function fallback(all: Candidates): Decision {
  const c = usualOf(all);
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
export function draw(all: Candidates, rng: () => number): Decision {
  const c = usualOf(all);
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
export function options(all: Candidates, first: Decision, rng?: () => number): Decision[] {
  const c = usualOf(all);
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

/** Whether a declared value is several to choose from (a range or a selection) rather than an answer. */
export const isSeveral = (v: unknown): v is Decision[] | NumberRange => typeof v === 'object' && v !== null;
export const isRange = (v: unknown): v is NumberRange => isSeveral(v) && !Array.isArray(v);
export const showDeclared = (v: Declared): string =>
  Array.isArray(v) ? v.map(showDeclared).join(' or ') : isRange(v) ? `${v.min}–${v.max}` : typeof v === 'boolean' ? (v ? 'yes' : 'no') : String(v);

/** The candidates a declared value leaves; none if it isn't among them. */
export function narrow(c: Candidates, v: Declared | AttrValue): Candidates {
  const allowed = (x: Decision) => (Array.isArray(v) ? (v as unknown[]).includes(x) : isRange(v) ? typeof x === 'number' && x >= v.min - 1e-9 && x <= v.max + 1e-9 : x === v);
  if ('values' in c) return { ...c, values: c.values.filter(x => allowed(x.value)) };
  const [lo, hi] = isRange(v) ? [v.min, v.max] : typeof v === 'number' ? [v, v] : [Infinity, -Infinity];
  const { usual, ...rest } = c, min = Math.max(c.min, lo), max = Math.min(c.max, hi);
  const u: [number, number] | undefined = usual && [Math.max(usual[0], min), Math.min(usual[1], max)];
  return { ...rest, min, max, ...(u && u[1] >= u[0] ? { usual: u } : {}) };
}

/** What holds among a piece's declarations (the most distant first): the nearest user's, since a user may
 *  replace what's above, then the rules' below it, which may only narrow it. A rule's answer that goes
 *  against a user's above it means the user's gave way there: the rule's holds. */
export function effective(chain: Declaration[]): Declaration[] {
  // (one made on a piece inside a building holds only there)
  const all = chain.some(d => d.piece) ? chain.filter(d => !d.piece) : chain;
  const at = all.findLastIndex(d => d.by === 'user');
  if (at < 0) return all;
  const [user, ...below] = all.slice(at);
  const against = below.some(r => !isSeveral(r.value) && (isSeveral(user.value) ? !(Array.isArray(user.value) ? user.value.includes(r.value as Decision) : typeof r.value === 'number' && r.value >= user.value.min && r.value <= user.value.max) : user.value !== r.value));
  return against ? below : [user, ...below];
}

/** What a piece's declarations come to together, as a rule sees them: an answer, a range or selection, or nothing. */
export function declaredAs(given: Decision | Declaration[] | undefined): Declared | undefined {
  if (given === undefined || !Array.isArray(given)) return given;
  let out: Declared | undefined;
  for (const { value } of effective(given)) {
    if (out === undefined || !isSeveral(value) || !isSeveral(out)) out = out !== undefined && !isSeveral(out) ? out : value;
    else if (isRange(out) && isRange(value)) out = { min: Math.max(out.min, value.min), max: Math.min(out.max, value.max) };
    else if (Array.isArray(out) && Array.isArray(value)) { const had: Decision[] = out; out = value.filter(v => had.includes(v)); }
  }
  return out;
}

/** The answer a piece's declarations come to, if one of them is an answer. */
export function answerOf(given: Decision | Declaration[] | undefined): Decision | undefined {
  if (given === undefined || !Array.isArray(given)) return given;
  return effective(given).findLast(d => !isSeveral(d.value))?.value as Decision | undefined;
}

/** What's given, less all that users declared of some names, or undefined if they declared none of them. */
export function withoutUsers(given: Given, names: ReadonlySet<string>): Given | undefined {
  let found = false;
  const out: Given = {};
  for (const [name, ds] of Object.entries(given)) {
    if (!Array.isArray(ds) || !names.has(name) || !ds.some(d => d.by === 'user')) { out[name] = ds; continue; }
    found = true;
    const kept = ds.filter(d => d.by !== 'user');
    if (kept.length) out[name] = kept;
  }
  return found ? out : undefined;
}

/** Where a value came from. */
export type Source = 'user' | 'above' | 'stored' | 'adjusted' | 'drawn' | 'fallback';

export interface Choice {
  value: Decision;
  source: Source;
  /** what was left to choose among */
  candidates: Candidates;
  /** the user's declaration it kept to (its answer, or a limit it drew within) */
  user?: Declaration;
  /** a user's declaration that left no candidate: the decision was made without it */
  gaveWay?: Declaration;
}

/** One decision, by the kernel's order. `rule` names the level, for a refusal. `yielding`: a user's
 *  declaration with no candidate gives way at once; otherwise the piece refuses, as for a rule's. */
export function choose(rule: string, name: string, c: Candidates, how: { declared?: Declaration[]; stored?: Decision; rng?: () => number; yielding?: boolean }): Choice {
  let left = c, answer: Declaration | undefined, user: Declaration | undefined;
  for (const d of how.declared ? effective(how.declared) : []) {
    const next = narrow(left, d.value);
    if (none(next)) {
      if (d.by === 'user' && how.yielding) return { ...choose(rule, name, c, { ...how, declared: how.declared!.filter(x => x !== d) }), gaveWay: d };
      throw new Refusal(rule, `${name} was ${d.by === 'user' ? 'declared' : 'made above'} as ${showDeclared(d.value)}, which this ${rule} can't take`);
    }
    left = next;
    if (!isSeveral(d.value)) answer = d;
    if (d.by === 'user') user = d;
  }
  if (none(left)) throw new Refusal(rule, `nothing it can choose for ${name}`);
  const out = (value: Decision, source: Source): Choice => ({ value, source, candidates: left, ...(user ? { user } : {}) });
  if (answer) return out(answer.value as Decision, answer.by === 'user' ? 'user' : 'above');
  if (how.stored !== undefined) return fits(left, how.stored) ? out(how.stored, 'stored') : out(nearest(left, how.stored), 'adjusted');
  // a fixed decision (what the piece is) is never drawn
  if (how.rng && !('fixed' in left && left.fixed)) return out(draw(left, how.rng), 'drawn');
  return out(fallback(left), 'fallback');
}

/** For a decision, those a user's value on it may override above: ones it has to be reconciled with. */
export type Linked = Record<string, readonly string[]>;

/** Builds a piece with everything users declared that reaches it, and where that's refused, without the
 *  most distant of their declarations, then the next (docs/architecture.md, "When the answers can't be
 *  built"). Once it works, those already given up are put back, the nearest first, wherever it still
 *  works, so only the ones at fault are lost. `build` throws a Refusal for what can't be built. If it's
 *  refused without any of them, they weren't the cause: its last refusal is thrown. What rules declared above a
 *  user's value, on a decision linked to it, goes first: the user overrides it. */
export function givingWay<T>(given: Given, build: (given: Given) => T, linked: Linked = {}): { built: T; gaveWay: { name: string; declaration: Declaration }[] } {
  const attempt = (g: Given): { built: T } | { refusal: Refusal } => {
    try { return { built: build(g) }; } catch (e) { if (e instanceof Refusal) return { refusal: e }; throw e; }
  };
  const first = attempt(given);
  if ('built' in first) return { built: first.built, gaveWay: [] };
  // The users' declarations in force, by distance: the fewest pieces above them, the most distant.
  const users = Object.entries(given).flatMap(([name, ds]) => (Array.isArray(ds) ? [...effective(ds).filter(d => d.by === 'user'), ...ds.filter(d => d.piece)].map(declaration => ({ name, declaration })) : []))
    .sort((a, b) => (a.declaration.depth ?? 0) - (b.declaration.depth ?? 0) || (a.declaration.at ?? '').localeCompare(b.declaration.at ?? ''));
  if (!users.length) throw first.refusal;
  const over = users.flatMap(u => (linked[u.name] ?? []).flatMap(name => {
    const ds = given[name];
    return Array.isArray(ds) ? ds.filter(d => d.by === 'rule' && (d.depth ?? 0) < (u.declaration.depth ?? 0)).map(declaration => ({ name, declaration })) : [];
  })).filter((x, i, all) => all.findIndex(y => y.declaration === x.declaration) === i).sort((a, b) => (a.declaration.depth ?? 0) - (b.declaration.depth ?? 0));
  const without = (gone: typeof users): Given => Object.fromEntries(Object.entries(given).flatMap(([name, ds]) => {
    const drop = gone.filter(g => g.name === name).map(g => g.declaration);
    if (!drop.length || !Array.isArray(ds)) return [[name, ds]];
    const kept = ds.filter(d => !drop.includes(d));
    return kept.length ? [[name, kept]] : [];
  }));
  let gone: typeof users = [], last = first.refusal, found: { built: T } | undefined;
  for (const u of [...over, ...users]) {
    gone.push(u);
    const r = attempt(without(gone));
    if ('built' in r) { found = r; break; }
    last = r.refusal;
  }
  if (!found) throw last;
  for (const u of gone.slice(0, -1).reverse()) {
    const fewer = gone.filter(g => g !== u), r = attempt(without(fewer));
    if ('built' in r) { gone = fewer; found = r; }
  }
  return { built: found.built, gaveWay: gone };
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
