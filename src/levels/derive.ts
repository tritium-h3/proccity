// The interpreter: expands levels from a starting one, on the whole volume, until only terminals
// remain (docs/superpowers/specs/2026-12-06-levels-design.md). It makes the rules' decisions (made
// above, else stored, else drawn, else the fallback), retries a piece's decisions when a piece below
// refuses, keeps the derivation (which level made which shape, what it decided, the triangles each
// terminal drew) for the bench and the tests, and compacts what's drawn.

import { isLevel } from './city.js';
import { compact } from './compact.js';
import { answerOf, choose, declaredAs, effective, fits, isRange, isSeveral, isName, levelOf, nearest, nearestStep, options as optionsOf, Refusal, showDeclared, usualOf } from './decide.js';
import { LEVELS, QUIET_LEVELS } from './library.js';
import { frontOf, joinPath, stepsOf } from './parts.js';
import { ModelBuilder, toModel } from './mesh.js';
import { isEmpty, startShape } from './shape.js';
import type { AttrValue, Attrs, BuildInput, Candidates, Decision, Decisions, Declaration, Declared, Level, Model, Shape } from './types.js';

/** A decision as a piece made it: what it could have been, whether a stored value had to be
 *  replaced because it no longer fit, and whether it was made above (and only checked here). */
export interface Decided {
  name: string;
  value: Decision;
  candidates: Candidates;
  adjusted: boolean;
  above: boolean;
  /** it's what the others in its sum left */
  left?: true;
  /** the user's declaration it kept to: its answer, or a limit it chose within */
  user?: Declaration;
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
/** shapes expanded in all, retries included, before the derivation gives up */
const MAX_WORK = 400_000;

export { Refusal, isName, levelOf } from './decide.js';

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
  /** the pieces users set values on that it doesn't have (deciding only, those it doesn't draw) */
  missing: string[];
}

/** Derives a structure from its starting level and top-level context. Throws a Refusal if no
 *  configuration of decisions works. */
export function derive(start: string, input: BuildInput, levels: Record<string, Level> = LEVELS): Derivation {
  const m = input.draw === false ? new NullBuilder() : new ModelBuilder(), stored = input.decisions ?? {};
  const chains = new Map<string, Declaration[]>();
  const streams = new Map<string, () => number>();
  const streamOf = (name: string) => {
    if (!input.keep) return input.rng;
    let s = streams.get(name);
    if (!s) streams.set(name, s = input.keep.stream(name));
    return s;
  };
  /** What it drew before, where that says something: a number moves to the nearest that fits, a choice is drawn again. */
  const kept = (name: string, c: Candidates): Decision | undefined => {
    const v = input.keep?.decisions[name];
    const u = c.follows === true ? usualOf(c) : c.follows && 'min' in c ? { ...c, min: Math.max(c.min, c.follows[0]), max: Math.min(c.max, c.follows[1]) } : c;
    if (v === undefined || fits(u, v)) return v;
    return typeof v !== 'number' ? undefined : 'values' in u ? nearest(u, v) : nearestStep(u, v);
  };
  let made: Decisions = {}, count = 0, work = 0;
  const shape0 = input.shape ? heights(input.shape, -input.plinth, input.height) : startShape(input.footprint, input.context, -input.plinth, input.height);

  // What users set on pieces inside, by the piece's path: it stands in for what the piece would inherit.
  const onPiece = new Map<string, Attrs>(), front = frontOf(shape0);
  for (const [name, g] of Object.entries(input.given ?? {})) if (Array.isArray(g)) for (const d of g) if (d.piece && !isSeveral(d.value)) onPiece.set(d.piece, { ...onPiece.get(d.piece), [name]: d.value });
  const met = new Set<string>(), attrs0: Attrs = {};

  const expand = (rule: string, shape: Shape, above: Attrs, parent: DerivationNode | null, path = ''): DerivationNode => {
    const set = path ? onPiece.get(path) : undefined, attrs = set ? { ...above, ...set } : above;
    if (set) met.add(path);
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
      // (not what a level above drew in this derivation: that's settled, and read as an attribute)
      const declared = (name: string): Declared | undefined => set?.[name] as Decision ?? attrs0[name] as Decision ?? declaredAs(chains.get(name));
      const decide = (name: string, c: Candidates, open?: Candidates): Decision => {
        if (!isName(name) || !isLevel(levelOf(name), levels)) throw new Error(`${rule}: a decision is named level.value, for a known level: ${JSON.stringify(name)}`);
        // Made above: it holds, and this piece can only check it (the kernel refuses what doesn't fit).
        const above = parent ? attrOf(parent, name) : undefined, given = name in attrs ? attrs[name] : above;
        if (given !== undefined) {
          const { value } = choose(rule, name, c, { declared: [{ value: given as Decision, by: 'rule' }] });
          node.attrs[name] = value;
          node.decided.push({ name, value, candidates: open ?? c, adjusted: false, above: true });
          return value;
        }
        // Declared above the structure, by a user perhaps: an answer holds, a limit narrows the choice.
        const declared = chains.get(name), possible = open ?? c;
        let user: Declaration | undefined;
        if (declared) {
          const r = choose(rule, name, c, { declared });
          if (r.source === 'user' || r.source === 'above') {
            node.attrs[name] = r.value;
            node.decided.push({ name, value: r.value, candidates: possible, adjusted: false, above: true, user: r.user });
            return r.value;
          }
          c = r.candidates; user = r.user;
        }
        // Its first option: the value already made by a piece of this level, else the stored one
        // (the nearest candidate if it no longer fits), else drawn, else the fallback.
        // The options are worked out once per decision and what's usual for it, so a retry walks one list.
        const have = name in made ? made[name] : stored[name] ?? kept(name, c), rng = streamOf(name);
        const i = calls++, key = `${i}|${name}|${JSON.stringify(usualOf(c))}|${String(have)}|${have !== undefined && fits(c, have)}`;
        if (!options.has(key)) options.set(key, optionsOf(c, choose(rule, name, c, { stored: have, rng }).value, rng));
        const opts = options.get(key)!, k = Math.min(picks[i] ?? 0, opts.length - 1), value = opts[k];
        counts[i] = opts.length;
        if (!(name in made)) made = { ...made, [name]: value };
        node.attrs[name] = value;
        node.decided.push({ name, value, candidates: possible, adjusted: k === 0 && have !== undefined && opts[0] !== have, above: false, ...(user ? { user } : {}) });
        return value;
      };
      const left = (name: string, value: number, options: Candidates, within = 0.05): void => {
        const d = declared(name), ds = chains.get(name), by = ds && effective(ds).findLast(x => x.by === 'user');
        const off = (x: number) => Math.abs(x - value) > within;
        if (typeof d === 'number' ? off(d) : isRange(d) && (value < d.min - within || value > d.max + within)) refuse(`${name} was declared as ${showDeclared(d!)}, and ${value.toFixed(1)} is left`);
        node.attrs[name] = value;
        node.decided.push({ name, value: typeof d === 'number' ? d : value, candidates: options, adjusted: false, above: typeof d === 'number', left: true, ...(by ? { user: by } : {}) });
      };
      const inside = (pieces: { rule: string; shape: Shape }[], further = ''): Attrs[] =>
        (onPiece.size ? stepsOf(shape, pieces, front).map(s => (s && onPiece.get(joinPath(joinPath(path, s.seg), further))) ?? {}) : pieces.map(() => ({})));
      const kit = {
        plinth: input.plinth, attr: (k: string) => attrOf(node, k), decide, left, refuse, declared, inside, m, detail: input.detail ?? 'full',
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
        const steps = onPiece.size ? stepsOf(shape, pending.map(([r, s]) => ({ rule: r, shape: s })), front) : undefined;
        node.children = pending.map(([r, s, a], i) => expand(r, s, a, node, steps?.[i] ? joinPath(path, steps[i]!.seg) : ''));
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
  // An answer nobody but rules had a say in is an attribute of the start; the rest are settled where
  // they're decided.
  for (const [name, g] of Object.entries(given)) {
    if (Array.isArray(g) && !effective(g).length) continue;
    if (Array.isArray(g) && effective(g).some(d => d.by === 'user' || isSeveral(d.value))) chains.set(name, g);
    else { const v = answerOf(g); if (v !== undefined) attrs0[name] = v; }
  }
  const tree = expand(start, shape0, attrs0, null);
  const facades = m.facades();
  // compacted when it's asked for: the inspector only reads the tree
  let model: Derivation['model'] | undefined;
  return { get model() { return model ??= { ...toModel(compact(m.faces)), ...(facades ? { facades } : {}) }; }, raw: m.build(), tree, decisions: made, missing: [...onPiece.keys()].filter(p => !met.has(p)) };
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

/** What a tree decided of a name, if it did. */
export function decidedIn(tree: DerivationNode, name: string): Decision | undefined {
  for (const n of nodes(tree)) for (const d of n.decided) if (d.name === name) return d.value;
  return undefined;
}
