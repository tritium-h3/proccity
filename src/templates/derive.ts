// The interpreter: expands a template's rules from its first, on the whole volume, until only
// terminals remain. It makes the rules' decisions (stored, else drawn, else the fallback), keeps
// the derivation (which rule made which shape, what it decided, the triangles each terminal drew)
// for the bench and the tests, and compacts what's drawn.

import { compact } from './compact.js';
import { ModelBuilder, toModel } from './mesh.js';
import { isEmpty, startShape } from './shape.js';
import type { AttrValue, Attrs, BuildInput, Candidates, Decision, Decisions, Model, Shape, Template } from './types.js';

/** A decision as a node made it: what it could have been, and whether a stored value had to be
 *  replaced because it no longer fit. */
export interface Decided {
  key: string;
  value: Decision;
  candidates: Candidates;
  adjusted: boolean;
}

export interface DerivationNode {
  rule: string;
  shape: Shape;
  /** the attributes its parent set on it, and its own decisions (the rest it inherits) */
  attrs: Attrs;
  decided: Decided[];
  children: DerivationNode[];
  parent: DerivationNode | null;
  /** the triangles this terminal drew: [first, end) */
  tris: [number, number];
}

/** A rule every template has: a piece left empty. */
export const VOID = 'void';
const MAX_NODES = 100_000;

/** A rule couldn't divide what it was given. */
export class Refusal extends Error {
  constructor(readonly rule: string, readonly reason: string) { super(`${rule}: ${reason}`); }
}

export const qualified = (rule: string, key: string) => `${rule}.${key}`;

/** Whether a value is among the candidates (a range: within it). */
export function fits(c: Candidates, v: Decision | undefined): boolean {
  if (v === undefined) return false;
  if ('values' in c) return c.values.some(x => x.value === v);
  return typeof v === 'number' && v >= c.min - 1e-9 && v <= c.max + 1e-9;
}

const heaviest = (c: { values: { value: Decision; weight?: number }[] }) =>
  c.values.reduce((best, x) => ((x.weight ?? 1) > (best.weight ?? 1) ? x : best)).value;
const steps = (c: { min: number; max: number; step: number }) => Math.max(0, Math.floor((c.max - c.min) / c.step + 1e-9));
const onStep = (c: { min: number; step: number }, k: number) => Number((c.min + c.step * k).toFixed(6));

/** With nothing stored and nothing to draw from. */
export function fallback(c: Candidates): Decision {
  if ('values' in c) return heaviest(c);
  return c.fallback !== undefined && fits(c, c.fallback) ? c.fallback : onStep(c, Math.round(steps(c) / 2));
}

/** The candidate a stored value falls back to: the nearest number, else the heaviest. */
export function nearest(c: Candidates, v: Decision | undefined): Decision {
  if ('values' in c) {
    if (typeof v === 'number' && c.values.every(x => typeof x.value === 'number'))
      return c.values.reduce((b, x) => (Math.abs(Number(x.value) - v) < Math.abs(Number(b.value) - v) ? x : b)).value;
    return heaviest(c);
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

const none = (c: Candidates) => ('values' in c ? !c.values.length : c.max < c.min - 1e-9);

export interface Derivation {
  /** what to draw: `raw` with its hidden faces dropped and its flat runs merged */
  model: Model;
  /** every terminal's closed pieces as drawn, which the tree's triangle ranges index */
  raw: Model;
  tree: DerivationNode;
  /** the decisions made, by rule and name: what a description stores */
  decisions: Decisions;
}

/** Derives a structure from its top-level context. Throws a Refusal if a rule can't divide what
 *  it's given. */
export function derive(t: Template, input: BuildInput): Derivation {
  const m = new ModelBuilder(), stored = input.decisions ?? {}, made: Decisions = {};
  const start = startShape(input.footprint, input.context, -input.plinth, input.height);
  let count = 0;
  const expand = (rule: string, shape: Shape, attrs: Attrs, parent: DerivationNode | null): DerivationNode => {
    if (++count > MAX_NODES) throw new Error(`${t.id}: derivation over ${MAX_NODES} shapes`);
    const node: DerivationNode = { rule, shape, attrs: { ...attrs }, decided: [], children: [], parent, tris: [m.triangles, m.triangles] };
    if (rule === VOID) return node;
    const fn = t.rules[rule];
    if (!fn) throw new Error(`${t.id}: no rule ${JSON.stringify(rule)}`);
    const pending: [string, Shape, Attrs][] = [];
    const refuse = (reason: string): never => { throw new Refusal(rule, reason); };
    const decide = (key: string, c: Candidates): Decision => {
      if (none(c)) refuse(`nothing it can choose for ${key}`);
      const q = qualified(rule, key), have = q in made ? made[q] : stored[q];
      let value: Decision, adjusted = false;
      if (have !== undefined && fits(c, have)) value = have;
      else if (have !== undefined) { value = nearest(c, have); adjusted = true; }
      else value = input.rng ? draw(c, input.rng) : fallback(c);
      // Per rule: the first piece's decision is the one stored; the others check it against their own.
      if (!(q in made)) made[q] = value;
      node.attrs[key] = value;
      node.decided.push({ key, value, candidates: c, adjusted });
      return value;
    };
    const kit = {
      plinth: input.plinth, attr: (k: string) => attrOf(node, k), decide, refuse, m,
      add: (r: string, s: Shape, a: Attrs = {}) => { if (!isEmpty(s)) pending.push([r, s, a]); },
    };
    if (typeof fn === 'function') fn(shape, kit);
    else pending.push([String(decide('form', fn.choose(shape, kit))), shape, {}]);
    node.tris = [node.tris[0], m.triangles];
    if (pending.length && node.tris[1] > node.tris[0]) throw new Error(`${t.id}: rule ${rule} both drew and made children`);
    node.children = pending.map(([r, s, a]) => expand(r, s, a, node));
    return node;
  };
  const tree = expand(t.start, start, {}, null);
  return { model: toModel(compact(m.faces)), raw: m.build(), tree, decisions: made };
}

/** An attribute as a rule sees it: its own, else the nearest ancestor's. */
export function attrOf(n: DerivationNode, key: string): AttrValue | undefined {
  for (let x: DerivationNode | null = n; x; x = x.parent) if (key in x.attrs) return x.attrs[key];
  return undefined;
}

export const build = (t: Template, input: BuildInput): Model => derive(t, input).model;

/** Every node of a derivation, depth first. */
export function* nodes(n: DerivationNode): Generator<DerivationNode> {
  yield n;
  for (const c of n.children) yield* nodes(c);
}

/** How many shapes each rule made. */
export function ruleCounts(tree: DerivationNode): Map<string, number> {
  const out = new Map<string, number>();
  for (const n of nodes(tree)) out.set(n.rule, (out.get(n.rule) ?? 0) + 1);
  return out;
}
