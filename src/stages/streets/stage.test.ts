import { beforeAll, describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { findById, walk } from '../../doc/tree.js';
import type { CityDoc, Override, RegionNode, StreetSection } from '../../doc/types.js';
import { footOn, lengthOf, pointAt } from '../../grammar/line.js';
import { bounds } from '../../grammar/polygon.js';
import { insideStreet, onRoute, sheetOf } from '../../editor/decisions.js';
import { pointIn } from '../../editor/reselect.js';
import type { Declarations } from '../../levels/types.js';
import { streetParts } from '../../naming/streetParts.js';
import { declaredIn } from '../../pipeline/declaredIn.js';
import { generate } from '../../pipeline/generate.js';
import { rework, editStateOf } from '../../editor/history.js';
import { ask } from '../../pipeline/edit.js';
import { NOTHING } from '../../pipeline/run.js';
import { ran } from '../../pipeline/testing.js';
import { StreetPaint } from '../../scene/streets/paint.js';
import { STAGES } from '../index.js';
import { roadsOf, stripsOf } from './declared.js';
import { blocksOf } from './links.js';
import { section } from './section.js';

const BLOCKS = STAGES.findIndex(s => s.id === 'blocks'), LAST = STAGES.findIndex(s => s.id === 'streets');
let doc: CityDoc;
const make = (d: CityDoc) => { const r = ran(d, { run: { ...NOTHING, site: LAST }, pieces: null }); return { ...r.result, doc: r.doc }; };
const on = (n: RegionNode, settings: Declarations, piece?: string, id = 'u'): Override => ({ id, ...(piece ? { piece } : {}), stage: n.stage, kind: n.kind, anchor: pointIn(n), settings, createdAt: '2026-12-27T00:00:00Z' });
const sections = (d: CityDoc) => { const out: StreetSection[] = []; walk(d.tree, n => { out.push(...n.data?.sections ?? []); }); return out; };
const answers = (d: CityDoc) => new Map([...blocksOf(d.tree).answers].map(([id, x]) => [id, x['junction.control']]));
const holding = (d: CityDoc, n: RegionNode) => sections(d).find(s => s.roads.includes(roadsOf(n)[0]))!;
const strips = (kind: string) => { const out: RegionNode[] = []; walk(doc.tree, n => { if (n.kind === kind) out.push(n); }); return out; };

beforeAll(() => {
  const d: CityDoc = { ...createCityDoc({ name: 'd', seed: 1, now: 'n', id: 'o', size: 5000, stages: STAGES }), generatedThrough: BLOCKS };
  const tree = generate({ doc: d, fromStage: 0, stages: STAGES }).tree;
  doc = make({ ...d, generatedThrough: LAST, tree }).doc;
}, 120_000);

describe('the streets stage', () => {
  it('reads nothing the stages after the blocks make', () => {
    const { send } = ask(doc, { run: { ...NOTHING, site: LAST }, pieces: null }, STAGES);
    walk(send.doc.tree, n => { if (n.kind === 'block') expect(n.children).toEqual([]); });
  });
  it('never has one street lie along another', () => {
    const roads = [...blocksOf(doc.tree).net.roads.values()].map(r => ({ r, b: bounds([[r.line]]) }));
    for (const { r, b } of roads) for (const { r: o, b: c } of roads) {
      if (o === r || o.category === 'A' || r.category === 'A' || b.minX > c.maxX + 4 || c.minX > b.maxX + 4 || b.minZ > c.maxZ + 4 || c.minZ > b.maxZ + 4) continue;
      let beside = 0;
      for (let t = 2.5; t < lengthOf(r.line); t += 5) if (footOn(o.line, pointAt(r.line, t)).d < 4) beside += 5;
      expect(beside, `${r.id} on ${o.id}`).toBeLessThanOrEqual(20);
    }
  });
  it('gives every road one cross-section that fills it', () => {
    const seen = sections(doc).flatMap(s => s.roads);
    expect(new Set(seen).size).toBe(seen.length);
    expect(new Set(seen)).toEqual(new Set(stripsOf(doc.tree).byRoad.keys()));
    const { byRoad } = stripsOf(doc.tree);
    for (const s of sections(doc)) {
      expect(section(s.category, s.width, s.decisions).parts.at(-1)!.to).toBeCloseTo(s.width / 2);
      // a street may go from a collector to a local road: each at its own width
      for (const r of s.roads) for (const n of byRoad.get(r)!) expect(n.on.attrs.width).toBe(s.width);
    }
  });
  it('leaves sidewalks out only in far rural land', () => {
    for (const s of sections(doc)) if (s.decisions['street.sidewalk'] === 'none') expect(s.type).toBe('rural');
    expect(sections(doc).some(s => s.decisions['street.sidewalk'] === 'both')).toBe(true);
  });
  it('keeps one lane count along a street', () => {
    const route = new Map([...stripsOf(doc.tree).byRoute].flatMap(([k, ns]) => ns.flatMap(n => roadsOf(n).map(r => [r, k] as const))));
    const lanes = new Map<string, unknown>();
    for (const s of sections(doc)) { const k = `${route.get(s.roads[0])}|${s.category}`; if (lanes.has(k)) expect(s.decisions['street.lanes']).toBe(lanes.get(k)); lanes.set(k, s.decisions['street.lanes']); }
  });
  // a street through several places, made of several roads in one of them
  const through = () => { const ns = [...stripsOf(doc.tree).byRoute.values()].find(l => l.length > 1 && l.every(n => n.kind === 'local' && holding(doc, n).decisions['street.sidewalk'] === 'both') && l.some(n => roadsOf(n).length > 1))!; return { ns, n: ns.find(x => roadsOf(x).length > 1)! }; };
  it('holds what a street’s pieces share along the whole of it, whichever it’s set on', () => {
    const { ns, n } = through(), was = Number(holding(doc, n).decisions['street.lane-width']), width = was === 3 ? 3.2 : 3;
    const next = make({ ...doc, overrides: [on(n, { 'street.lane-width': width })] });
    expect(next.dropped).toEqual([]);
    for (const x of ns) {
      expect(holding(next.doc, x).decisions['street.lane-width']).toBe(width);
      expect(sheetOf(next.doc, findById(next.doc.tree, x.id)!, declaredIn(next.doc, STAGES)).here.find(r => r.entry.key === 'street.lane-width')).toMatchObject({ value: width, mine: width, source: 'here' });
      expect(onRoute(next.doc, x, 'street.lane-width')?.id).toBe('u');
    }
  });
  it('holds the rest on the piece it’s set on, and nowhere else', () => {
    const { ns, n } = through(), next = make({ ...doc, overrides: [on(n, { 'street.sidewalk': 'one' })] });
    expect(next.dropped).toEqual([]);
    const mine = new Set(roadsOf(n)), answer = (d: CityDoc) => new Map(sections(d).flatMap(s => s.roads.map(r => [r, s.decisions] as const)));
    for (const r of mine) expect(answer(next.doc).get(r)!['street.sidewalk']).toBe('one');
    for (const x of ns) if (x !== n) for (const r of roadsOf(x)) expect(answer(next.doc).get(r)).toEqual(answer(doc).get(r));
    const route = new Set(ns.flatMap(roadsOf)), others = (d: CityDoc): StreetSection[] => sections(d).filter(s => !s.roads.some(r => route.has(r)));
    expect(others(next.doc)).toEqual(others(doc));
    // the inspector shows it as set there, and not on the street's other pieces
    const row = (x: RegionNode) => sheetOf(next.doc, findById(next.doc.tree, x.id)!, declaredIn(next.doc, STAGES)).here.find(r => r.entry.key === 'street.sidewalk')!;
    expect(row(n)).toMatchObject({ value: 'one', mine: 'one', source: 'here' });
    for (const x of ns) if (x !== n) { expect(row(x)).toMatchObject({ value: 'both', source: 'drawn' }); expect(onRoute(next.doc, x, 'street.sidewalk')).toBeUndefined(); }
    // only what differs is painted again
    const a = new StreetPaint(doc.tree), b = new StreetPaint(next.doc.tree), over = b.since(a);
    expect(over.size).toBeGreaterThan(0);
    expect(over.size).toBeLessThan(b.all().size / 5);
    expect(a.since(a).size).toBe(0);
  });
  it('holds what’s set on one half of a street along a district’s border for both, and tells the other where', () => {
    const land = [...stripsOf(doc.tree).byRoad.values()].find(l => l[0].on.kind === 'collector' && l.length > 1 && l.every(x => roadsOf(x.on).length === 1) && holding(doc, l[0].on).decisions['street.sidewalk'] === 'both')!;
    const [a, b] = land.map(l => l.on), next = make({ ...doc, overrides: [on(b, { 'street.sidewalk': 'one' })] }), row = (x: RegionNode) => sheetOf(next.doc, findById(next.doc.tree, x.id)!, declaredIn(next.doc, STAGES)).here.find(r => r.entry.key === 'street.sidewalk')!;
    expect(next.dropped).toEqual([]);
    expect(holding(next.doc, a).decisions['street.sidewalk']).toBe('one');
    expect(row(b)).toMatchObject({ value: 'one', mine: 'one', source: 'here' });
    expect(row(a)).toMatchObject({ value: 'one', source: 'above', from: { id: b.id, by: 'user' } });
    expect(row(a).mine).toBeUndefined();
    // its blocks are one half's, and the other lists them too
    const { blocks } = streetParts(doc.tree, b);
    expect(blocks.length).toBeGreaterThan(0);
    for (const x of blocks) expect(x.home.id).toBe(a.id);
  });
  it('holds a value set on a district on the streets through it', () => {
    const d = strips('district').find(n => strips('local').some(l => l.id.startsWith(`${n.id}/`) && holding(doc, l).decisions['street.sidewalk'] === 'both'))!;
    const next = make({ ...doc, overrides: [on(d, { 'street.planting': 'none' })] });
    const inside = new Set(strips('local').filter(l => l.id.startsWith(`${d.id}/`)).flatMap(roadsOf));
    for (const s of sections(next.doc)) if (s.roads.some(r => inside.has(r))) expect(s.decisions['street.planting'] ?? 'none').toBe('none');
  });
  it('holds a least sidewalk width set on a district on every street with sidewalks through it', () => {
    const d = strips('district').find(n => strips('local').some(l => l.id.startsWith(`${n.id}/`) && holding(doc, l).decisions['street.sidewalk'] === 'both'))!;
    const next = make({ ...doc, overrides: [on(d, { 'street.sidewalk-width': { min: 2.5, max: 8 } })] }), inside = new Set(['local', 'collector', 'arterial'].flatMap(strips).filter(l => l.id.startsWith(`${d.id}/`)).flatMap(roadsOf));
    expect(next.dropped).toEqual([]);
    let n = 0;
    for (const s of sections(next.doc)) if (s.roads.some(r => inside.has(r))) for (const p of section(s.category, s.width, s.decisions).parts) if (p.kind === 'sidewalk') { n++; expect(p.to - p.from).toBeGreaterThanOrEqual(2.5 - 1e-6); }
    expect(n).toBeGreaterThan(20);
    // the lanes stay the same along each street
    const route = new Map([...stripsOf(doc.tree).byRoute].flatMap(([k, ns]) => ns.flatMap(x => roadsOf(x).map(r => [r, k] as const)))), lanes = new Map<string, unknown>();
    for (const s of sections(next.doc)) { const k = `${route.get(s.roads[0])}|${s.category}`; if (lanes.has(k)) expect(s.decisions['street.lane-width'], k).toBe(lanes.get(k)); lanes.set(k, s.decisions['street.lane-width']); }
  });
  it('tells where a value doesn’t fit, and removes one that fits nowhere', () => {
    const l = [...stripsOf(doc.tree).byRoute.values()].find(ns => ns.every(n => n.kind === 'local'))![0], r = make({ ...doc, overrides: [on(l, { 'street.lanes': 6 })] });
    expect(r.dropped.map(d => d.reason)).toEqual(['nowhere']);
    expect(r.overrides).toEqual([]);
  });
  it('settles every junction, and holds what’s set on a street at those along it', () => {
    const p = new StreetPaint(doc.tree);
    expect(p.junctions.length).toBe(blocksOf(doc.tree).net.junctions.length);
    const { j } = p.junctions.find(x => x.d['junction.collector-crosswalks'] === true)!, c = j.arms.find(a => a.road.category === 'C')!.road;
    const next = make({ ...doc, overrides: [on(c.home, { 'junction.collector-crosswalks': false })] });
    expect(next.dropped).toEqual([]);
    expect(blocksOf(next.doc.tree).answers.get(j.id)!['junction.collector-crosswalks']).toBe(false);
    expect([...blocksOf(next.doc.tree).answers.values()].some(x => x['junction.collector-crosswalks'] === true)).toBe(true);
    const over = new StreetPaint(next.doc.tree).since(p);
    expect(over.size).toBeGreaterThan(0);
    expect(over.size).toBeLessThan(p.all().size / 3);
  });
  it('makes each junction a piece of the largest street there, once', () => {
    const { net, junctions } = blocksOf(doc.tree), seen = new Set<string>();
    expect(junctions.size).toBe(net.junctions.length);
    for (const { junction, road, path } of junctions.values()) {
      expect(seen.has(`${road.home.id}|${path}`)).toBe(false);
      seen.add(`${road.home.id}|${path}`);
      for (const a of junction.arms) expect('ACL'.indexOf(a.road.category)).toBeGreaterThanOrEqual('ACL'.indexOf(road.category));
    }
  });
  it('has the same junctions, numbered the same, whatever its streets’ cross-sections', () => {
    const named = (d: CityDoc) => [...blocksOf(d.tree).junctions].map(([id, j]) => `${id} ${j.road.home.id} ${j.path}`).sort();
    const next = make({ ...doc, parameters: { 'street.lanes': 2, 'street.parking': 'both', 'street.lane-width': 3.6 } });
    expect(sections(next.doc)).not.toEqual(sections(doc));
    expect(named(next.doc)).toEqual(named(doc));
  });
  it('holds a value set on one junction there and nowhere else, over the street’s', () => {
    const at = [...blocksOf(doc.tree).junctions.values()].find(j => j.path === 'junction:2' && j.road.category === 'C')!, own = on(at.road.home, { 'junction.control': 'stop' }, at.path, 'v');
    const was = answers(doc), next = make({ ...doc, overrides: [own] }), now = answers(next.doc);
    expect(next.dropped).toEqual([]);
    expect([...now].filter(([id, v]) => v !== was.get(id))).toEqual([[at.junction.id, 'stop']]);
    // with one on the whole street
    const both = make({ ...doc, overrides: [own, on(at.road.home, { 'junction.control': 'none' })] });
    expect(both.dropped).toEqual([]);
    for (const id of roadsOf(at.road.home)) for (const j of blocksOf(doc.tree).net.on.get(id)!) if (j.arms.length > 2) expect(answers(both.doc).get(j.id)).toBe(j.id === at.junction.id ? 'stop' : 'none');
    const part = streetParts(both.doc.tree, at.road.home).junctions.find(j => j.path === at.path)!;
    expect(part.label).toMatch(/^junction with /);
    expect(insideStreet(both.doc, at.road.home, part, declaredIn(both.doc, STAGES)).find(r => r.entry.key === 'junction.control')).toMatchObject({ value: 'stop', mine: 'stop', limit: { value: 'none', from: { id: at.road.home.id } } });
  });
  it('isn’t made again for an edit to a lot, nor lots for an edit to it', () => {
    const run = (o: Override) => rework(editStateOf(doc), editStateOf({ ...doc, overrides: [...doc.overrides, o] }), STAGES)!.run, blocks = STAGES.findIndex(s => s.id === 'blocks');
    expect(run(on(strips('local')[0], { 'street.parking': 'none' }))).toEqual({ site: LAST, block: null });
    expect(run(on(strips('block')[0], { 'layout.party-wall': 'none' }))).toEqual({ site: null, block: blocks });
  });
});
