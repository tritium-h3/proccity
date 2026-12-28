// Making only what an edit reaches again: the city must come out as making all of it again would.
import { beforeAll, describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { ancestry, changedPieces, graft, walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { centroid } from '../grammar/polygon.js';
import type { Declarations } from '../levels/types.js';
import { STAGES } from '../stages/index.js';
import { possible, sheetOf } from '../editor/decisions.js';
import { declaredIn } from './declaredIn.js';
import { generate } from './generate.js';
import { cutDown, pieceUnder, reach } from './within.js';

const LAYOUT = STAGES.findIndex(s => s.id === 'layout'), BUILDINGS = LAYOUT + 1;
let base: CityDoc;
const gather = (tree: RegionNode, kind: string) => { const out: RegionNode[] = []; walk(tree, n => { if (n.kind === kind) out.push(n); }); return out; };
const on = (n: RegionNode, settings: Declarations, id: string, piece?: string): Override => ({ id, stage: n.stage, kind: n.kind, anchor: centroid(n.geometry.footprint), ...(piece ? { piece } : {}), settings, createdAt: `2026-12-27T00:00:0${id.length}Z` });
const sorted = (os: Override[]) => [...os].sort((a, b) => a.id.localeCompare(b.id));
/** without the city's own stats, which only a whole run counts */
const bare = (t: RegionNode) => ({ ...t, data: undefined, dataStage: undefined });

/** The same edits made both ways, from the same city. */
function both(doc: CityDoc, changed: Override[], from: number) {
  const pieces = reach(doc, changed, from, STAGES)!;
  const { tree, within } = cutDown(doc.tree, pieces, STAGES[from]);
  // as it crosses to the worker
  const part = generate({ doc: structuredClone({ ...doc, tree }), fromStage: from, stages: STAGES, within });
  const whole = generate({ doc, fromStage: from, stages: STAGES });
  return { part, whole, tree: graft(doc.tree, part.redone!) };
}

beforeAll(() => {
  const d = { ...createCityDoc({ name: 'd', seed: 1, now: 'n', id: 'o', size: 5000, stages: STAGES }), generatedThrough: STAGES.length - 1 };
  base = { ...d, tree: generate({ doc: d, fromStage: 0, stages: STAGES }).tree };
  // a few sub-districts keep their blocks, so making it all again is quick
  const subs = gather(base.tree, 'subdistrict').sort((a, b) => b.children.length - a.children.length);
  const rows = subs.find(s => gather(s, 'block').some(b => b.data?.row?.['layout.party-wall'] === 'both'))!;
  const keep = new Set([subs[0], rows, subs.find(s => s !== subs[0] && s !== rows && s.children.length > 3 && s.children.length < 40)!]);
  for (const s of subs) if (!keep.has(s)) s.children = [];
  base.tree = generate({ doc: base, fromStage: LAYOUT, stages: STAGES }).tree;
}, 120_000);

describe('making part of the city again', { timeout: 120_000 }, () => {
  const check = (name: string, from: number, pick: () => Override[], already: () => Override[] = () => []) => it(name, () => {
    let doc = base;
    if (already().length) { const r = generate({ doc: { ...base, overrides: already() }, fromStage: LAYOUT, stages: STAGES }); doc = { ...base, tree: r.tree, overrides: r.overrides }; }
    const changed = pick();
    const { part, whole, tree } = both({ ...doc, overrides: [...doc.overrides.filter(o => !changed.some(c => c.id === o.id)), ...changed] }, changed, from);
    expect(bare(tree)).toEqual(bare(whole.tree));
    expect(sorted(part.overrides)).toEqual(sorted(whole.overrides));
    const mine = (ds: typeof part.dropped) => ds.filter(d => changed.some(c => c.id === d.override.id));
    expect(mine(part.dropped)).toEqual(mine(whole.dropped));
    // and nothing else is touched
    expect(changedPieces(doc.tree, tree).map(c => c.after)).toEqual(part.redone);
  });
  const withBuilding = (role = 'main') => gather(base.tree, 'building').filter(b => b.data?.building && b.attrs.role === role);
  const inRow = () => gather(base.tree, 'block').find(b => b.data?.row?.['layout.party-wall'] === 'both')!;

  check('a wall color on a building', BUILDINGS, () => [on(withBuilding()[5], { 'wall.color': 'brick' }, 'u')]);
  check('a style on a building', BUILDINGS, () => [on(withBuilding()[40], { 'building.style': 'stucco' }, 'u')]);
  check('a color on a wall inside one', BUILDINGS, () => [on(withBuilding()[9], { 'wall.color': 'sage' }, 'u', 'story:0/wall:front')]);
  check('parking on a lot', LAYOUT, () => [on(gather(base.tree, 'lot').find(l => l.children.length > 2)!, { 'layout.parking': 'none' }, 'u')]);
  check('a setback on a row’s lot', LAYOUT, () => [on(inRow().children.find(l => l.kind === 'lot')!, { 'layout.setback': 6 }, 'u')]);
  check('stories on a row’s lot', LAYOUT, () => [on(inRow().children.find(l => l.kind === 'lot')!, { 'stack.home-stories': 6, 'stack.office-stories': 6 }, 'u')]);
  check('no rows on a block', LAYOUT, () => [on(inRow(), { 'layout.party-wall': 'none' }, 'u')]);
  check('a style on a sub-district', LAYOUT, () => [on(gather(base.tree, 'subdistrict').find(s => s.children.length > 3)!, { 'building.style': 'craftsman' }, 'u')]);
  check('one that fits nothing', BUILDINGS, () => [on(withBuilding('garage')[0], { 'roof.parapet': 0.5 }, 'u')]);
  check('a second edit, beside others elsewhere', BUILDINGS, () => [on(withBuilding()[60], { 'wall.color': 'brick' }, 'uu')],
    () => {
      const styled = gather(base.tree, 'subdistrict').find(s => s.children.length > 3)!;
      return [on(withBuilding().find(b => !b.id.startsWith(`${styled.id}/`))!, { 'wall.color': 'brick' }, 'u'), on(styled, { 'building.style': 'craftsman' }, 'uuu')];
    });

  it('builds the stories declared on a row’s lot over the row’s height, and touches no other lot', () => {
    const lot = gather(base.tree, 'block').filter(b => /R$/.test(String(b.attrs['block.zone'])) && String(b.attrs['block.zone']).startsWith('HC') && b.data?.row?.['layout.party-wall'] === 'both')
      .flatMap(b => b.children).find(l => l.children.some(c => c.data?.building))!;
    const o = on(lot, { 'stack.home-stories': 6 }, 'u'), { part, tree } = both({ ...base, overrides: [o] }, [o], LAYOUT);
    expect(part.overrides).toHaveLength(1);
    expect(part.dropped).toEqual([]);
    const after = gather(tree, 'lot').find(l => l.id === lot.id)!, was = Number(lot.children.find(c => c.kind === 'building')!.attrs.height);
    const tall = Number(after.children.find(c => c.kind === 'building')!.attrs.height);
    expect(was).toBeLessThan(14);
    expect(tall).toBeGreaterThan(6 * 2.8 + 4);
    expect(tall).toBeLessThan(6 * 3.2 + 10 + 1.5);
    expect(after.children.find(c => c.kind === 'building')!.data?.building).toBeDefined();
    // the inspector still tells the row's height it goes over
    const doc = { ...base, tree, overrides: part.overrides }, row = sheetOf(doc, after, declaredIn(doc, STAGES)).here.find(r => r.entry.key === 'stack.home-stories')!;
    const block = ancestry(tree, lot.id).at(-2)!;
    expect(row).toMatchObject({ mine: 6, value: 6, linked: [{ name: 'layout.height', value: block.data!.row!['layout.height'], from: { id: block.id, by: 'rule' } }] });
    expect([possible(row.options, 6), possible(row.wider, 6)]).toEqual([false, true]);
    const others = (t: RegionNode) => gather(t, 'building').filter(b => !b.id.startsWith(`${lot.id}/`));
    expect(others(tree)).toEqual(others(base.tree));
  });

  it('leaves no note of a value it removed', () => {
    const o = on(withBuilding('garage')[0], { 'roof.parapet': 0.5 }, 'u');
    const { part, whole, tree } = both({ ...base, overrides: [o] }, [o], BUILDINGS);
    for (const [r, t] of [[part, tree], [whole, whole.tree]] as const) if (!r.overrides.length)
      walk(t, n => expect(n.data?.gaveWay ?? []).toEqual([]));
  });

  it('makes the whole city again where an edit reaches past its blocks', () => {
    const block = on(gather(base.tree, 'block')[0], { 'block.zone': 'LR' }, 'u');
    expect(reach(base, [block], LAYOUT - 2, STAGES)).toBeNull();
    expect(reach(base, [{ ...block, anchor: [1e6, 0] }], LAYOUT, STAGES)).toBeNull();
  });

  it('finds the piece an edit is on without going through the whole tree', () => {
    for (const b of withBuilding().slice(0, 50)) expect(pieceUnder(base.tree, on(b, {}, 'u'))).toBe(ancestry(base.tree, b.id).at(-1));
  });
});
