// Making only what an edit reaches again: the city must come out as making all of it again would.
import { beforeAll, describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { ancestry, walk } from '../doc/tree.js';
import type { CityDoc, RegionNode } from '../doc/types.js';
import { STAGES } from '../stages/index.js';
import { possible, sheetOf } from '../editor/decisions.js';
import { declaredIn } from './declaredIn.js';
import { generate } from './generate.js';
import { pieceUnder, reach } from './within.js';
import { both, checking, gather, on } from './testing.js';

const LAYOUT = STAGES.findIndex(s => s.id === 'layout'), BUILDINGS = LAYOUT + 1, LOTS = LAYOUT - 1, BLOCKS = LAYOUT - 2;
let base: CityDoc;
beforeAll(() => {
  const d = { ...createCityDoc({ name: 'd', seed: 1, now: 'n', id: 'o', size: 5000, stages: STAGES }), generatedThrough: STAGES.length - 1 };
  base = { ...d, tree: generate({ doc: d, fromStage: 0, stages: STAGES }).tree };
  // a few sub-districts keep their blocks, so making it all again is quick
  const subs = gather(base.tree, 'subdistrict').sort((a, b) => b.children.length - a.children.length);
  const rows = subs.find(s => gather(s, 'block').some(b => b.data?.row?.['layout.party-wall'] === 'both'))!;
  const keep = new Set([subs[0], rows, subs.find(s => s !== subs[0] && s !== rows && s.children.length > 3 && s.children.length < 40)!]);
  for (const s of subs) if (!keep.has(s)) s.children = [];
  base.tree = generate({ doc: base, fromStage: LOTS, stages: STAGES }).tree;
}, 120_000);

describe('making part of the city again', { timeout: 120_000 }, () => {
  const check = checking(() => base, LAYOUT);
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
    const block = on(gather(base.tree, 'block')[0], { 'layout.party-wall': 'none' }, 'u');
    // the size of blocks cuts streets again, so it's never settled in place, alone or with a zone
    const cut = on(gather(base.tree, 'subdistrict').find(s => s.children.length)!, { 'subdistrict.block-size': 1.2 }, 'c');
    expect(reach(base, [cut], BLOCKS, STAGES)).toBeNull();
    expect(reach(base, [on(gather(base.tree, 'block')[0], { 'block.zone': 'HC' }, 'u'), cut], BLOCKS, STAGES)).toBeNull();
    expect(reach(base, [{ ...block, anchor: [1e6, 0] }], LAYOUT, STAGES)).toBeNull();
  });

  it('finds the piece an edit is on without going through the whole tree', () => {
    for (const b of withBuilding().slice(0, 50)) expect(pieceUnder(base.tree, on(b, {}, 'u'))).toBe(ancestry(base.tree, b.id).at(-1));
  });
});
