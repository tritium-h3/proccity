import { beforeAll, describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { walk } from '../../doc/tree.js';
import type { CityDoc, Override, RegionNode, StreetSection } from '../../doc/types.js';
import { insideStreet, onRoute, sheetOf } from '../../editor/decisions.js';
import { pointIn } from '../../editor/reselect.js';
import type { Declarations } from '../../levels/types.js';
import { streetParts } from '../../naming/streetParts.js';
import { declaredIn } from '../../pipeline/declaredIn.js';
import { generate } from '../../pipeline/generate.js';
import { overlaid, reach, treeFor } from '../../pipeline/within.js';
import { StreetPaint } from '../../scene/streets/paint.js';
import { STAGES } from '../index.js';
import { stripsOf } from './declared.js';
import { blocksOf } from './links.js';
import { section } from './section.js';

const BLOCKS = STAGES.findIndex(s => s.id === 'blocks'), LAST = STAGES.findIndex(s => s.id === 'streets');
const streets = STAGES[LAST];
let doc: CityDoc;
const make = (d: CityDoc) => { // as the editor does: from a tree without the later stages
  const r = generate({ doc: { ...d, tree: treeFor(d.tree, streets, STAGES) }, fromStage: LAST, stages: STAGES });
  return { ...r, doc: { ...d, overrides: r.overrides, parameters: r.parameters, tree: overlaid(d.tree, r.tree, [streets]) } };
};
const on = (n: RegionNode, settings: Declarations, piece?: string, id = 'u'): Override => ({ id, ...(piece ? { piece } : {}), stage: n.stage, kind: n.kind, anchor: pointIn(n), settings, createdAt: '2026-12-27T00:00:00Z' });
const sections = (d: CityDoc) => d.tree.data!.sections!;
const holding = (d: CityDoc, n: RegionNode) => sections(d).find(s => s.roads.some(r => r.id === n.attrs.road))!;
const strips = (kind: string) => { const out: RegionNode[] = []; walk(doc.tree, n => { if (n.kind === kind) out.push(n); }); return out; };

beforeAll(() => {
  const d: CityDoc = { ...createCityDoc({ name: 'd', seed: 1, now: 'n', id: 'o', size: 5000, stages: STAGES }), generatedThrough: BLOCKS };
  const tree = generate({ doc: d, fromStage: 0, stages: STAGES }).tree;
  doc = make({ ...d, generatedThrough: LAST, tree }).doc;
}, 120_000);

describe('the streets stage', () => {
  it('reads nothing the stages after the blocks make', () => {
    expect(streets.overlay).toBe('blocks');
  });
  it('gives every road one cross-section that fills it', () => {
    const seen = sections(doc).flatMap(s => s.roads.map(r => r.id));
    expect(new Set(seen).size).toBe(seen.length);
    expect(new Set(seen)).toEqual(new Set(stripsOf(doc.tree).byRoad.keys()));
    const { byRoad } = stripsOf(doc.tree);
    for (const s of sections(doc)) {
      expect(section(s.category, s.width, s.decisions).parts.at(-1)!.to).toBeCloseTo(s.width / 2);
      // a street may go from a collector to a local road: each at its own width
      for (const r of s.roads) for (const n of byRoad.get(r.id)!) expect(n.attrs.width).toBe(s.width);
    }
  });
  it('leaves sidewalks out only in far rural land', () => {
    for (const s of sections(doc)) if (s.decisions['street.sidewalk'] === 'none') expect(s.type).toBe('rural');
    expect(sections(doc).some(s => s.decisions['street.sidewalk'] === 'both')).toBe(true);
  });
  it('keeps one lane count along a street', () => {
    const route = new Map([...stripsOf(doc.tree).byRoute].flatMap(([k, ns]) => ns.map(n => [n.attrs.road as string, k])));
    const lanes = new Map<string, unknown>();
    for (const s of sections(doc)) { const k = `${route.get(s.roads[0].id)}|${s.category}`; if (lanes.has(k)) expect(s.decisions['street.lanes']).toBe(lanes.get(k)); lanes.set(k, s.decisions['street.lanes']); }
  });
  it('holds a value set on a street along the whole of it, and nowhere else', () => {
    const { byRoute } = stripsOf(doc.tree);
    const ns = [...byRoute.values()].find(l => l[0].kind === 'local' && new Set(l.map(n => n.attrs.road)).size > 2 && holding(doc, l[0]).decisions['street.sidewalk'] === 'both')!;
    const next = make({ ...doc, overrides: [on(ns[1], { 'street.sidewalk': 'one' })] });
    expect(next.dropped).toEqual([]);
    const mine = new Set(ns.map(n => n.attrs.road));
    for (const n of ns) expect(holding(next.doc, n).decisions['street.sidewalk']).toBe('one');
    const others = (d: CityDoc): StreetSection[] => sections(d).filter(s => !s.roads.some(r => mine.has(r.id)));
    expect(others(next.doc)).toEqual(others(doc));
    // the inspector shows it as set there, from any part of the street
    const row = sheetOf(next.doc, ns[0], declaredIn(next.doc, STAGES)).here.find(r => r.entry.key === 'street.sidewalk')!;
    expect(row).toMatchObject({ value: 'one', mine: 'one', source: 'here' });
    expect(onRoute(next.doc, ns.at(-1)!, 'street.sidewalk')?.id).toBe('u');
    // only what differs is painted again
    const a = new StreetPaint(doc.tree), b = new StreetPaint(next.doc.tree), over = b.since(a);
    expect(over.length).toBeGreaterThan(0);
    expect(over.length).toBeLessThan(b.all().length / 5);
    expect(a.since(a)).toEqual([]);
  });
  it('holds a value set on a district on the streets through it', () => {
    const d = strips('district').find(n => strips('local').some(l => l.id.startsWith(`${n.id}/`) && holding(doc, l).decisions['street.sidewalk'] === 'both'))!;
    const next = make({ ...doc, overrides: [on(d, { 'street.planting': 'none' })] });
    const inside = strips('local').filter(l => l.id.startsWith(`${d.id}/`));
    for (const l of inside) expect(holding(next.doc, l).decisions['street.planting'] ?? 'none').toBe('none');
  });
  it('tells where a value doesn’t fit, and removes one that fits nowhere', () => {
    const l = strips('local')[0], r = make({ ...doc, overrides: [on(l, { 'street.lanes': 6 })] });
    expect(r.dropped.map(d => d.reason)).toEqual(['nowhere']);
    expect(r.overrides).toEqual([]);
  });
  it('settles every junction, and holds what’s set on a street at those along it', () => {
    const p = new StreetPaint(doc.tree);
    expect(p.junctions.length).toBe(doc.tree.data!.junctions!.length);
    const { j } = p.junctions.find(x => x.d['junction.collector-crosswalks'] === true)!, c = j.arms.find(a => a.road.category === 'C')!.road;
    const next = make({ ...doc, overrides: [on(c.strips[0], { 'junction.collector-crosswalks': false })] });
    expect(next.dropped).toEqual([]);
    expect(next.doc.tree.data!.junctions!.find(x => x.id === j.id)!.decisions['junction.collector-crosswalks']).toBe(false);
    expect(next.doc.tree.data!.junctions!.some(x => x.decisions['junction.collector-crosswalks'] === true)).toBe(true);
    const over = new StreetPaint(next.doc.tree).since(p);
    expect(over.length).toBeGreaterThan(0);
    expect(over.length).toBeLessThan(p.all().length / 3);
  });
  it('makes each junction a piece of the largest street there, once', () => {
    const { net, junctions } = blocksOf(doc.tree), seen = new Set<string>();
    expect(junctions.size).toBe(net.junctions.length);
    for (const { junction, road, path } of junctions.values()) {
      expect(seen.has(`${road.id}|${path}`)).toBe(false);
      seen.add(`${road.id}|${path}`);
      for (const a of junction.arms) expect('ACL'.indexOf(a.road.category)).toBeGreaterThanOrEqual('ACL'.indexOf(road.category));
    }
  });
  it('holds a value set on one junction there and nowhere else, over the street’s', () => {
    const at = [...blocksOf(doc.tree).junctions.values()].find(j => j.path === 'junction:2' && j.road.category === 'C')!, own = on(at.road.strips[0], { 'junction.control': 'stop' }, at.path, 'v');
    const answers = (d: CityDoc) => new Map(d.tree.data!.junctions!.map(j => [j.id, j.decisions['junction.control']]));
    const was = answers(doc), next = make({ ...doc, overrides: [own] }), now = answers(next.doc);
    expect(next.dropped).toEqual([]);
    expect([...now].filter(([id, v]) => v !== was.get(id))).toEqual([[at.junction.id, 'stop']]);
    // with one on the whole street
    const both = make({ ...doc, overrides: [own, on(at.road.strips[0], { 'junction.control': 'none' })] });
    expect(both.dropped).toEqual([]);
    for (const j of blocksOf(doc.tree).net.on.get(at.road.id)!) if (j.arms.length > 2) expect(answers(both.doc).get(j.id)).toBe(j.id === at.junction.id ? 'stop' : 'none');
    const part = streetParts(both.doc.tree, at.road.id)!.junctions.find(j => j.path === at.path)!;
    expect(part.label).toMatch(/^junction with /);
    expect(insideStreet(both.doc, at.road.strips[0], part, declaredIn(both.doc, STAGES)).find(r => r.entry.key === 'junction.control')).toMatchObject({ value: 'stop', mine: 'stop', limit: { value: 'none', from: { id: at.road.strips[0].id } } });
  });
  it('isn’t made again for an edit to a lot, nor lots for an edit to it', () => {
    const at = STAGES.findIndex(s => s.id === 'layout');
    const l = strips('local')[0];
    expect(reach(doc, [on(l, { 'street.parking': 'none' })], at, STAGES)).toBeNull();
    const b = strips('block')[0];
    expect(reach(doc, [on(b, { 'layout.party-wall': 'none' })], at, STAGES)).toEqual([b.id]);
  });
});
