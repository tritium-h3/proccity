// The kernel bound to a stage (docs/superpowers/specs/2026-12-13-one-grammar-design.md, step 3): the
// city's levels make their decisions as the structures' do (`levels/decide.ts`). A value set on the
// piece is found by its anchor among this stage's overrides (the piece is being made, so it isn't in the
// tree yet); one set above it, on the nearest piece that has it: a user's (the layer) or a rule's (an
// attribute). Each piece draws from its own stream. A user's value that isn't a candidate is dropped,
// and the kernel keeps count, so the pipeline can tell the user.

import { ancestry, walk } from '../doc/tree.js';
import type { Override, RegionNode, SettingValue } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import { choose, pieceStream, type Set } from '../levels/decide.js';
import type { Candidates, Decision } from '../levels/types.js';
import type { CityKernel, Piece } from './types.js';

/** A user's value in the layer, and the override it came from. */
export interface LayerValue { value: SettingValue; id: string }

/** How a user's value fared: on the piece it was set on (`own`), or above the pieces it reaches. */
export interface Fared { override: string; name: string; own: boolean; held: number; missed: number; value: SettingValue; kind?: string; why?: string }

export interface BoundKernel extends CityKernel {
  /** what happened to each user's value the stage consulted */
  report(): Fared[];
}

export function cityKernel(o: {
  tree: RegionNode; overrides: Override[]; seed: number;
  /** the user's value on a piece already in the tree (the layer) */
  userAt?: (node: RegionNode, name: string) => LayerValue | undefined;
}): BoundKernel {
  const newestFirst = [...o.overrides].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
  const count = (id: string, name: string, own: boolean, value: SettingValue, held: boolean, piece: Piece, c: Candidates) => {
    const k = `${id}|${name}`;
    if (!fared.has(k)) fared.set(k, { override: id, name, own, held: 0, missed: 0, value, kind: piece.kind });
    if (!held) fared.get(k)!.why = whyNot(c, value);
    if (!byPiece.has(k)) byPiece.set(k, new Map());
    byPiece.get(k)!.set(piece.id, held);
  };

  const given = (piece: Piece, name: string, c: Candidates): Decision | undefined => {
    let set: Set | undefined, from: { id: string; own: boolean } | undefined;
    const own = newestFirst.find(x => x.kind === piece.kind && x.settings[name] !== undefined && containsPoint(piece.footprint, x.anchor));
    if (own) { set = { value: own.settings[name], by: 'user' }; from = { id: own.id, own: true }; }
    else {
      const self = existing(piece.id), path = self ? pathOf(self) : pathOf(piece.parent);
      for (let i = path.length - 1; i >= 0 && !set; i--) {
        const u = o.userAt?.(path[i], name);
        if (u) { set = { value: u.value, by: 'user' }; from = { id: u.id, own: false }; }
        else if (path[i].attrs[name] !== undefined) set = { value: path[i].attrs[name], by: 'rule' };
      }
    }
    if (!set) return undefined;
    const r = choose(piece.kind, name, c, { set });
    if (from) count(from.id, name, from.own, set.value as SettingValue, r.dropped === undefined, piece, c);
    return r.dropped === undefined ? r.value : undefined;
  };

  return {
    given,
    decide(piece, name, c) {
      const g = given(piece, name, c);
      return g !== undefined ? g : choose(piece.kind, name, c, { rng: pieceStream(o.seed, piece.id, name) }).value;
    },
    report: () => [...fared.entries()].map(([k, f]) => {
      const held = [...byPiece.get(k)!.values()];
      return { ...f, held: held.filter(Boolean).length, missed: held.filter(x => !x).length };
    }),
  };
}

/** Why a value isn't a candidate, for the user. */
function whyNot(c: Candidates, v: SettingValue): string {
  if ('values' in c) {
    const vs = c.values.map(x => String(x.value));
    return vs.length ? `(here: ${vs.length > 6 ? `${vs.slice(0, 6).join(', ')}, …` : vs.join(', ')})` : '(nothing here)';
  }
  return typeof v === 'number' && v < c.min ? `(the minimum here is ${c.min})` : `(the maximum here is ${c.max})`;
}

/** A stage's kernel: the pipeline's, else its own (tests that run a stage alone). */
export const kernelOf = (input: { kernel?: CityKernel; tree: RegionNode; overridesForStage: Override[]; seed?: number }): CityKernel =>
  input.kernel ?? cityKernel({ tree: input.tree, overrides: input.overridesForStage, seed: input.seed ?? 0 });
