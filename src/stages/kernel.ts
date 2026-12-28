// The kernel bound to a stage (docs/superpowers/specs/2026-12-13-one-grammar-design.md, step 3): the
// city's levels make their decisions as the structures' do (`levels/decide.ts`). What's declared on the
// piece is found by its anchor among this stage's overrides (the piece is being made, so it isn't in the
// tree yet); what's declared above it, by the walk down to it (`declared.ts`). Each piece draws from its
// own stream. A user's declaration a piece can't take gives way there, and the kernel keeps count, so the
// pipeline can tell the user.

import { ancestry, walk } from '../doc/tree.js';
import type { Override, RegionNode } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import { choose, declaredAs, isSeveral, pieceStream, showDeclared } from '../levels/decide.js';
import type { Candidates, Declaration, Declarations, Declared, Decision } from '../levels/types.js';
import { declarer, EMPTY_LAYER, type Layer } from './declared.js';
import type { CityKernel, Piece } from './types.js';

/** How a user's declaration fared: on the piece it was made on (`own`), or above the pieces it reaches. */
export interface Fared { override: string; name: string; own: boolean; held: number; missed: number; value: Declared; kind?: string; why?: string; /** a few of the pieces where it gave way, by id */ places?: string[] }

export interface BoundKernel extends CityKernel {
  /** what happened to each user's declaration the stage consulted */
  report(): Fared[];
}

export function cityKernel(o: { tree: RegionNode; overrides: Override[]; seed: number; parameters?: Declarations; layer?: Layer }): BoundKernel {
  const newestFirst = [...o.overrides].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const declared = declarer(o.parameters ?? {}, o.layer ?? EMPTY_LAYER);
  const fared = new Map<string, Fared>();
  const paths = new Map<string, RegionNode[]>();
  // A piece already in the tree (a block, when the layout stage decides its row) holds values itself.
  let byId: Map<string, RegionNode> | undefined;
  const existing = (id: string) => {
    if (!byId) { byId = new Map(); const m = byId; walk(o.tree, n => { m.set(n.id, n); }); }
    return byId.get(id);
  };
  const pathOf = (n: RegionNode) => {
    let p = paths.get(n.id);
    if (!p) { p = ancestry(o.tree, n.id); paths.set(n.id, p); }
    return p;
  };
  // By piece, the last time it was asked (a stage may ask again for the same piece: terrain's levels).
  const byPiece = new Map<string, Map<string, boolean>>();
  const count: CityKernel['count'] = (piece, name, d, held, why) => {
    if (!d.id) return;
    const k = `${d.id}|${name}|${piece.kind}`, own = d.own === true;
    if (!fared.has(k)) fared.set(k, { override: d.id, name, own, held: 0, missed: 0, value: d.value, kind: piece.kind });
    if (!held && why) fared.get(k)!.why = why;
    if (!byPiece.has(k)) byPiece.set(k, new Map());
    byPiece.get(k)!.set(piece.id, held);
  };
  const declaredOn = (piece: Piece, name: string): Declaration[] => {
    const self = existing(piece.id), path = self ? pathOf(self) : pathOf(piece.parent), out = declared.of(path, name);
    const own = newestFirst.find(x => x.kind === piece.kind && x.settings[name] !== undefined && containsPoint(piece.footprint, x.anchor));
    if (!own) return out;
    return [...out.filter(d => d.id !== own.id), { value: own.settings[name], by: 'user', id: own.id, at: own.createdAt, depth: path.length + 1, own: true }];
  };

  const given = (piece: Piece, name: string, c: Candidates): Decision | undefined => {
    let left = declaredOn(piece, name);
    if (!left.length) return undefined;
    // Those with no candidate here give way, the nearest user's first (it stands for those above it).
    for (;;) {
      const r = choose(piece.kind, name, c, { declared: left, rng: pieceStream(o.seed, piece.id, name), yielding: true });
      if (r.gaveWay) { count(piece, name, r.gaveWay, false, whyNot(c, r.gaveWay.value)); left = left.filter(d => d !== r.gaveWay); if (left.length) continue; return undefined; }
      if (r.user) count(piece, name, r.user, true);
      return r.source === 'user' || r.source === 'above' || r.user ? r.value : undefined;
    }
  };

  return {
    given, count,
    declared: (piece, name) => declaredAs(declaredOn(piece, name)),
    declaredOn: (node, row) => declared.on(pathOf(node), row),
    decide(piece, name, c) {
      const g = given(piece, name, c);
      return g !== undefined ? g : choose(piece.kind, name, c, { rng: pieceStream(o.seed, piece.id, name) }).value;
    },
    report: () => [...fared.entries()].map(([k, f]) => {
      const held = [...byPiece.get(k)!.values()], places = [...new Set([...byPiece.get(k)!].filter(([, h]) => !h).map(([id]) => id.split('#')[0]))].slice(0, 3); // (one inside a street, by its street)
      return { ...f, held: held.filter(Boolean).length, missed: held.filter(x => !x).length, ...(places.length ? { places } : {}) };
    }),
  };
}

/** Why a value isn't a candidate, for the user. */
export function whyNot(c: Candidates, v: Declared): string {
  if ('values' in c) {
    const vs = c.values.map(x => showDeclared(x.value));
    return vs.length ? `(here: ${vs.length > 6 ? `${vs.slice(0, 6).join(', ')}, …` : vs.join(', ')})` : '(nothing here)';
  }
  if (isSeveral(v)) return `(here: ${showDeclared({ min: c.min, max: c.max })})`;
  return typeof v === 'number' && v < c.min ? `(the minimum here is ${c.min})` : `(the maximum here is ${c.max})`;
}

/** A stage's kernel: the pipeline's, else its own (tests that run a stage alone). */
export const kernelOf = (input: { kernel?: CityKernel; tree: RegionNode; overridesForStage: Override[]; seed?: number }): CityKernel =>
  input.kernel ?? cityKernel({ tree: input.tree, overrides: input.overridesForStage, seed: input.seed ?? 0 });
