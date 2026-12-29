// Any edit, made the way the editor makes it, against making the whole city again (2026-12-28-own-rules-design.md):
// each decision in the catalog is declared on a piece that can hold it, or on the whole city, then undone.
// `anyEdit.*.test.ts` share them out. VITE_EDITS=<n> tries other pieces and values.

import { createCityDoc } from '../doc/create.js';
import { ancestry, walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { editStateOf, rework } from '../editor/history.js';
import { pointIn } from '../editor/reselect.js';
import { DECISIONS } from '../levels/library.js';
import type { Declared, Entry } from '../levels/types.js';
import { CATALOG } from '../stages/catalog.js';
import { STAGES } from '../stages/index.js';
import { optionsAt } from '../stages/options.js';
import { settableOn, settingNamed } from '../stages/values.js';
import { ask } from './edit.js';
import { generate, type GenerateResult } from './generate.js';
import { createRng, stageSeed } from './seeds.js';
import { reach } from './within.js';

export interface Edit { name: string; /** its kind and id, or the city */ on: string; value: Declared; make(doc: CityDoc): CityDoc }

/** A small city with a bit of everything (a town core, a financial district and country), and edits made in it already:
 *  a style on a sub-district, bigger lots on a block, no parking on a lot, a color on a building. */
export function smallCity(seed = 2, size = 3000): CityDoc {
  const doc = { ...createCityDoc({ name: 'any', seed, now: 'n', id: 'o', size, stages: STAGES }), generatedThrough: STAGES.length - 1 };
  const { tree } = generate({ doc, fromStage: 0, stages: STAGES }), all: RegionNode[] = [];
  walk(tree, n => { all.push(n); });
  const first = (kind: string, among: (n: RegionNode) => boolean) => { const l = all.filter(n => n.kind === kind && among(n)); return l[Math.floor(l.length / 3)]; };
  const lots = (n: RegionNode) => n.children.filter(c => c.kind === 'lot').length, made: Override[] = [
    override(first('subdistrict', n => n.children.some(c => lots(c) > 2)), { 'building.style': ['stucco', 'colonial'] }, 'e1'),
    override(first('block', n => lots(n) > 3), { 'block.lot-size': 1.4 }, 'e2'),
    override(first('lot', n => n.children.length > 2), { 'layout.parking': 'none' }, 'e3'),
    override(first('building', n => !!n.data?.building), { 'wall.color': 'brick' }, 'e4'),
  ];
  return remade({ ...doc, tree, overrides: made }).doc;
}
const override = (n: RegionNode, settings: Override['settings'], id: string): Override => ({ id, stage: n.stage, kind: n.kind, anchor: pointIn(n), settings, createdAt: `2026-12-28T1${id === 'edit' ? 2 : 1}:00:00Z` });

/** The page's part of an edit: what's made again, and the city with it. `was`: the city as it stood. */
export function edited(was: CityDoc, next: CityDoc): { doc: CityDoc; result: GenerateResult; from: number; pieces: string[] | null } | null {
  const work = rework(editStateOf(was), editStateOf(next), STAGES);
  if (!work) return null;
  const pieces = work.overrides && reach(was, work.overrides, work.from, STAGES), { send, put } = ask({ ...next, tree: was.tree }, work.from, pieces, STAGES);
  const made = structuredClone(generate({ ...structuredClone(send), stages: STAGES })), tree = put(made);
  return { doc: { ...next, tree, overrides: made.overrides, parameters: made.parameters }, result: { ...made, tree }, from: work.from, pieces };
}
/** The same city made from nothing. */
export function remade(doc: CityDoc): { doc: CityDoc; result: GenerateResult } {
  const result = generate({ doc, fromStage: 0, stages: STAGES });
  return { doc: { ...doc, tree: result.tree, overrides: result.overrides, parameters: result.parameters }, result };
}

const STRUCTURES: ReadonlySet<string> = new Set(DECISIONS.map(e => e.key));
/** One edit of each decision, of a kind of piece and a value drawn for it. */
export function edits(city: CityDoc, sweep = 0): Edit[] {
  const byKind = new Map<string, RegionNode[]>();
  walk(city.tree, n => { const l = byKind.get(n.kind); if (l) l.push(n); else byKind.set(n.kind, [n]); });
  return [...CATALOG.values()].filter(e => e.type !== 'text' && !e.display && settingNamed(STAGES, e.key)).flatMap(e => {
    const rng = createRng(stageSeed(sweep, `any:${e.key}`, 0)), pick = <T>(l: T[]) => l[Math.floor(rng() * l.length)];
    // (on a piece that has it or holds one that does, so that something comes of it)
    const kinds = [...byKind.keys()].filter(k => settableOn(e, k) && byKind.get(k)!.some(n => uses(n, e.key)));
    if (!kinds.length) return [];
    const kind = pick(['city', ...kinds, ...kinds]), node = kind === 'city' ? undefined : pick(byKind.get(kind)!.filter(n => uses(n, e.key))), value = valueFor(e, node && ancestry(city.tree, node.id), rng);
    if (value === undefined) return [];
    const o: Override | undefined = node && override(node, { [e.key]: value }, 'edit');
    return [{ name: e.key, on: node ? `${kind} ${node.id}` : 'the city', value, make: (d: CityDoc) => (o ? { ...d, overrides: [...d.overrides, o] } : { ...d, parameters: { ...d.parameters, [e.key]: value } }) }];
  });
}

/** Edits one decision at a time wouldn't try: each flat raised a little, so that slopes change under blocks that stay;
 *  and two made in one run, as quick ones are, one high up and one of those already there taken back. */
export function moreEdits(city: CityDoc): Edit[] {
  const flats: RegionNode[] = [], subs: RegionNode[] = [];
  walk(city.tree, n => { if (n.kind === 'flat') flats.push(n); if (n.kind === 'subdistrict' && n.children.length > 3) subs.push(n); });
  const raised = flats.flatMap(n => [-1, 1, 3].map((up): Edit => {
    const value = Number(n.attrs['region.elevation']) + up;
    return { name: 'region.elevation', on: `flat ${n.id}`, value, make: d => ({ ...d, overrides: [...d.overrides, override(n, { 'region.elevation': value }, 'edit')] }) };
  }));
  const both = city.overrides.map((was, i): Edit => {
    const n = subs[i % subs.length];
    return { name: 'subdistrict.block-size', on: `subdistrict ${n.id}, with ${was.id} taken back`, value: 0.9, make: d => ({ ...d, overrides: [...d.overrides.filter(o => o.id !== was.id), override(n, { 'subdistrict.block-size': 0.9 }, 'edit')] }) };
  });
  return [...raised, ...both];
}

/** Whether a decision matters on a piece: one made there or below, or a setting of the blocks there. */
function uses(n: RegionNode, name: string): boolean {
  const step = /^subdistrict\..*-(\d)$/.exec(name)?.[1];
  let found = false;
  walk(n, x => {
    if (found) return;
    const made = { ...x.attrs, ...x.data?.layout, ...x.data?.row, ...x.data?.alike, ...x.data?.building?.decisions };
    found = name in made || (step ? made['subdistrict.step'] === Number(step) : !STRUCTURES.has(name) && ['block', 'arterial', 'collector', 'local'].includes(x.kind));
  });
  return found;
}

/** What a piece could take where that's known, or anything the decision could be; now and then a limit. */
function valueFor(e: Entry, path: RegionNode[] | undefined, rng: () => number): Declared | undefined {
  const c = path && optionsAt(path, e.key), now = path?.at(-1)!.attrs[e.key], pick = <T>(l: T[]) => l[Math.floor(rng() * l.length)], limit = rng() < 0.25;
  if (c && 'values' in c) { const vs = c.values.map(v => v.value).filter(v => v !== now); return vs.length ? pick(vs) : undefined; }
  switch (e.type) {
    case 'boolean': return typeof now === 'boolean' ? !now : rng() < 0.5;
    case 'choice': {
      if (e.perPiece || !e.options.length) return undefined;
      const vs = e.options.map(o => o.value).filter(v => v !== now);
      return limit && vs.length > 2 ? [vs[0], vs[vs.length - 1]] : pick(vs);
    }
    case 'number': {
      const { min, max, step } = c && 'min' in c ? c : e, steps = Math.round((max - min) / step), at = () => Number((min + step * Math.floor(rng() * (steps + 1))).toFixed(6));
      if (!limit) return at();
      const a = at(), b = at();
      return { min: Math.min(a, b), max: Math.max(a, b) };
    }
    default: return undefined;
  }
}
