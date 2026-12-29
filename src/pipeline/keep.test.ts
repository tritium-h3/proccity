// An edit to what the city is cut from keeps the blocks it leaves the same, and the city comes out exactly as if
// it had all been made again.
import { beforeAll, describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { centroid, containsPoint } from '../grammar/polygon.js';
import type { Candidates } from '../levels/types.js';
import { STAGES } from '../stages/index.js';
import { typeCandidates, type TerrainKind } from '../stages/districts/rules.js';
import { generate } from './generate.js';
import { cityKernel } from '../stages/kernel.js';
import { digestsOf, madeFrom, restored } from './keep.js';
import { again, gather, on } from './testing.js';

const at = (id: string) => STAGES.findIndex(s => s.id === id);
let base: CityDoc;
/** without what isn't the city: the last stages' numbers, and the digests */
const plain = (t: RegionNode): unknown => {
  const { made: _, ...data } = t.data ?? {}, { made: __, ...dataStage } = t.dataStage ?? {};
  return { ...t, data: t.kind === 'site' ? { roads: data.roads, streets: data.streets, sections: data.sections, junctions: data.junctions, furniture: data.furniture } : data, dataStage: t.kind === 'site' ? {} : dataStage, children: t.children.map(plain) };
};
const inIt = (n: RegionNode) => containsPoint(n.geometry.footprint, centroid(n.geometry.footprint));
const edited = (doc: CityDoc, from: string) => {
  const r = generate({ doc, fromStage: at(from), stages: STAGES, had: digestsOf(doc.tree) });
  return { ...r, tree: r.kept ? restored(r.tree, doc.tree, r.kept, STAGES) : r.tree };
};

beforeAll(() => {
  const d = { ...createCityDoc({ name: 'd', seed: 1, now: 'n', id: 'o', size: 5000, stages: STAGES }), generatedThrough: STAGES.length - 1 };
  base = { ...d, tree: generate({ doc: d, fromStage: 0, stages: STAGES }).tree };
  // with edits already made in it: a style on a building (no house: they have their own), stories on a lot, a zone's size of lots on a block
  const b = gather(base.tree, 'block').filter(x => !/R$/.test(String(x.attrs['block.zone']))).flatMap(x => gather(x, 'building')).filter(x => x.data?.building && inIt(x)), lots = gather(base.tree, 'lot').filter(l => l.children.length > 2 && inIt(l)), blocks = gather(base.tree, 'block').filter(x => x.children.length > 3 && inIt(x));
  const edit = (o: Override, from: string) => {
    const doc = { ...base, overrides: [...base.overrides, o] }, { part, tree } = again(doc, [o], at(from));
    base = { ...doc, tree, overrides: part.overrides };
  };
  edit(on(b[Math.floor(b.length / 3)], { 'building.style': 'stucco' }, 'b'), 'buildings');
  edit(on(lots[Math.floor(lots.length / 2)], { 'layout.parking': 'none' }, 'l'), 'layout');
  edit(on(blocks[Math.floor(blocks.length * 0.8)], { 'block.lot-size': 1.5 }, 'z'), 'lots');
  expect(base.overrides).toHaveLength(3);
}, 60_000);

describe('keeping what an edit leaves the same', { timeout: 60_000 }, () => {
  const check = (name: string, from: string, least: number, pick: () => Override) => it(name, () => {
    const o = pick(), doc = { ...base, overrides: [...base.overrides, o] };
    const part = edited(doc, from), whole = generate({ doc, fromStage: at(from), stages: STAGES });
    const blocks = gather(whole.tree, 'block').length;
    expect(part.kept?.length ?? 0).toBeGreaterThan(least * blocks);
    expect(part.kept?.length ?? 0).toBeLessThan(blocks);
    expect(plain(part.tree)).toEqual(plain(whole.tree));
    const ids = (os: Override[]) => os.map(x => x.id).sort();
    expect(ids(part.overrides)).toEqual(ids(whole.overrides));
    // what's kept is the very same
    const was = new Map(gather(base.tree, 'building').map(x => [x.id, x])), kept = new Set(part.kept);
    walk(part.tree, n => { if (n.kind === 'block' && kept.has(n.id)) for (const l of n.children) for (const c of l.children) if (c.kind === 'building' && was.get(c.id) !== c) throw new Error(`${c.id} was made again`); });
    // and undone it goes back, with any edit it had moved the ground from under
    const back = edited({ ...doc, tree: part.tree, overrides: base.overrides }, from);
    expect(plain(back.tree)).toEqual(plain(base.tree));
  });
  const sub = () => gather(base.tree, 'subdistrict').filter(s => s.children.length > 8 && inIt(s))[1];
  check('a density step', 'subdistricts', 0.2, () => on(sub(), { 'subdistrict.step': { min: 1, max: Math.max(1, Number(sub().attrs['subdistrict.step']) - 1) } }, 'u'));
  check('a size of blocks', 'blocks', 0.2, () => on(sub(), { 'subdistrict.block-size': 1.2 }, 'u'));
  check('the level of flat land', 'terrain', 0.5, () => {
    const f = gather(base.tree, 'flat').filter(x => inIt(x) && gather(x, 'block').length > 5)[2]; // (raising either of the others turns the arterials)
    return on(f, { 'region.elevation': Number(f.attrs['region.elevation']) + 6 }, 'u');
  });
  check('a district’s type', 'districts', 0, () => {
    const d = gather(base.tree, 'district').find(x => inIt(x) && gather(x, 'block').length > 5 && gather(x, 'block').length < 80)!;
    return on(d, { 'district.type': (typeCandidates(d.attrs.terrain as TerrainKind) as Extract<Candidates, { values: unknown }>).values.map(v => String(v.value)).find(v => v !== d.attrs['district.type'] && v !== 'undeveloped')! }, 'u');
  });
});

it('knows a block by everything it’s handed, but for its street’s numbers', () => {
  const block = gather(base.tree, 'block').find(b => b.data?.relief && b.children.length > 3 && inIt(b) && b.data.sides!.some(s => s.numbers))!;
  const with_ = (change: Partial<RegionNode>): string => {
    const swap = (n: RegionNode): RegionNode => (n.id === block.id ? { ...n, ...change } : block.id.startsWith(`${n.id}/`) ? { ...n, children: n.children.map(swap) } : n);
    const tree = swap(base.tree);
    return madeFrom(tree, base, STAGES, cityKernel({ tree, overrides: [], seed: 0, parameters: {} })).get(block.id)!;
  };
  const { relief, sides } = block.data!, same = with_({}), data = (d: Partial<RegionNode['data']>) => with_({ data: { ...block.data, ...d } });
  expect(data({ relief: { ...relief!, points: relief!.points.map(([x, z, h], i) => [x, z, i ? h : h + 1]) } }), 'the ground').not.toBe(same);
  expect(data({ sides: sides!.map((s, i) => (i ? s : { ...s, facing: 'open' as const, road: undefined })) }), 'a side').not.toBe(same);
  expect(with_({ attrs: { ...block.attrs, 'block.zone': 'XX' } }), 'its zone').not.toBe(same);
  expect(with_({ geometry: { ...block.geometry, footprint: block.geometry.footprint.map(p => p.map(r => r.map(([x, z]) => [x + 1, z] as [number, number]))) } }), 'its shape').not.toBe(same);
  expect(data({ sides: sides!.map(s => ({ ...s, ...(s.numbers ? { numbers: [s.numbers[0] + 100, s.numbers[1] + 100] as [number, number] } : {}) })) }), 'its numbers').toBe(same);
});
