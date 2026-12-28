// Making part of a city again, checked against making all of it again (`within*.test.ts`).
import { expect, it } from 'vitest';
import { changedPieces, walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { centroid } from '../grammar/polygon.js';
import type { Declarations } from '../levels/types.js';
import { STAGES } from '../stages/index.js';
import { generate } from './generate.js';
import { mended } from './keep.js';
import { cutDown, reach } from './within.js';

export const gather = (tree: RegionNode, kind: string) => { const out: RegionNode[] = []; walk(tree, n => { if (n.kind === kind) out.push(n); }); return out; };
export const on = (n: RegionNode, settings: Declarations, id: string, piece?: string): Override => ({ id, stage: n.stage, kind: n.kind, anchor: centroid(n.geometry.footprint), ...(piece ? { piece } : {}), settings, createdAt: `2026-12-27T00:00:0${id.length}Z` });
const sorted = (os: Override[]) => [...os].sort((a, b) => a.id.localeCompare(b.id));
/** without the city's own stats, which only a whole run counts, and what blocks were made from */
export const bare = (t: RegionNode): unknown => {
  const { made: _, ...data } = t.data ?? {}, { made: __, ...dataStage } = t.dataStage ?? {};
  return { ...t, data: t.kind === 'site' ? {} : data, dataStage: t.kind === 'site' ? {} : dataStage, children: t.children.map(bare) };
};

/** A city's edits made only where they reach. */
export function again(doc: CityDoc, changed: Override[], from: number) {
  const pieces = reach(doc, changed, from, STAGES)!;
  const { tree, within, around } = cutDown(doc.tree, pieces, STAGES.slice(from));
  // as it crosses to the worker
  const part = generate({ doc: structuredClone({ ...doc, tree }), fromStage: from, stages: STAGES, within, around });
  return { part, tree: mended(doc.tree, part.redone!, STAGES[from]) };
}
/** The same edits made both ways, from the same city. */
export const both = (doc: CityDoc, changed: Override[], from: number) => ({ ...again(doc, changed, from), whole: generate({ doc, fromStage: from, stages: STAGES }) });

/** A test of an edit to a city, made both ways. `first`: the stage its earlier edits (`already`) are made from. */
export function checking(base: () => CityDoc, first: number) {
  return (name: string, from: number, pick: () => Override[], already: () => Override[] = () => []) => it(name, () => {
    let doc = base();
    if (already().length) { const r = generate({ doc: { ...base(), overrides: already() }, fromStage: first, stages: STAGES }); doc = { ...base(), tree: r.tree, overrides: r.overrides }; }
    const changed = pick();
    const { part, whole, tree } = both({ ...doc, overrides: [...doc.overrides.filter(o => !changed.some(c => c.id === o.id)), ...changed] }, changed, from);
    expect(bare(tree)).toEqual(bare(whole.tree));
    expect(sorted(part.overrides)).toEqual(sorted(whole.overrides));
    const mine = (ds: typeof part.dropped) => ds.filter(d => changed.some(c => c.id === d.override.id));
    expect(mine(part.dropped)).toEqual(mine(whole.dropped));
    // and nothing else is touched, but for a house number that had to move
    const rest = changedPieces(doc.tree, tree).filter(c => !part.redone!.some(n => n.id === c.after.id)), unnumbered = (n: RegionNode) => bare({ ...n, children: n.children.map(l => ({ ...l, attrs: { ...l.attrs, address: '' } })) });
    expect(rest.map(c => unnumbered(c.after))).toEqual(rest.map(c => unnumbered(c.before)));
    expect(rest.length).toBeLessThan(5);
  });
}
