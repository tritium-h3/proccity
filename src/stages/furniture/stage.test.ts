import { beforeAll, describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { ancestry, changedPieces, findById, walk } from '../../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../../doc/types.js';
import { insideStreet, newlyConflicting, onRoute, sheetOf } from '../../editor/decisions.js';
import { pointIn } from '../../editor/reselect.js';
import { containsPoint } from '../../grammar/polygon.js';
import type { Declarations } from '../../levels/types.js';
import { streetParts } from '../../naming/streetParts.js';
import { declaredIn } from '../../pipeline/declaredIn.js';
import { generate } from '../../pipeline/generate.js';
import { ask } from '../../pipeline/edit.js';
import { NOTHING } from '../../pipeline/run.js';
import { ran } from '../../pipeline/testing.js';
import { StreetPaint } from '../../scene/streets/paint.js';
import { STAGES } from '../index.js';
import { footOn, pointAt } from '../../grammar/line.js';
import { Placer, type Standing, type Wire } from './place.js';
import { benchesFit } from './rules.js';
import { answersOn, blockOf, districtIdOf, frameAt, furnitureOf, sideKey, subdistrictIdOf, type BlockSide } from './sides.js';

// (nothing here reads the buildings, which take the longest)
const CITY = STAGES.filter(s => s.id !== 'buildings');
const LAST = CITY.length - 1, STREETS = LAST - 1, stage = CITY[LAST];
let doc: CityDoc;
const from = (d: CityDoc, at: number) => { const r = ran(d, { run: { ...NOTHING, site: at }, pieces: null }, CITY); return { ...r.result, doc: r.doc }; };
const make = (d: CityDoc) => from(d, LAST);
const on = (n: RegionNode, settings: Declarations, piece?: string, id = 'u'): Override => ({ id, stage: n.stage, kind: n.kind, anchor: pointIn(n), ...(piece ? { piece } : {}), settings, createdAt: '2026-12-27T00:00:00Z' });
const sectionsIn = (t: RegionNode) => { const out: unknown[] = []; walk(t, n => { if (n.data?.sections) out.push([n.id, n.data.sections, n.data.junctions]); }); return out; };
const placerOf = (d: CityDoc) => new Placer(new StreetPaint(d.tree).around, furnitureOf(d.tree)!);
const sidesOf = (p: Placer) => [...p.around.net.roads.values()].flatMap(r => p.of(r));
const types = new Map<string, string>(), typeOf = (b: BlockSide) => types.get(districtIdOf(b.on.id));
const typeOfDistrict = (n: RegionNode) => types.get(districtIdOf(n.id));
const dot = (d: readonly number[], p: readonly number[], q: readonly number[]) => d[0] * (p[0] - q[0]) + d[1] * (p[1] - q[1]);
const partAt = (d: CityDoc, x: BlockSide) => streetParts(d.tree, x.road.home).blocks.flatMap(b => b.sides).find(s => s.path === x.path && s.home.id === x.road.home.id)!;
let placer: Placer, all: { b: BlockSide; things: Standing[]; wires: Wire[] }[];

beforeAll(() => {
  const d: CityDoc = { ...createCityDoc({ name: 'd', seed: 8, now: 'n', id: 'o', size: 5000, stages: CITY }), generatedThrough: LAST };
  doc = { ...d, tree: generate({ doc: d, fromStage: 0, stages: CITY }).tree };
  walk(doc.tree, n => { if (n.kind === 'district') types.set(n.id, String(n.attrs['district.type'])); });
  placer = placerOf(doc);
  all = sidesOf(placer).map(b => ({ b, ...placer.on(b) }));
}, 180_000);

describe('the street furniture stage', { timeout: 60_000 }, () => {
  it('comes right after the streets and reads only them and what they read', () => {
    expect([CITY[STREETS].id, stage.id]).toEqual(['streets', 'furniture']);
    const t = ask(doc, { run: { ...NOTHING, site: LAST }, pieces: null }, CITY).send.doc.tree;
    let lots = 0, sections = 0; walk(t, n => { if (n.kind === 'lot') lots++; if (n.data?.sections) sections++; });
    expect([lots, furnitureOf(t)]).toEqual([0, null]);
    expect(sections).toBeGreaterThan(100);
  });
  it('stores what each district and street drew, and nothing on a block side', () => {
    const f = furnitureOf(doc.tree)!;
    let districts = 0; walk(doc.tree, n => { if (n.kind === 'district') { districts++; expect(f.districts[n.id]['curbside.trees']).toBe(['rural', 'countryside'].includes(String(n.attrs['district.type'])) ? false : undefined); } });
    expect(Object.keys(f.districts)).toHaveLength(districts);
    expect(f.sides).toEqual({});
    expect(JSON.stringify(f).length).toBeLessThan(40_000);
  });
  it('lines the big streets with trees, some collectors and few local roads', () => {
    const lined: Record<string, [number, number]> = { A: [0, 0], C: [0, 0], L: [0, 0] };
    for (const { b, things } of all) {
      if (['rural', 'countryside'].includes(typeOf(b)!) || b.side === 'median' || b.link.b - b.link.a < 50) continue;
      const k = lined[b.road.category];
      k[1]++; if (things.some(s => s.kind === 'tree')) k[0]++;
    }
    const share = (c: string) => lined[c][0] / lined[c][1];
    expect(share('A')).toBeGreaterThan(0.9);
    expect(share('C')).toBeGreaterThan(0.08);
    expect(share('C')).toBeLessThan(0.55);
    expect(share('L')).toBeLessThan(0.2);
  });
  it('a yes on a district can be freed again on a sub-district, by both', () => {
    let district!: RegionNode, sub!: RegionNode;
    walk(doc.tree, n => { if (!sub && n.kind === 'subdistrict' && typeOfDistrict(n) === 'suburban' && n.children.length > 25) { sub = n; district = ancestry(doc.tree, n.id).find(x => x.kind === 'district')!; } });
    const lined = (overrides: Override[]) => {
      const r = make({ ...doc, overrides });
      expect(r.dropped).toEqual([]);
      const p = placerOf(r.doc);
      return sidesOf(p).filter(b => subdistrictIdOf(b.on.id) === sub.id && b.side !== 'median').map(b => p.on(b).things.some(s => s.kind === 'tree'));
    };
    const yes = on(district, { 'curbside.trees': true }), share = (xs: boolean[]) => xs.filter(Boolean).length / xs.length;
    const none = lined([]), all = lined([yes]), freed = lined([yes, on(sub, { 'curbside.trees': [true, false] }, undefined, 'v')]);
    expect(share(all)).toBeGreaterThan(share(none) + 0.3);
    expect(share(freed)).toBeLessThan(share(all) - 0.3);
  });
  it('comes out the same made alone, and again with the streets', () => {
    expect(furnitureOf(make(doc).doc.tree)).toEqual(furnitureOf(doc.tree));
    const r = from(doc, STREETS).doc;
    expect(furnitureOf(r.tree)).toEqual(furnitureOf(doc.tree));
    expect(sectionsIn(r.tree)).toEqual(sectionsIn(doc.tree));
    expect(r.tree.children).toBe(doc.tree.children);
  });
  it('stands nothing in a roadway, driveway, crosswalk or bridge, nor two in one place', () => {
    let count = 0;
    for (const { b, things } of all) {
      for (const s of things) {
        const f = footOn(b.road.ext, s.at), q = pointAt(b.road.ext, f.t), x = Math.hypot(s.at[0] - q[0], s.at[1] - q[1]);
        count++;
        if (b.side !== 'median') { expect(x).toBeGreaterThan(b.side === 'right' ? b.road.x.right : -b.road.x.left); expect(x).toBeLessThan(b.road.width / 2 + 0.01); }
        expect(s.t).toBeGreaterThan(b.link.a);
        expect(s.t).toBeLessThan(b.link.b);
        if (b.side !== 'median') for (const w of placer.around.ways.get(b.road.id) ?? []) if ((w.side === 1) === (b.side === 'right')) expect(s.t > w.from && s.t < w.to).toBe(false);
        const deck = placer.around.bridges.get(b.road.id);
        if (deck) expect(containsPoint(deck, s.at)).toBe(false);
      }
      things.forEach((s, i) => { for (const o of things.slice(i + 1)) expect(Math.hypot(s.at[0] - o.at[0], s.at[1] - o.at[1])).toBeGreaterThan(0.9); });
    }
    expect(count).toBeGreaterThan(1500);
  });
  it('sets a signal for each way in at a junction with lights, and stop signs where local roads meet', () => {
    const { net, shapes, lit } = placer.around, edge = (r: BlockSide['road'], p: readonly [number, number]) => { const f = footOn(r.ext, [p[0], p[1]]); return f.d - Math.min(r.x.right, -r.x.left); };
    let signals = 0, ways = 0, signs = 0, stops = 0;
    for (const j of net.junctions) {
      const here = placer.at(j), into = shapes.get(j.id)!.mouths.filter(m => m.stop);
      if (lit.has(j.id)) { signals += here.length; ways += into.length; } else { signs += here.length; stops += into.length; }
      expect(here.length).toBeLessThanOrEqual(into.length);
      for (const s of here) { expect(s.kind).toBe(lit.has(j.id) ? 'signal' : 'stop'); for (const a of j.arms) expect(edge(a.road, s.at)).toBeGreaterThan(0); }
      // a sign faces the traffic coming in, on its right (looking along `out`, x east and z south)
      if (!lit.has(j.id)) for (const s of here) {
        // (at a tight corner the road it's nearest to may be the one crossing)
        const beside = j.arms.filter(x => dot(x.dir, s.at, j.at) > 0 && footOn(x.road.ext, s.at).d < x.road.width / 2 + 1);
        expect(beside.some(a => { const out = frameAt(a.road.ext, s.t).dir; return (s.face[1] * out[0] - s.face[0] * out[1]) * a.way > 0.99; })).toBe(true);
      }
    }
    expect(signals / ways).toBeGreaterThan(0.97);
    expect(signs / stops).toBeGreaterThan(0.98);
    expect(ways).toBeGreaterThan(50);
  });
  it('gives hydrants to all but low-density suburbs and rural land, and props sparingly by district', () => {
    const steps = new Map<string, number>();
    walk(doc.tree, n => { if (n.kind === 'subdistrict') steps.set(n.id, Number(n.attrs['subdistrict.step'])); });
    const kinds = new Map<string, Record<string, number>>();
    let km = 0, props = 0;
    for (const { b, things } of all) {
      const type = typeOf(b)!, step = steps.get(subdistrictIdOf(b.on.id)), k = kinds.get(type) ?? {};
      for (const s of things) k[s.kind] = (k[s.kind] ?? 0) + 1;
      kinds.set(type, k);
      if (type === 'suburban' && step !== undefined && step < 3) expect(things.some(s => s.kind === 'hydrant')).toBe(false);
      if (b.side !== 'median' && type !== 'rural' && type !== 'countryside') { km += (b.link.to - b.link.from) / 2000; props += things.filter(s => s.kind === 'bench' || s.kind === 'can' || s.kind === 'shelter').length; }
      if (things.some(s => s.kind === 'shelter')) expect(b.strip.deep).toBeGreaterThanOrEqual(2.9);
    }
    expect(props).toBeGreaterThan(20);
    expect(props / km).toBeLessThan(4);
    for (const [type, k] of kinds) {
      if (type === 'rural' || type === 'countryside' || type === 'suburban') expect([k.bench, k.can, k.shelter]).toEqual([undefined, undefined, undefined]);
      if (type === 'rural' || type === 'countryside') expect(k.hydrant).toBeUndefined();
      else if (type !== 'suburban') expect(k.hydrant).toBeGreaterThan(0);
      if (type === 'town-core') expect(k.shelter).toBeUndefined();
      if (type === 'town-business') expect(k.bench).toBeUndefined();
    }
  });
  it('gives a low-density part of a suburb no hydrants, though the rest is on mains', () => {
    const tree = structuredClone(doc.tree), parts: RegionNode[] = [];
    walk(tree, n => { if (n.kind === 'subdistrict' && typeOfDistrict(n) === 'suburban') parts.push(n); });
    const hydrantsOn = (d: CityDoc, id: string) => { const p = placerOf(d); return sidesOf(p).filter(b => subdistrictIdOf(b.on.id) === id).flatMap(b => p.on(b).things).filter(s => s.kind === 'hydrant').length; };
    const low = parts.find(n => Number(n.attrs['subdistrict.step']) >= 3 && hydrantsOn(doc, n.id) > 0)!, hydrants = (d: CityDoc) => hydrantsOn(d, low.id);
    for (const n of parts) n.attrs['subdistrict.step'] = n === low ? 2 : 3;
    const next = make({ ...doc, tree }).doc;
    expect(Object.keys(furnitureOf(next.tree)!.subdistricts).length).toBeGreaterThan(0); // those that aren’t as most of the district
    expect(hydrants(doc)).toBeGreaterThan(0);
    expect(hydrants(next)).toBe(0);
  });
  it('sets a bench on one block side where a user asks for one', () => {
    const { b } = all.find(x => x.b.road.category === 'L' && x.b.side !== 'median' && benchesFit(x.b.strip) && x.b.link.b - x.b.link.a > 60 && !x.things.some(s => s.kind === 'bench'))!;
    const next = make({ ...doc, overrides: [on(b.road.home, { 'curbside.benches': true }, b.path)] }), p = placerOf(next.doc);
    expect(next.dropped).toEqual([]);
    for (const x of p.of(p.around.net.roads.get(b.road.id)!)) expect(p.on(x).things.filter(s => s.kind === 'bench').length > 0).toBe(x.path === b.path || placer.on(placer.of(b.road).find(y => y.path === x.path)!).things.some(s => s.kind === 'bench'));
  });
  it('lights every junction in rural land once, and strings its power lines along one side', () => {
    const rural = all.filter(x => typeOf(x.b) === 'rural');
    expect(rural.length).toBeGreaterThan(20);
    expect(rural.some(x => x.wires.length)).toBe(true);
    for (const { things } of rural) expect(things.some(s => s.kind === 'tree')).toBe(false);
    const sides = new Map<string, Set<string>>();
    for (const { b, things } of rural) if (things.some(s => s.kind === 'pole')) { const k = String(b.on.attrs.route ?? b.road.id); sides.set(k, (sides.get(k) ?? new Set()).add(b.side)); }
    expect(sides.size).toBeGreaterThan(0);
    for (const s of sides.values()) expect(s.size).toBe(1);
    for (const { wires } of all) for (const w of wires) expect(Math.hypot(w.to.at[0] - w.from.at[0], w.to.at[1] - w.from.at[1])).toBeLessThan(75);
    // a lamp or a light at each junction of rural streets alone
    const lit = new Map<string, number>();
    for (const { b, things } of rural) for (const s of things) if (s.kind === 'light' || s.lamp) for (const j of b.link.ends) if (j && Math.hypot(j.at[0] - s.at[0], j.at[1] - s.at[1]) < 45) lit.set(j.id, (lit.get(j.id) ?? 0) + 1);
    const only = placer.around.net.junctions.filter(j => j.arms.every(a => a.road.land.every(l => rural.some(x => districtIdOf(x.b.on.id) === districtIdOf(l.on.id)))));
    expect(only.length).toBeGreaterThan(5);
    expect(only.filter(j => lit.get(j.id)).length / only.length).toBeGreaterThan(0.9);
  });
  it('holds a value set on one block side there and nowhere else', () => {
    const { b } = all.find(x => x.things.filter(s => s.kind === 'tree').length > 3 && placer.of(x.b.road).length > 4 && x.b.side !== 'median')!, key = sideKey(b.road, b.path);
    const o = on(b.road.home, { 'curbside.trees': false }, b.path), next = make({ ...doc, overrides: [o] });
    expect(next.dropped).toEqual([]);
    expect(furnitureOf(next.doc.tree)!.sides).toEqual({ [key]: { 'curbside.trees': false } });
    // and every other piece is the very object it was
    expect(changedPieces(doc.tree, next.doc.tree).map(c => c.after!.id)).toEqual([b.road.home.id]);
    const p = placerOf(next.doc), trees = (q: Placer, x: BlockSide) => q.on(x).things.filter(s => s.kind === 'tree').length;
    for (const x of p.of(p.around.net.roads.get(b.road.id)!)) expect(trees(p, x)).toBe(x.path === b.path ? 0 : trees(placer, placer.of(b.road).find(y => y.path === x.path)!));
    // undone, nothing of it is left
    expect(furnitureOf(make({ ...next.doc, overrides: [] }).doc.tree)).toEqual(furnitureOf(doc.tree));
    // the inspector shows it there, and the district's on the side across
    const declared = declaredIn(next.doc, STAGES), row = (x: BlockSide) => insideStreet(next.doc, b.road.home, partAt(next.doc, x), declared).find(r => r.entry.key === 'curbside.trees')!;
    expect(row(b)).toMatchObject({ value: false, mine: false, source: 'here' });
    expect(row(placer.of(b.road).find(x => x !== b && x.side !== 'median')!)).toMatchObject({ value: true, source: 'above', from: { by: 'rule' } });
    expect(onRoute(next.doc, b.road.home, 'curbside.trees')).toBeUndefined();
    expect(onRoute(next.doc, b.road.home, 'curbside.trees', b.path)?.id).toBe('u');
    // and one on the whole street that goes against it is told of it
    expect(newlyConflicting(next.doc, b.road.home, 'curbside.trees', true).map(o => o.id)).toEqual(['u']);
  });
  it('holds a value set on a street’s piece along it, over its district’s', () => {
    const { b } = all.find(x => x.b.road.category === 'L' && x.things.some(s => s.kind === 'light'))!, was = answersOn(placer.answers, b)['curbside.light-style'];
    const style = was === 'modern' ? 'old-fashioned' : 'modern', next = make({ ...doc, overrides: [on(b.on, { 'curbside.light-style': style })] }), f = furnitureOf(next.doc.tree)!;
    expect(next.dropped).toEqual([]);
    for (const x of placer.of(b.road)) expect(answersOn(f, x)['curbside.light-style']).toBe(style);
    // and on no other piece of the street
    const its = new Set(b.on.data!.along!.map(a => a.road));
    for (const { b: x } of all) if (!its.has(x.road.id)) expect(answersOn(f, x)).toEqual(answersOn(placer.answers, x));
    expect(f.districts).toEqual(furnitureOf(doc.tree)!.districts);
    expect(sheetOf(next.doc, findById(next.doc.tree, b.on.id)!, declaredIn(next.doc, STAGES)).inside.find(r => r.entry.key === 'curbside.light-style')).toMatchObject({ value: style, source: 'here' });
  });
  it('holds a value set on a district on the streets through it, and tells where there’s no room', () => {
    let d: RegionNode | undefined; walk(doc.tree, n => { if (!d && n.kind === 'district' && n.attrs['district.type'] === 'suburban') d = n; });
    const next = make({ ...doc, overrides: [on(d!, { 'curbside.power-lines': true, 'curbside.tree-spacing': { min: 50, max: 54 } })] }), f = furnitureOf(next.doc.tree)!;
    expect(f.districts[d!.id]['curbside.power-lines']).toBe(true);
    expect(Number(f.districts[d!.id]['curbside.tree-spacing'])).toBeGreaterThanOrEqual(50);
    expect(sheetOf(next.doc, findById(next.doc.tree, d!.id)!, declaredIn(next.doc, STAGES)).here.find(r => r.entry.key === 'curbside.power-lines')).toMatchObject({ value: true, source: 'here' });
    expect(next.dropped.every(x => x.reason === 'not-held')).toBe(true);
    const p = placerOf(next.doc);
    expect(sidesOf(p).some(b => districtIdOf(b.on.id) === d!.id && p.on(b).wires.length)).toBe(true);
  });
  it('gives way where there’s no room, and says so', () => {
    const { b } = all.find(x => x.b.strip.kind === 'sidewalk')!, next = make({ ...doc, overrides: [on(b.road.home, { 'curbside.power-lines': true }, b.path)] });
    expect(next.dropped.map(d => d.reason)).toEqual(['nowhere']);
    expect(next.overrides).toEqual([]);
  });
  it('names block sides by the numbers along them', () => {
    const roads = [...new Set([...placer.around.net.roads.values()].slice(0, 400).map(r => r.home))].map(n => streetParts(doc.tree, n)), blocks = roads.flatMap(r => r.blocks);
    expect(blocks.some(b => /^\d+ block/.test(b.label) && b.sides.some(s => s.label === 'odd side'))).toBe(true);
    for (const b of blocks) {
      expect(b.label).toMatch(/^(first block|block \d+|\d+ block)( \(\d+\))?$/);
      for (const s of b.sides) expect(s.label).toMatch(/^(odd side|even side|median|(north|south)?(east|west)? ?side)$/);
    }
    for (const r of roads) for (const labels of [r.blocks, r.junctions].map(ps => ps.map(p => p.label))) expect(new Set(labels).size).toBe(labels.length);
  });
  it('holds a value set on a street block on both its sides, and a side’s own over it', () => {
    const { b } = all.find(x => x.b.road.category === 'L' && x.things.some(s => s.kind === 'light') && placer.of(x.b.road).length > 4)!, path = blockOf(b.path), was = answersOn(placer.answers, b)['curbside.light-style'];
    const style = was === 'modern' ? 'old-fashioned' : 'modern', across = placer.of(b.road).find(x => x !== b && blockOf(x.path) === path)!;
    const block = on(b.road.home, { 'curbside.light-style': style }, path), next = make({ ...doc, overrides: [block] }), f = furnitureOf(next.doc.tree)!;
    expect(next.dropped).toEqual([]);
    for (const x of placer.of(b.road)) expect(answersOn(f, x)['curbside.light-style'] === style).toBe(blockOf(x.path) === path);
    const both = make({ ...doc, overrides: [block, on(b.road.home, { 'curbside.light-style': was }, b.path, 'v')] });
    expect(both.dropped).toEqual([]);
    expect([b, across].map(x => answersOn(furnitureOf(both.doc.tree)!, x)['curbside.light-style'])).toEqual([was, style]);
    const rows = (d: CityDoc, side: boolean) => { const p = streetParts(d.tree, b.road.home).blocks.find(x => x.path === path)!; return insideStreet(d, b.road.home, side ? p.sides.find(s => s.path === b.path)! : p, declaredIn(d, STAGES)).find(r => r.entry.key === 'curbside.light-style')!; };
    expect(rows(next.doc, false)).toMatchObject({ value: style, mine: style, source: 'here' });
    expect(rows(next.doc, true)).toMatchObject({ value: style, source: 'above', from: { by: 'user', piece: path } });
    expect(rows(both.doc, true)).toMatchObject({ value: was, mine: was, limit: { value: style } });
    expect(rows(both.doc, false).value).not.toBe(was);
  });
});
