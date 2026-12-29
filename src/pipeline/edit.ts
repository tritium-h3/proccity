// An edit, from the page's side: what it reaches, what's sent to be made again, and how what comes back is put in.
// Shared by the worker's client and the test that makes any edit both ways (`anyEdit.ts`).

import { near, pruneStages, related } from '../doc/tree.js';
import type { CityDoc, Override, RegionData, RegionNode } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import { makeSlab } from '../grammar/slab.js';
import { readdressed } from '../stages/lots/address.js';
import type { Stage } from '../stages/types.js';
import { hadOf } from './blocks.js';
import { beforeOf, type GenerateRequest, type GenerateResult } from './generate.js';
import { toldOf } from './reports.js';
import { handsOut, runsBlock, runsSite, type Run } from './run.js';

/** What edits make again: which rules, and on which pieces (ids), where that's known (null: anywhere). */
export interface Work { run: Run; pieces: string[] | null }

/** The piece an edit is on: its stage's of its kind at its anchor, the lowest. */
export function pieceUnder(tree: RegionNode, o: Pick<Override, 'stage' | 'kind' | 'anchor'>): RegionNode | undefined {
  let found: RegionNode | undefined;
  near(tree, o.anchor, n => { if (n.stage === o.stage && n.kind === o.kind && (!found || n.geometry.height.low < found.geometry.height.low) && containsPoint(n.geometry.footprint, o.anchor)) found = n; });
  return found;
}
/** The pieces some edits are on; null where one is on none, or on the whole site. */
export function piecesUnder(tree: RegionNode, changed: Override[]): string[] | null {
  const ids = changed.map(o => pieceUnder(tree, o)).map(n => (n && n.kind !== 'site' ? n.id : null));
  return ids.includes(null) ? null : [...new Set(ids as string[])];
}

export interface Asked {
  /** only what the run starts from: copying a whole city holds up the page */
  send: Omit<GenerateRequest, 'stages' | 'devChecks'>;
  /** the tree with what came back put in: the rest stays the very same objects */
  put(answer: Answer): RegionNode;
}
/** What crosses back: with the site's rules run, the tree down to the blocks and those made; else only these, and what the site holds. */
export type Answer = Omit<GenerateResult, 'tree' | 'made'> & { tree: RegionNode; blocks: RegionNode[] };

/** `doc`: the city as it is to be, with the tree it has. */
export function ask(doc: CityDoc, { run, pieces }: Work, stages: Stage[]): Asked {
  const before = doc.tree, had = hadOf(before), whole = handsOut(run, stages), blocks = whole || run.block !== null;
  const part = run.site === null && pieces !== null;
  // the way down to the pieces' blocks, and nothing beside it
  const cut = (n: RegionNode): RegionNode => (n.kind === 'block' ? n : { ...n, children: n.children.filter(c => pieces!.some(id => related(id, c.id))).map(cut) });
  const { data: _data, dataStage: _by, ...bare } = before;
  // (without blocks to make, they aren't needed)
  const start = part ? cut({ ...bare, data: { report: before.data?.report } }) : before;
  const gone = new Set(stages.filter((s, i) => (whole ? i >= run.site! : s.run ? runsSite(run, stages, i) : !blocks || runsBlock(run, stages, i))).map(s => s.id));
  const tree = whole && run.site === 0 ? { ...bare, children: [] } : pruneStages(start, gone);
  return {
    send: { doc: { ...doc, tree }, run, had, ...(whole ? { before: beforeOf(before, run, stages) } : {}), told: toldOf(before), ...(part ? { part } : {}) },
    put(a) {
      const made = new Map(a.blocks.map(b => [b.id, b])), old = new Map<string, RegionNode>();
      if (whole) {
        const gather = (n: RegionNode) => { if (n.kind === 'block') old.set(n.id, n); else n.children.forEach(gather); };
        gather(before);
        const put = (n: RegionNode): RegionNode => (n.kind === 'block' ? made.get(n.id) ?? renumbered(old.get(n.id)!, n) : { ...n, children: n.children.map(put) });
        return sharing(before, put(a.tree)) as RegionNode;
      }
      const put = (n: RegionNode): RegionNode => {
        if (n.kind === 'block') { const m = made.get(n.id); return m ? sharing(n, m) as RegionNode : n; }
        const children = n.children.map(put);
        return children.every((c, i) => c === n.children[i]) ? n : { ...n, children };
      };
      const next = put(before);
      if (run.site === null) return { ...next, data: { ...before.data, report: a.tree.data?.report } };
      // the site's rules ran without the blocks: what they settled is above those, on pieces that stay as they are
      const over = (was: RegionNode | undefined, now: RegionNode): RegionNode => {
        if (!was) return now;
        const has = new Map(now.children.map(c => [c.id, c])), had = new Set(was.children.map(c => c.id));
        const children = [...was.children.flatMap(c => (has.has(c.id) ? [over(c, has.get(c.id)!)] : c.kind === 'block' || !gone.has(c.stage) ? [c] : [])), ...now.children.filter(c => !had.has(c.id))], same = children.length === was.children.length && children.every((c, i) => c === was.children[i]);
        const kept = Object.entries(was.data ?? {}).filter(([k]) => k !== 'report' && !gone.has(was.dataStage?.[k as keyof RegionData] ?? '')), all = { ...Object.fromEntries(kept), ...now.data };
        const by = { ...Object.fromEntries(kept.flatMap(([k]) => { const s = was.dataStage?.[k as keyof RegionData]; return s ? [[k, s]] : []; })), ...now.dataStage };
        const data = sharing(was.data ?? {}, all) as RegionData;
        if (same && (was.data ? data === was.data : !Object.keys(data).length)) return was;
        const { data: _d, dataStage: _s, ...rest } = was;
        return { ...rest, ...(Object.keys(data).length ? { data } : {}), ...(Object.keys(by).length ? { dataStage: by } : {}), children: same ? was.children : children };
      };
      return over(next, a.tree);
    },
  };
}

const NO_SHAPE = makeSlab([]);
/** The part of a result that crosses back to the page. */
export function answer({ tree, made, ...rest }: GenerateResult, run: Run, stages: Stage[]): Answer {
  const ids = new Set(made), blocks: RegionNode[] = [];
  const down = (n: RegionNode): RegionNode => {
    if (n.kind !== 'block') { const children = n.children.map(down); return { ...n, children }; }
    if (ids.has(n.id)) { blocks.push(n); return { ...n, children: [] }; }
    return n;
  };
  const top = down(tree);
  if (handsOut(run, stages)) return { ...rest, tree: top, blocks };
  // Else the pieces above the blocks are there already: only what the site's rules just wrote on them, and those they made.
  const ran = new Set(stages.filter((_, i) => runsSite(run, stages, i)).map(s => s.id));
  const told = (n: RegionNode): RegionNode[] => {
    if (n.kind === 'block') return [];
    if (ran.has(n.stage)) return [n];
    const keys = (Object.keys(n.data ?? {}) as (keyof RegionData)[]).filter(k => k === 'report' || ran.has(n.dataStage?.[k] ?? '')), pick = <T extends object>(o: T | undefined) => Object.fromEntries(keys.flatMap(k => (o && k in o ? [[k, o[k as keyof T]]] : [])));
    return [{ ...n, geometry: NO_SHAPE, attrs: {}, data: pick(n.data), dataStage: pick(n.dataStage), children: run.site === null ? [] : n.children.flatMap(told) }];
  };
  return { ...rest, tree: told(top)[0], blocks };
}

/** A block left as it was, with its streets' numbers as they now are. */
const renumbered = (b: RegionNode, now: RegionNode): RegionNode => (JSON.stringify(b.data?.sides) === JSON.stringify(now.data?.sides) ? b : readdressed(b, now.data!.sides!));

/** What's made anew, with everything in it that came out the same kept as the very object it was. */
function sharing(was: unknown, now: unknown): unknown {
  if (was === now || typeof was !== 'object' || typeof now !== 'object' || !was || !now || Array.isArray(was) !== Array.isArray(now)) return now;
  const a = was as Record<string, unknown>, b = now as Record<string, unknown>, keys = Object.keys(b).filter(k => b[k] !== undefined);
  // (pieces among others are matched by their ids: one fewer moves those after it)
  const ids = Array.isArray(now) && now[0]?.id !== undefined ? new Map((was as RegionNode[]).map(n => [n.id, n])) : undefined;
  let same = keys.length === Object.keys(a).filter(k => a[k] !== undefined).length;
  for (const k of keys) {
    const old = ids ? ids.get((b[k] as RegionNode).id) : a[k], v = sharing(old, b[k]);
    b[k] = v;
    if (v !== a[k]) same = false;
  }
  return same ? was : now;
}
