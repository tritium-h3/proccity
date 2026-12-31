// What's declared on the way down to a piece (docs/architecture.md): the parameters, then on each piece
// from the site down, what users declared there (the layer, `pipeline/overrides.ts`) and what rules did
// (its `level.value` attributes, a block's row, and what a lot's use gives it). Each is stored once, where it was declared: this
// walk is how a lot or a building finds what holds for it, when it's generated and when it's drawn.

import type { RegionNode } from '../doc/types.js';
import { isLevel } from '../levels/city.js';
import { answerOf, isName, levelOf } from '../levels/decide.js';
import { LEVELS } from '../levels/library.js';
import type { Declarations, Declaration, Decision, Decisions, Given } from '../levels/types.js';

/** The edit a parameter came from, for reports: it has no override. */
export const PARAMETER = 'parameters:';

/** Users' declarations by piece, and the edit (its id and time) each came from. */
export interface Layer { values: ReadonlyMap<string, Declarations>; edits: ReadonlyMap<string, Record<string, { id: string; at: string }>> }
export const EMPTY_LAYER: Layer = { values: new Map(), edits: new Map() };

/** Where the layer holds what's declared on a piece inside a building. */
export const pieceKey = (building: string, piece: string) => `${building}#${piece}`;

const known = new Map<string, boolean>();
const isDecisionName = (k: string) => {
  let v = known.get(k);
  if (v === undefined) known.set(k, v = isName(k) && isLevel(levelOf(k), LEVELS));
  return v;
};

/** Noted on a lot (`data.gaveWay`) that its block's row was given up on: it's built without it, and takes none of its answers. */
export const LEFT_OUT = 'row';
export const NO_ROW: Decisions = { 'layout.party-wall': 'none' };
export const leftOut = (n?: RegionNode) => n?.data?.gaveWay?.some(g => g.id === LEFT_OUT) === true;

/** The depth of what a lot's use gives it: above the parameters, so that a user's value anywhere replaces it, or overrides it where linked. */
const USUAL = -1;

export interface Declarer {
  /** everything declared on a path from the site down, most distant first. `row`: a row being tried, in
   *  place of the one stored on its block (the path's last piece but one) */
  on(path: RegionNode[], row?: Decisions): Given;
  /** a user's declarations of one name on a path, with the parameters */
  of(path: RegionNode[], name: string): Declaration[];
}

export function declarer(parameters: Declarations, layer: Layer = EMPTY_LAYER): Declarer {
  type Chains = Record<string, Declaration[]>;
  const top: Chains = {};
  for (const [name, value] of Object.entries(parameters)) if (isDecisionName(name)) top[name] = [{ value, by: 'user', id: PARAMETER + name, depth: 0 }];
  const seen = new WeakMap<RegionNode, Chains>();
  const inside = new Map<string, string[]>();
  for (const key of layer.values.keys()) { const at = key.indexOf('#'); if (at > 0) inside.set(key.slice(0, at), [...(inside.get(key.slice(0, at)) ?? []), key]); }
  const add = (c: Chains, name: string, d: Declaration): Chains => ({ ...c, [name]: [...(c[name] ?? []), d] });
  const user = (n: RegionNode, name: string, depth: number): Declaration | undefined => {
    const value = layer.values.get(n.id)?.[name];
    return value === undefined ? undefined : { value, by: 'user', ...layer.edits.get(n.id)![name], depth };
  };
  const step = (above: Chains, n: RegionNode, depth: number, row?: Decisions): Chains => {
    let c = above;
    for (const name of Object.keys(layer.values.get(n.id) ?? {})) if (isDecisionName(name)) c = add(c, name, user(n, name, depth)!);
    for (const [name, value] of Object.entries(n.attrs)) if (isDecisionName(name)) c = add(c, name, { value: value as Decision, by: 'rule', depth });
    // on pieces inside it (a building's): deeper than the piece itself
    for (const key of inside.get(n.id) ?? []) for (const [name, value] of Object.entries(layer.values.get(key)!)) if (isDecisionName(name)) {
      const piece = key.slice(key.indexOf('#') + 1);
      c = add(c, name, { value, by: 'user', ...layer.edits.get(key)![name], depth: depth + piece.split('/').length, piece });
    }
    for (const [name, value] of Object.entries(n.data?.given ?? {})) c = { ...c, [name]: [{ value, by: 'rule', depth: USUAL }, ...(c[name] ?? [])] };
    for (const [name, value] of Object.entries(row ?? n.data?.row ?? {})) c = add(c, name, { value, by: 'rule', depth });
    return c;
  };
  return {
    on(path, row) {
      let c = top;
      path.forEach((n, i) => {
        // each piece's is worked out once, but a row being tried is its own
        const trying = row && i === path.length - 2, below = row && i === path.length - 1;
        // (nor is its block's for a lot left out of the row)
        const without = !row && n.data?.row !== undefined && leftOut(path[i + 1]), once = !trying && !below && !without;
        const had = once ? seen.get(n) : undefined;
        if (had) { c = had; return; }
        c = step(c, n, i + 1, trying ? row : without ? NO_ROW : undefined);
        if (once) seen.set(n, c);
      });
      return { ...c };
    },
    of(path, name) {
      const out: Declaration[] = [...(top[name] ?? [])];
      path.forEach((n, i) => {
        const u = user(n, name, i + 1);
        if (u) out.push(u);
        if (n.attrs[name] !== undefined) out.push({ value: n.attrs[name], by: 'rule', depth: i + 1 });
      });
      return out;
    },
  };
}

/** What's declared on the very piece a chain leads to, and inside it (not above it): ids are paths, so its depth is known. */
export function ownOf(given: Given, id: string): Given {
  const depth = id.split('/').length, out: Given = {};
  for (const [name, ds] of Object.entries(given)) if (Array.isArray(ds)) { const own = ds.filter(d => (d.depth ?? 0) >= depth); if (own.length) out[name] = own; }
  return out;
}
/** One chain after another, by name. */
export function chained(above: Given, below: Given): Given {
  const out: Given = { ...above };
  for (const [name, ds] of Object.entries(below)) {
    const had = out[name];
    out[name] = had === undefined || !Array.isArray(ds) ? ds : [...(Array.isArray(had) ? had : [{ value: had, by: 'rule' as const }]), ...ds];
  }
  return out;
}

/** The answers among what's given: a piece's look from afar, before its own decisions. */
export function answersOf(given: Given): Decisions {
  const out: Decisions = {};
  for (const [name, g] of Object.entries(given)) { const v = answerOf(g); if (v !== undefined) out[name] = v; }
  return out;
}
