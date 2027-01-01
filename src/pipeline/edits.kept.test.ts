// An edit to what the city is cut from keeps the blocks it leaves the same, and the city comes out exactly as if
// it had all been made again.
import { beforeAll, describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { ancestry, walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { centroid, containsPoint } from '../grammar/polygon.js';
import type { Candidates } from '../levels/types.js';
import { STAGES } from '../stages/index.js';
import { typeCandidates, type TerrainKind } from '../stages/districts/rules.js';
import { generate } from './generate.js';
import { blocksOf, Landed, Made } from './blocks.js';
import { declared, edited, gather, on, plain, remade, told } from './testing.js';

const at = (id: string) => STAGES.findIndex(s => s.id === id);
let base: CityDoc;
const inIt = (n: RegionNode) => containsPoint(n.geometry.footprint, centroid(n.geometry.footprint));
beforeAll(() => {
  const d = { ...createCityDoc({ name: 'd', seed: 4, now: 'n', id: 'o', size: 5000, stages: STAGES }), generatedThrough: STAGES.length - 1 };
  base = { ...d, tree: generate({ doc: d, fromStage: 0, stages: STAGES }).tree };
  // with edits already made in it: a style on a building (no house: they have their own), stories on a lot, a zone's size of lots on a block
  const b = gather(base.tree, 'block').filter(x => !/R$/.test(String(x.attrs['block.zone']))).flatMap(x => gather(x, 'building')).filter(x => x.data?.building && inIt(x)), lots = gather(base.tree, 'lot').filter(l => l.children.length > 2 && inIt(l)), blocks = gather(base.tree, 'block').filter(x => x.children.length > 3 && inIt(x));
  const edit = (o: Override) => { base = edited(base, { ...base, overrides: [...base.overrides, o] })!.doc; };
  edit(on(b[Math.floor(b.length / 3)], { 'building.style': 'stucco' }, 'b'));
  edit(on(lots[Math.floor(lots.length / 2)], { 'layout.parking': 'none' }, 'l'));
  edit(on(blocks[Math.floor(blocks.length * 0.8)], { 'block.lot-size': 1.5 }, 'z'));
  expect(base.overrides).toHaveLength(3);
}, 60_000);

describe('keeping what an edit leaves the same', { timeout: 60_000 }, () => {
  const check = (name: string, from: string, least: number, mostDivided: number, pick: () => Override) => it(name, () => {
    const o = pick(), doc = { ...base, overrides: [...base.overrides, o] };
    const part = edited(base, doc)!, whole = remade(doc, base, at(from)), left = part.result.kept;
    const blocks = gather(whole.doc.tree, 'block').length;
    expect(left.length).toBeGreaterThan(least * blocks);
    expect(left.length).toBeLessThan(blocks);
    // only the sub-districts handed something else are divided again
    const had = new Map(gather(base.tree, 'subdistrict').map(x => [x.id, x.data?.handed])), subs = gather(part.doc.tree, 'subdistrict').filter(x => x.data?.handed), again = subs.filter(x => had.get(x.id) !== x.data!.handed).length;
    expect(again).toBeGreaterThan(0);
    expect(again).toBeLessThanOrEqual(mostDivided * subs.length);
    expect(plain(part.doc.tree)).toEqual(plain(whole.doc.tree));
    expect(declared(part.doc)).toEqual(declared(whole.doc));
    expect(told(part.result)).toEqual(told(whole.result));
    // what's kept is the very same
    const was = new Map(gather(base.tree, 'building').map(x => [x.id, x])), kept = new Set(left);
    walk(part.doc.tree, n => { if (n.kind === 'block' && kept.has(n.id)) for (const l of n.children) for (const c of l.children) if (c.kind === 'building' && was.get(c.id) !== c) throw new Error(`${c.id} was made again`); });
    // and undone it goes back, with any edit it had moved the ground from under
    const back = edited(part.doc, { ...part.doc, overrides: base.overrides })!;
    expect(plain(back.doc.tree)).toEqual(plain(base.tree));
  });
  // (a financial one: they come in two steps, each of which the other may be)
  const sub = () => gather(base.tree, 'subdistrict').filter(s => s.children.length > 8 && Number(s.attrs['subdistrict.step']) >= 8 && inIt(s))[1];
  check('a density step', 'subdistricts', 0.2, 0.5, () => on(sub(), { 'subdistrict.step': Number(sub().attrs['subdistrict.step']) === 9 ? 8 : 9 }, 'u'));
  check('a size of blocks', 'blocks', 0.2, 0.5, () => on(sub(), { 'subdistrict.block-size': 1.2 }, 'u'));
  check('the level of flat land', 'terrain', 0.5, 0.5, () => {
    const f = gather(base.tree, 'flat').filter(x => inIt(x) && gather(x, 'block').length > 5)[6]; // (raising some of the others turns the arterials)
    return on(f, { 'region.elevation': Number(f.attrs['region.elevation']) + 6 }, 'u');
  });
  check('a district’s type', 'districts', 0, 1, () => {
    const d = gather(base.tree, 'district').find(x => inIt(x) && gather(x, 'block').length > 5 && gather(x, 'block').length < 80)!;
    return on(d, { 'district.type': (typeCandidates(d.attrs.terrain as TerrainKind) as Extract<Candidates, { values: unknown }>).values.map(v => String(v.value)).find(v => v !== d.attrs['district.type'] && v !== 'countryside')! }, 'u');
  });
});

it('knows a block by everything it’s handed, but for its streets’ names and numbers', () => {
  const block = gather(base.tree, 'block').find(b => b.data?.relief && b.children.length > 3 && inIt(b) && b.data.sides!.some(s => s.numbers))!;
  const above = ancestry(base.tree, block.id).slice(0, -1), all = blocksOf(base, STAGES);
  const with_ = (change: Partial<RegionNode>, up = above) => Made.under(up, { ...block, ...change }, [], new Landed(), all, 0).handed;
  const { relief, sides } = block.data!, same = with_({}), data = (d: Partial<RegionNode['data']>) => with_({ data: { ...block.data, ...d } });
  expect(data({ relief: { ...relief!, points: relief!.points.map(([x, z, h], i) => [x, z, i ? h : h + 1]) } }), 'the ground').not.toBe(same);
  expect(data({ sides: sides!.map((s, i) => (i ? s : { ...s, facing: 'open' as const, road: undefined })) }), 'a side').not.toBe(same);
  expect(with_({}, above.map(n => (n.kind === 'district' ? { ...n, attrs: { ...n.attrs, 'district.type': 'rural' } } : n))), 'its district’s type').not.toBe(with_({}, above.map(n => (n.kind === 'district' ? { ...n, attrs: { ...n.attrs, 'district.type': 'urban' } } : n))));
  expect(with_({}, above.map(n => ({ ...n, attrs: { ...n.attrs, districtName: 'Elsewhere' } }))), 'what it isn’t told').toBe(same);
  expect(with_({ geometry: { ...block.geometry, footprint: block.geometry.footprint.map(p => p.map(r => r.map(([x, z]) => [x + 1, z] as [number, number]))) } }), 'its shape').not.toBe(same);
  expect(data({ sides: sides!.map(s => ({ ...s, ...(s.road ? { road: `x${s.road}`, street: `${s.street} North` } : {}) })) }), 'its streets’ names').toBe(same);
  expect(data({ sides: sides!.map(s => ({ ...s, ...(s.numbers ? { numbers: [s.numbers[0] + 100, s.numbers[1] + 100] as [number, number] } : {}) })) }), 'its numbers').toBe(same);
});
