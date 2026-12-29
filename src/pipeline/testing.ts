// Edits made as the page makes them, checked against making the whole city again (`anyEdit*`, `edits*.test.ts`).
import { expect, it } from 'vitest';
import { changedPieces, walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { editStateOf, rework } from '../editor/history.js';
import { centroid } from '../grammar/polygon.js';
import type { Declarations } from '../levels/types.js';
import { STAGES } from '../stages/index.js';
import type { Stage } from '../stages/types.js';
import { answer, ask, piecesUnder, type Answer, type Work } from './edit.js';
import { generate, type GenerateResult } from './generate.js';
import { toldOf } from './reports.js';

export const gather = (tree: RegionNode, kind: string) => { const out: RegionNode[] = []; walk(tree, n => { if (n.kind === kind) out.push(n); }); return out; };
export const on = (n: RegionNode, settings: Declarations, id: string, piece?: string): Override => ({ id, stage: n.stage, kind: n.kind, anchor: centroid(n.geometry.footprint), ...(piece ? { piece } : {}), settings, createdAt: `2026-12-27T00:00:0${id.length}Z` });

/** An edit as the page makes it, worker and all. `was`: the city as it stood. Null: there's nothing to make again. */
export function edited(was: CityDoc, next: CityDoc, stages: Stage[] = STAGES): { doc: CityDoc; result: Omit<GenerateResult, 'tree'>; answer: Answer } | null {
  const work = rework(editStateOf(was), editStateOf(next), stages);
  if (!work) return null;
  return ran({ ...next, tree: was.tree }, { run: work.run, pieces: work.overrides && piecesUnder(was.tree, work.overrides) }, stages);
}
/** Some of a city's rules run again, as it crosses to the worker and back. */
export function ran(doc: CityDoc, work: Work, stages: Stage[] = STAGES): { doc: CityDoc; result: Omit<GenerateResult, 'tree'>; answer: Answer } {
  const { send, put } = ask(doc, work, stages), result = generate({ ...structuredClone(send), stages }), back = structuredClone(answer(result, work.run, stages));
  return { doc: { ...doc, tree: put(back), overrides: back.overrides, parameters: back.parameters }, result, answer: back };
}
/** The same city made from nothing, or from a stage on. `was`: the city as the user knows it. */
export function remade(doc: CityDoc, was: CityDoc = doc, fromStage = 0): { doc: CityDoc; result: GenerateResult } {
  const result = generate({ doc, fromStage, stages: STAGES, told: toldOf(was.tree) });
  return { doc: { ...doc, tree: result.tree, overrides: result.overrides, parameters: result.parameters }, result };
}

/** A tree without how long the stages took. */
export const plain = (n: RegionNode): unknown => {
  const timeless = ([k, v]: [string, unknown]) => [k, /[sS]tats$/.test(k) ? { ...(v as object), ms: 0 } : v];
  return { ...n, data: Object.fromEntries(Object.entries(n.data ?? {}).filter(([, v]) => v !== undefined).map(timeless)), dataStage: n.dataStage ?? {}, children: n.children.map(plain) };
};
export const declared = (d: CityDoc) => ({ overrides: [...d.overrides].sort((a, b) => a.id.localeCompare(b.id)), parameters: d.parameters });
export const told = (r: Pick<GenerateResult, 'dropped'>) => r.dropped.map(d => JSON.stringify({ ...d, places: undefined })).sort();

/** A test of an edit to a city, made both ways. `from`: the stage the whole city's is made from. */
export function checking(base: () => CityDoc, first: number) {
  return (name: string, from: number, pick: () => Override[], already: () => Override[] = () => []) => it(name, () => {
    const was = already().length ? remade({ ...base(), overrides: already() }, undefined, first).doc : base();
    const changed = pick(), next = { ...was, overrides: [...was.overrides.filter(o => !changed.some(c => c.id === o.id)), ...changed] };
    const part = edited(was, next)!, whole = remade(next, was, from);
    expect(plain(part.doc.tree)).toEqual(plain(whole.doc.tree));
    expect(declared(part.doc)).toEqual(declared(whole.doc));
    expect(told(part.result)).toEqual(told(whole.result));
    // and nothing else is touched
    const made = new Set(part.result.made);
    expect(changedPieces(was.tree, part.doc.tree).filter(c => { const at = (c.after ?? c.before)!.id; return ![...made].some(id => at === id || at.startsWith(`${id}/`)); })).toEqual([]);
  });
}
