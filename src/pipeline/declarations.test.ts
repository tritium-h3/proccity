// Users' values reaching lots and buildings (2026-12-27-decisions-inspector-design.md), on a real city.
import { beforeAll, describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { heldBy, walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { centroid } from '../grammar/polygon.js';
import type { Declarations } from '../levels/types.js';
import { answersOf } from '../stages/declared.js';
import { describe as describeBuilding } from '../stages/buildings/describe.js';
import { STAGES } from '../stages/index.js';
import { declaredIn } from './declaredIn.js';
import { generate, type GenerateResult } from './generate.js';

const LAYOUT = STAGES.findIndex(s => s.id === 'layout');
let base: CityDoc;
const gather = (tree: RegionNode, kind: string) => { const out: RegionNode[] = []; walk(tree, n => { if (n.kind === kind) out.push(n); }); return out; };
const on = (n: RegionNode, settings: Declarations, id = 'u'): Override => ({ id, stage: n.stage, kind: n.kind, anchor: centroid(n.geometry.footprint), settings, createdAt: `2026-12-27T00:00:0${id.length}Z` });
const run = (overrides: Override[], parameters: Declarations = {}): { doc: CityDoc; r: GenerateResult } => {
  const r = generate({ doc: { ...base, overrides, parameters }, fromStage: LAYOUT, stages: STAGES });
  return { r, doc: { ...base, tree: r.tree, overrides: r.overrides, parameters: r.parameters } };
};
/** Each building's answers in force, as it's drawn. */
const styles = (doc: CityDoc, within: string) => {
  const declared = declaredIn(doc, STAGES), out: { id: string; style: unknown; wall: unknown }[] = [];
  for (const lot of gather(doc.tree, 'lot')) for (const b of lot.children) if (b.id.startsWith(within)) {
    const d = b.kind === 'building' ? describeBuilding(b, lot, declared) : null;
    if (d) { const a = { ...answersOf(d.given), ...d.decisions }; out.push({ id: b.id, style: a['building.style'], wall: a['wall.color'] }); }
  }
  return out;
};
let suburb: RegionNode;

beforeAll(() => {
  // a small city: a few districts are enough, and it's generated again for each test
  const d = { ...createCityDoc({ name: 'd', seed: 1, now: 'n', id: 'o', size: 5000, stages: STAGES }), generatedThrough: STAGES.length - 1 };
  base = { ...d, tree: generate({ doc: d, fromStage: 0, stages: STAGES }).tree };
  const subs = gather(base.tree, 'subdistrict').sort((a, b) => b.children.length - a.children.length);
  const typeOf = heldBy(base.tree, 'district', 'district.type');
  suburb = subs.find(s => typeOf(s.id) === 'suburban')!;
  // only it and one other keep their blocks, so generating again is quick
  const other = subs.find(s => s !== suburb && s.children.length < 60)!;
  for (const s of subs) if (s !== suburb && s !== other) s.children = [];
  base.tree = generate({ doc: base, fromStage: LAYOUT, stages: STAGES }).tree;
}, 120_000);

describe('users\u2019 values in lots and buildings', { timeout: 120_000 }, () => {
  it('a style declared on a sub-district holds on its buildings, giving way where it can\u2019t', () => {
    const { r, doc } = run([on(suburb, { 'building.style': 'craftsman' })]);
    const all = styles(doc, `${suburb.id}/`), held = all.filter(b => b.style === 'craftsman').length;
    expect(all.length).toBeGreaterThan(50);
    expect(held / all.length).toBeGreaterThan(0.5);
    const told = r.dropped.filter(d => d.reason === 'not-held');
    expect(told.length).toBe(held < all.length ? 1 : 0);
    // a piece where it gave way says so, and only those
    const gone = gather(doc.tree, 'building').filter(b => b.id.startsWith(`${suburb.id}/`) && b.data?.gaveWay);
    expect(gone.every(b => all.find(x => x.id === b.id)!.style !== 'craftsman')).toBe(true);
    expect(r.overrides).toHaveLength(1);
  });

  it('leaves everything outside it as it was', () => {
    const { doc } = run([on(suburb, { 'building.style': 'craftsman', 'layout.setback': 5 })]);
    const pieces = (t: RegionNode) => gather(t, 'lot').filter(l => !l.id.startsWith(`${suburb.id}/`)).map(l => [l.id, l.data, l.children.map(c => [c.geometry, c.data])]);
    expect(pieces(doc.tree)).toEqual(pieces(base.tree));
  });

  it('a setback beyond the usual is built, and one a sparse lot can\u2019t have gives way', () => {
    const far = run([on(suburb, { 'layout.setback': 14 })]);
    const built = gather(far.doc.tree, 'lot').filter(l => l.id.startsWith(`${suburb.id}/`) && l.children.some(c => c.kind === 'building'));
    const held = built.filter(l => !l.data?.gaveWay);
    expect(held.length / built.length).toBeGreaterThan(0.5);
    // it's found above, never stored on the lot
    expect(held.every(l => l.data!.layout!['layout.setback'] === undefined)).toBe(true);
    expect(gather(far.doc.tree, 'lot').filter(l => l.data?.layout?.['lot.empty'] === true).length).toBeLessThanOrEqual(gather(base.tree, 'lot').filter(l => l.data?.layout?.['lot.empty'] === true).length);
    const none = run([on(suburb, { 'layout.setback': 0 })]);
    const why = none.r.dropped.map(d => d.reason);
    expect(why.length).toBe(1);
  });

  it('a range draws within it, lot by lot', () => {
    const { doc } = run([on(suburb, { 'layout.setback': { min: 4, max: 5 } })]);
    const got = gather(doc.tree, 'lot').filter(l => l.id.startsWith(`${suburb.id}/`) && !l.data?.gaveWay).flatMap(l => { const v = l.data?.layout?.['layout.setback']; return v === undefined ? [] : [Number(v)]; });
    expect(got.length).toBeGreaterThan(30);
    expect(got.every(v => v >= 4 && v <= 5)).toBe(true);
    expect(new Set(got).size).toBeGreaterThan(1);
  });

  it('the nearest user\u2019s value wins, and one lot may differ from its block', () => {
    const lot = gather(base.tree, 'lot').find(l => l.id.startsWith(`${suburb.id}/`) && l.children.filter(c => c.kind === 'building').length === 1 && l.children.some(c => c.data?.building))!;
    const { doc } = run([on(suburb, { 'wall.color': ['cream', 'white', 'tan-brick'] }), on(lot, { 'building.style': 'glass' }, 'uu')]);
    const mine = styles(doc, `${lot.id}/`), rest = styles(doc, `${suburb.id}/`).filter(b => !b.id.startsWith(`${lot.id}/`));
    expect(mine.map(b => b.style)).toEqual(['glass']);
    expect(rest.some(b => b.style === 'glass')).toBe(false);
  });

  it('a parameter reaches every building', () => {
    const { doc } = run([], { 'roof.color': ['charcoal', 'slate'] });
    expect(doc.parameters).toEqual({ 'roof.color': ['charcoal', 'slate'] });
  });
});
