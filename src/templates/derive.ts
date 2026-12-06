// The interpreter: expands a template's rules from its first, on the whole volume, until only
// terminals remain. It keeps the derivation (which rule made which shape, and the triangles each
// terminal drew), for the bench to show and the tests to check.

import { compact } from './compact.js';
import { ModelBuilder, toModel } from './mesh.js';
import { isEmpty, startShape } from './shape.js';
import type { AttrValue, Attrs, BuildInput, Model, Shape, Template } from './types.js';

export interface DerivationNode {
  rule: string;
  shape: Shape;
  /** the attributes its parent set on it (the rest it inherits) */
  attrs: Attrs;
  children: DerivationNode[];
  parent: DerivationNode | null;
  /** the triangles this terminal drew: [first, end) */
  tris: [number, number];
}

/** A rule every template has: a piece left empty. */
export const VOID = 'void';
const MAX_NODES = 100_000;

/** `model` is what to draw: `raw` (every terminal's closed pieces as drawn, which the tree's
 *  triangle ranges index) with its hidden faces dropped and its flat runs merged. */
export function derive(t: Template, input: BuildInput): { model: Model; raw: Model; tree: DerivationNode } {
  const m = new ModelBuilder();
  const start = startShape(input.footprint, input.context, -input.plinth, t.height(input));
  let count = 0;
  const expand = (rule: string, shape: Shape, attrs: Attrs, parent: DerivationNode | null): DerivationNode => {
    if (++count > MAX_NODES) throw new Error(`${t.id}: derivation over ${MAX_NODES} shapes`);
    const node: DerivationNode = { rule, shape, attrs, children: [], parent, tris: [m.triangles, m.triangles] };
    if (rule === VOID) return node;
    const fn = t.rules[rule];
    if (!fn) throw new Error(`${t.id}: no rule ${JSON.stringify(rule)}`);
    const pending: [string, Shape, Attrs][] = [];
    if (typeof fn === 'function') {
      fn(shape, { params: input.params, plinth: input.plinth, attr: k => attrOf(node, k, input.params), add: (r, s, a = {}) => { if (!isEmpty(s)) pending.push([r, s, a]); }, m });
    } else {
      const chosen = input.params[fn.choose];
      if (typeof chosen !== 'string') throw new Error(`${t.id}: rule ${rule} chooses by ${fn.choose}, which has no value`);
      pending.push([chosen, shape, {}]);
    }
    node.tris = [node.tris[0], m.triangles];
    if (pending.length && node.tris[1] > node.tris[0]) throw new Error(`${t.id}: rule ${rule} both drew and made children`);
    node.children = pending.map(([r, s, a]) => expand(r, s, a, node));
    return node;
  };
  const tree = expand(t.start, start, {}, null);
  return { model: toModel(compact(m.faces)), raw: m.build(), tree };
}

/** An attribute as a rule sees it: its own, an ancestor's, else the parameter. */
export function attrOf(n: DerivationNode, key: string, params: Record<string, unknown>): AttrValue | undefined {
  for (let x: DerivationNode | null = n; x; x = x.parent) if (key in x.attrs) return x.attrs[key];
  const p = params[key];
  return typeof p === 'number' || typeof p === 'string' || typeof p === 'boolean' ? p : undefined;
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
