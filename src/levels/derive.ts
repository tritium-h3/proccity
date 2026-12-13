// The interpreter: expands levels from a starting one, on the whole volume, until only terminals
// remain (docs/superpowers/specs/2026-12-06-levels-design.md). It makes the rules' decisions (made
// above, else stored, else drawn, else the fallback), retries a piece's decisions when a piece below
// refuses, keeps the derivation (which level made which shape, what it decided, the triangles each
// terminal drew) for the bench and the tests, and compacts what's drawn.

import { isLevel } from './city.js';
import { compact } from './compact.js';
import { LEVELS, QUIET_LEVELS } from './library.js';
import { ModelBuilder, toModel } from './mesh.js';
import { isEmpty, startShape } from './shape.js';
import type { AttrValue, Attrs, BuildInput, Candidates, Decision, Decisions, Level, Model, Shape } from './types.js';

/** A decision as a piece made it: what it could have been, whether a stored value had to be
 *  replaced because it no longer fit, and whether it was made above (and only checked here). */
export interface Decided {
  name: string;
  value: Decision;
  candidates: Candidates;
  adjusted: boolean;
  above: boolean;
}

export interface DerivationNode {
  /** the level that divided (or drew) this piece */
  rule: string;
  shape: Shape;
  /** the attributes its parent set on it, and its own decisions (the rest it inherits) */
  attrs: Attrs;
  decided: Decided[];
  children: DerivationNode[];
  parent: DerivationNode | null;
  /** the triangles this terminal drew: [first, end) */
  tris: [number, number];
  /** how many times its decisions were tried (1: the first worked) */
  attempts: number;
}

/** The empty piece. */
export const VOID = 'void';
const MAX_NODES = 100_000;
/** a piece tries at most this many configurations of its decisions */
export const MAX_ATTEMPTS = 12;
/** a range offers at most this many values to try */
const RANGE_TRIES = 6;
/** shapes expanded in all, retries included, before the derivation gives up */
const MAX_WORK = 400_000;

/** A piece couldn't be built from what it was given. */
export class Refusal extends Error {
  constructor(readonly rule: string, readonly reason: string) { super(`${rule}: ${reason}`); }
}

const NAME = /^[a-z][\w-]*\.[a-z][\w-]*$/;
export const isName = (name: string) => NAME.test(name);
/** The level a decision's name belongs to. */
export const levelOf = (name: string) => name.slice(0, name.indexOf('.'));

/** Whether a value is among the candidates (a range: within it). */
export function fits(c: Candidates, v: Decision | AttrValue | undefined): boolean {
  if (v === undefined) return false;
  if ('values' in c) return c.values.some(x => x.value === v);
  return typeof v === 'number' && v >= c.min - 1e-9 && v <= c.max + 1e-9;
}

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

/** A draw by the weights (a range: evenly over its steps). */
export function draw(c: Candidates, rng: () => number): Decision {
  if ('values' in c) {
    const total = c.values.reduce((t, x) => t + (x.weight ?? 1), 0);
    let r = rng() * total;
    for (const x of c.values) { r -= x.weight ?? 1; if (r < 0) return x.value; }
    return c.values.at(-1)!.value;
  }
  return onStep(c, Math.floor(rng() * (steps(c) + 1)));
}

/** What to try, in order: `first`, then the other candidates (by weight, or drawn by weight
 *  without repeats; a range at a few values spread over it). */
function order(c: Candidates, first: Decision, rng?: () => number): Decision[] {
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

const none = (c: Candidates) => ('values' in c ? !c.values.length : c.max < c.min - 1e-9);

/** The next configuration: the first decision moves fastest (the most general is tried first). */
function advance(picks: number[], counts: number[]): boolean {
  picks.length = counts.length;
  for (let i = 0; i < counts.length; i++) {
    if ((picks[i] ?? 0) + 1 < counts[i]) { picks[i] = (picks[i] ?? 0) + 1; for (let j = 0; j < i; j++) picks[j] = 0; return true; }
  }
  return false;
}

export interface Derivation {
  /** what to draw: `raw` with its hidden faces dropped and its flat runs merged */
  model: Model;
  /** every terminal's closed pieces as drawn, which the tree's triangle ranges index */
  raw: Model;
  tree: DerivationNode;
  /** the decisions made, by name: what a description stores (not those made above, which their
   *  makers store) */
  decisions: Decisions;
}

/** Derives a structure from its starting level and top-level context. Throws a Refusal if no
 *  configuration of decisions works. */
export function derive(start: string, input: BuildInput, levels: Record<string, Level> = LEVELS): Derivation {
  const m = input.draw === false ? new NullBuilder() : new ModelBuilder(), stored = input.decisions ?? {};
  let made: Decisions = {}, count = 0, work = 0;
  const shape0 = input.shape ? heights(input.shape, -input.plinth, input.height) : startShape(input.footprint, input.context, -input.plinth, input.height);

  const expand = (rule: string, shape: Shape, attrs: Attrs, parent: DerivationNode | null): DerivationNode => {
    const node: DerivationNode = { rule, shape, attrs: { ...attrs }, decided: [], children: [], parent, tris: [m.triangles, m.triangles], attempts: 0 };
    if (++count > MAX_NODES) throw new Error(`derivation over ${MAX_NODES} shapes`);
    if (++work > MAX_WORK) throw new Refusal(rule, `gave up after trying ${MAX_WORK} shapes`);
    if (rule === VOID || (input.draw === false && QUIET_LEVELS.has(rule))) return node;
    const level = levels[rule];
    if (!level) throw new Error(`no level ${JSON.stringify(rule)}`);
    // The configuration being tried: an index into each decision's options, in the order made.
    const picks: number[] = [], counts: number[] = [], options = new Map<string, Decision[]>();
    for (;;) {
      const before = { made, mark: m.mark(), count };
      node.attempts++;
      node.attrs = { ...attrs }; node.decided = []; node.children = [];
      let calls = 0;
      const pending: [string, Shape, Attrs][] = [];
      const refuse = (reason: string): never => { throw new Refusal(rule, reason); };
      const decide = (name: string, c: Candidates): Decision => {
        if (!isName(name) || !isLevel(levelOf(name), levels)) throw new Error(`${rule}: a decision is named level.value, for a known level: ${JSON.stringify(name)}`);
        // Made above: it holds, and this piece can only check it.
        const above = parent ? attrOf(parent, name) : undefined, given = name in attrs ? attrs[name] : above;
        if (given !== undefined) {
          if (!fits(c, given)) refuse(`${name} was made above as ${String(given)}, which this ${rule} can't take`);
          node.attrs[name] = given;
          node.decided.push({ name, value: given as Decision, candidates: c, adjusted: false, above: true });
          return given as Decision;
        }
        if (none(c)) refuse(`nothing it can choose for ${name}`);
        // Its first option: the value already made by a piece of this level, else the stored one
        // (the nearest candidate if it no longer fits), else drawn, else the fallback.
        // The options are worked out once per decision and candidates, so a retry walks one list.
        const have = name in made ? made[name] : stored[name];
        const i = calls++, key = `${i}|${name}|${JSON.stringify(c)}|${String(have)}`;
        if (!options.has(key)) {
          // a fixed decision (what the piece is) is never drawn
          const first = have !== undefined ? (fits(c, have) ? have : nearest(c, have)) : input.rng && !('fixed' in c && c.fixed) ? draw(c, input.rng) : fallback(c);
          options.set(key, order(c, first, input.rng));
        }
        const opts = options.get(key)!, k = Math.min(picks[i] ?? 0, opts.length - 1), value = opts[k];
        counts[i] = opts.length;
        if (!(name in made)) made = { ...made, [name]: value };
        node.attrs[name] = value;
        node.decided.push({ name, value, candidates: c, adjusted: k === 0 && have !== undefined && !fits(c, have), above: false });
        return value;
      };
      const kit = {
        plinth: input.plinth, attr: (k: string) => attrOf(node, k), decide, refuse, m, detail: input.detail ?? 'full',
        add: (r: string, s: Shape, a: Attrs = {}) => { if (!isEmpty(s)) pending.push([r, s, a]); },
      };
      try {
        if (typeof level === 'function') level(shape, kit);
        else {
          const form = String(decide(`${rule}.form`, level.choose(shape, kit)));
          const f = level.forms[form];
          if (!f) throw new Error(`${rule} has no form ${JSON.stringify(form)}`);
          f(shape, kit);
        }
        node.tris = [before.mark[1], m.triangles];
        if (pending.length && node.tris[1] > node.tris[0]) throw new Error(`level ${rule} both drew and made children`);
        counts.length = calls;
        node.children = pending.map(([r, s, a]) => expand(r, s, a, node));
        return node;
      } catch (e) {
        if (!(e instanceof Refusal)) throw e;
        // Undo the attempt, and try the next configuration of this piece's own decisions.
        made = before.made; m.rollback(before.mark); count = before.count;
        counts.length = calls;
        if (node.attempts >= MAX_ATTEMPTS || !advance(picks, counts)) throw e;
      }
    }
  };

  const given = input.given ?? {};
  for (const name of Object.keys(given)) if (!isName(name) || !isLevel(levelOf(name), levels)) throw new Error(`a decision given from above is named level.value, for a known level: ${JSON.stringify(name)}`);
  const tree = expand(start, shape0, { ...given }, null);
  const facades = m.facades();
  return { model: { ...toModel(compact(m.faces)), ...(facades ? { facades } : {}) }, raw: m.build(), tree, decisions: made };
}

/** Draws nothing: decisions only. */
class NullBuilder extends ModelBuilder {
  override face() {}
  override tri() {}
  override facade() {}
}

/** A shape (and each of its parts) moved to a height range. */
const heights = (s: Shape, low: number, high: number): Shape => ({ ...s, low, high, ...(s.parts ? { parts: s.parts.map(p => heights(p, low, high)) } : {}) });

/** An attribute as a rule sees it: its own, else the nearest ancestor's. */
export function attrOf(n: DerivationNode, key: string): AttrValue | undefined {
  for (let x: DerivationNode | null = n; x; x = x.parent) if (key in x.attrs) return x.attrs[key];
  return undefined;
}

/** Where a decision made above a piece was made: the nearest ancestor that made it itself. */
export function makerOf(n: DerivationNode, name: string): DerivationNode | null {
  for (let x = n.parent; x; x = x.parent) if (x.decided.some(d => d.name === name && !d.above)) return x;
  return null;
}

export const build = (start: string, input: BuildInput): Model => derive(start, input).model;

/** Every node of a derivation, depth first. */
export function* nodes(n: DerivationNode): Generator<DerivationNode> {
  yield n;
  for (const c of n.children) yield* nodes(c);
}

/** How many shapes each level made. */
export function ruleCounts(tree: DerivationNode): Map<string, number> {
  const out = new Map<string, number>();
  for (const n of nodes(tree)) out.set(n.rule, (out.get(n.rule) ?? 0) + 1);
  return out;
}
