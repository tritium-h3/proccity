// The interpreter: expands a template's rules from its first, on the whole volume, until only
// terminals remain. It keeps the derivation (which rule made which shape, and the triangles each
// terminal drew), for the bench to show and the tests to check.

import { compact } from './compact.js';
import { ModelBuilder, toModel } from './mesh.js';
import { isEmpty, startShape } from './shape.js';
import type { BuildInput, Model, Shape, Template } from './types.js';

export interface DerivationNode {
  rule: string;
  shape: Shape;
  args: number[];
  children: DerivationNode[];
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
  const expand = (rule: string, shape: Shape, args: number[]): DerivationNode => {
    if (++count > MAX_NODES) throw new Error(`${t.id}: derivation over ${MAX_NODES} shapes`);
    const node: DerivationNode = { rule, shape, args, children: [], tris: [m.triangles, m.triangles] };
    if (rule === VOID) return node;
    const fn = t.rules[rule];
    if (!fn) throw new Error(`${t.id}: no rule ${JSON.stringify(rule)}`);
    const pending: [string, Shape, number[]][] = [];
    fn(shape, { params: input.params, plinth: input.plinth, args, add: (r, s, a = []) => { if (!isEmpty(s)) pending.push([r, s, a]); }, m });
    node.tris = [node.tris[0], m.triangles];
    if (pending.length && node.tris[1] > node.tris[0]) throw new Error(`${t.id}: rule ${rule} both drew and made children`);
    node.children = pending.map(([r, s, a]) => expand(r, s, a));
    return node;
  };
  const tree = expand(t.start, start, []);
  return { model: toModel(compact(m.faces)), raw: m.build(), tree };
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
