import { countsOf } from '../../pipeline/reports.js';
import { facesOn } from './sides.js';
import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { heldBy, walk } from '../../doc/tree.js';
import type { RegionNode } from '../../doc/types.js';
import { checkPartition } from '../../grammar/partition.js';
import { area } from '../../grammar/polygon.js';
import { generate } from '../../pipeline/generate.js';
import { pointIn } from '../../editor/reselect.js';
import { toSegment } from '../../grammar/line.js';
import { STAGES } from '../index.js';

/** these tests need the city only through the blocks (a 30 km city through every stage runs out of memory) */
const THROUGH = STAGES.findIndex(s => s.id === 'blocks');
import { isSpecial, smallestLot } from './rules.js';
import type { DistrictType } from '../districts/rules.js';

const cache = new Map<number, RegionNode>();
export function city(seed: number): RegionNode {
  if (!cache.has(seed)) {
    const base = createCityDoc({ name: `seed ${seed}`, seed, now: 'n', id: 'o', stages: STAGES });
    cache.set(seed, generate({ doc: { ...base, generatedThrough: THROUGH }, fromStage: 0, stages: STAGES }).tree);
  }
  return cache.get(seed)!;
}

const outline = (n: RegionNode) => n.geometry.footprint.flat().reduce((m, ring) => m + ring.reduce((s, p, i) => {
  const q = ring[(i + 1) % ring.length];
  return s + Math.hypot(q[0] - p[0], q[1] - p[1]);
}, 0), 0);

describe('blocks stage', () => {
  it('divides every sub-district into streets and blocks that partition it', () => {
    const tree = city(1);
    let developed = 0, divided = 0;
    const typeOf = heldBy(tree, 'district', 'district.type');
    walk(tree, n => {
      if (n.kind !== 'subdistrict') return;
      const type = typeOf(n.id) as string;
      developed++;
      expect(n.children.length, n.id).toBeGreaterThan(0);
      if (n.children.length > 1) divided++;
      // 1 mm per meter of outline, as districts allow: Clipper rounds to the millimeter. Counted on
      // the children's outlines (each shared edge once): a hundred blocks' edges each round.
      const edges = (outline(n) + n.children.reduce((m, k) => m + outline(k), 0)) / 2;
      const tol = (edges * 1e-3) / area(n.geometry.footprint);
      const check = checkPartition(n.geometry, n.children.map(k => k.geometry), Math.max(1e-6, tol));
      expect(check.problems.map(p => p.slice(0, 300)), n.id).toEqual([]);
      const lot = smallestLot(type as DistrictType, Number(n.attrs['subdistrict.step']));
      const blocks = n.children.filter(k => k.kind === 'block');
      if (blocks.length > 1) for (const b of blocks) expect(area(b.geometry.footprint), b.id).toBeGreaterThanOrEqual(lot.area);
    });
    expect(developed).toBeGreaterThan(10);
    expect(divided / developed).toBeGreaterThan(0.5);
  }, 120_000);

  it('zones every block, and makes a scrap too small for a lot a park', () => {
    const tree = city(2), typeOf = heldBy(tree, 'district', 'district.type'), stepOf = heldBy(tree, 'subdistrict', 'subdistrict.step');
    let scraps = 0;
    walk(tree, n => {
      if (n.kind !== 'block') return;
      const scrap = area(n.geometry.footprint) < smallestLot(typeOf(n.id) as DistrictType, Number(stepOf(n.id))).area;
      if (scrap) scraps++;
      expect(n.attrs['block.zone'], n.id).toBeDefined();
      if (scrap) expect(isSpecial(n.attrs['block.zone']), `${n.id} ${n.attrs['block.zone']}`).toBe(true);
    });
    expect(scraps).toBeGreaterThan(0);
    expect(countsOf(tree, 'blocks').scraps).toBe(scraps);
  }, 60_000);

  it('keeps the partition where collector strips meet at corners (seeds 2 and 4)', () => {
    // Strips cut independently overlapped where an edge collector met a border collector.
    for (const seed of [2, 4]) walk(city(seed), n => {
      if (n.kind !== 'subdistrict' || !n.children.length) return;
      const edges = (outline(n) + n.children.reduce((m, k) => m + outline(k), 0)) / 2;
      const tol = (edges * 1e-3) / area(n.geometry.footprint);
      const check = checkPartition(n.geometry, n.children.map(k => k.geometry), Math.max(1e-6, tol));
      expect(check.problems.map(p => p.slice(0, 120)), `seed ${seed} ${n.id}`).toEqual([]);
    });
  }, 240_000);

  it('carries streets on: longer routes, some across sub-districts', () => {
    const tree = city(1);
    const streets = tree.data!.streets!;
    const ids = new Set(streets.map(st => st.id));
    const len = (ps: number[][]) => ps.slice(1).reduce((m, p, i) => m + Math.hypot(p[0] - ps[i][0], p[1] - ps[i][1]), 0);
    const routes = new Map<string, number>();
    for (const st of streets) {
      if (st.route) expect(ids.has(st.route), st.route).toBe(true);
      routes.set(st.route ?? st.id, (routes.get(st.route ?? st.id) ?? 0) + len(st.points));
    }
    const L = [...routes.values()].sort((a, b) => a - b);
    expect(L[L.length >> 1]).toBeGreaterThan(1.3 * 220);
    expect(countsOf(tree, 'blocks').continued).toBeGreaterThan(0);
    // A route with segments under two different sub-districts.
    const owners = new Map<string, Set<string>>();
    walk(tree, n => {
      if (n.kind !== 'collector' && n.kind !== 'local') return;
      const sub = n.id.slice(0, n.id.lastIndexOf('/')), route = String(n.attrs.route);
      for (const { road } of n.data!.along!) expect(streets.find(x => x.id === road)?.route ?? road).toBe(route);
      // one piece of a street in each place, whose land is all listed
      expect(n.data!.along!.reduce((t, a) => t + a.polys, 0)).toBe(n.geometry.footprint.length);
      if (n.kind === 'local') expect(owners.get(route)?.has(sub) ?? false).toBe(false);
      if (n.kind === 'local') owners.set(route, (owners.get(route) ?? new Set()).add(sub));
    });
    expect([...owners.values()].some(o => o.size > 1)).toBe(true);
  }, 120_000);

  it('takes up most crossings on both sides', () => {
    const b = city(1).data!.blockStats!, n = (by: string) => ['Major', 'Minor', 'Arterial'].reduce((t, x) => t + (b[by + x] ?? 0), 0);
    expect(n('both') / (n('both') + n('one') + n('none'))).toBeGreaterThan(0.6);
  }, 120_000);

  it('divides each sub-district on its own: changing one reaches only those touching it', () => {
    const base = { ...createCityDoc({ name: 'own', seed: 1, now: 'n', id: 'o', size: 6000, stages: STAGES }), generatedThrough: THROUGH };
    const before = generate({ doc: base, fromStage: 0, stages: STAGES }).tree, at = STAGES.findIndex(s => s.id === 'subdistricts');
    const subs = (t: RegionNode) => { const out: RegionNode[] = []; walk(t, n => { if (n.kind === 'subdistrict') out.push(n); }); return out; };
    const cut = (n: RegionNode) => JSON.stringify(n.children.map(c => [c.kind, c.geometry.footprint]).sort());
    const one = subs(before).find(n => n.attrs['subdistrict.step'] === 5 && n.children.length > 20)!;
    const o = { id: 'u', stage: 'subdistricts', kind: 'subdistrict', anchor: pointIn(one), settings: { 'subdistrict.step': 4 }, createdAt: '2026-12-28T00:00:00Z' };
    const after = generate({ doc: { ...base, tree: before, overrides: [o] }, fromStage: at, stages: STAGES }).tree, was = new Map(subs(before).map(n => [n.id, n]));
    const changed = subs(after).filter(n => cut(n) !== cut(was.get(n.id)!));
    expect(changed.map(n => n.id)).toContain(one.id);
    expect(changed.length).toBeLessThan(subs(after).filter(n => n.children.length).length / 2);
    // (across a road at most: an arterial and its margins)
    const ring = one.geometry.footprint[0][0];
    for (const n of changed) if (n.id !== one.id) expect(Math.min(...n.geometry.footprint.flat(2).map(p => Math.min(...ring.map((a, i) => toSegment(p as [number, number], a, ring[(i + 1) % ring.length]))))), n.id).toBeLessThan(60);
  }, 120_000);

  it('records each street once, even where two sub-districts share it', () => {
    const keys = city(1).data!.streets!.map(st => [st.points[0], st.points[st.points.length - 1]].map(p => `${Math.round(p[0])},${Math.round(p[1])}`).sort().join('|'));
    expect(keys.length - new Set(keys).size).toBe(0);
  }, 120_000);

  it('runs a collector along open land in dense districts only', () => {
    // (open land within a district is a user's to leave)
    const plain = city(1), type = heldBy(plain, 'district', 'district.type'), left: RegionNode[] = [];
    for (const kind of ['urban', 'low-urban', 'suburban']) walk(plain, n => { if (n.kind === 'superblock' && type(n.id) === kind && left.filter(l => type(l.id) === kind).length < 2) { const subs = n.children.filter(c => c.kind === 'subdistrict'); if (subs.length > 1) left.push(subs[0]); } });
    const base = createCityDoc({ name: 'open', seed: 1, now: 'n', id: 'o', stages: STAGES });
    const overrides = left.map((n, i) => ({ id: `o${i}`, stage: 'subdistricts', kind: 'subdistrict', anchor: pointIn(n), settings: { 'subdistrict.step': 0 }, createdAt: '2026-12-31T00:00:00Z' }));
    const { tree } = generate({ doc: { ...base, overrides, generatedThrough: THROUGH }, fromStage: 0, stages: STAGES });
    expect(tree.data!.subdistrictStats!.edgeStreets).toBeGreaterThan(0);
    const typeOf = heldBy(tree, 'district', 'district.type');
    // (a street's end may lie on the land of the district it comes up to an arterial in)
    const sides = new Map<string, Set<unknown>>();
    walk(tree, n => { if (n.kind === 'collector' && n.attrs.edge) for (const { road } of n.data!.along!) sides.set(road, (sides.get(road) ?? new Set()).add(typeOf(n.id))); });
    for (const [road, types] of sides) expect([...types].some(t => t !== 'suburban' && t !== 'rural'), road).toBe(true);
  }, 120_000);

  it('makes bigger blocks where the step is lower', () => {
    const sizes = new Map<number, number[]>();
    walk(city(1), n => {
      if (n.kind !== 'subdistrict' || n.attrs['subdistrict.step'] === 0) return;
      const bs = n.children.filter(k => k.kind === 'block').map(k => area(k.geometry.footprint));
      const step = Number(n.attrs['subdistrict.step']);
      sizes.set(step, [...(sizes.get(step) ?? []), ...bs]);
    });
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
    const steps = [...sizes.keys()].sort((a, b) => a - b);
    expect(median(sizes.get(steps[0])!)).toBeGreaterThan(2 * median(sizes.get(steps[steps.length - 1])!));
  }, 120_000);
});

describe('zone pins', () => {
  it('keeps a pin the rules allow and drops one they forbid', async () => {
    const { centroid, containsPoint } = await import('../../grammar/polygon.js');
    const tree = city(1);
    const blocks: RegionNode[] = [];
    const typeOf = heldBy(tree, 'district', 'district.type');
    walk(tree, n => { if (n.kind === 'block' && containsPoint(n.geometry.footprint, centroid(n.geometry.footprint))) blocks.push(n); });
    const tb = blocks.find(b => typeOf(b.id) === 'town-business' && facesOn(b).includes('L') && b.attrs['block.zone'] !== 'HO')!;
    const sub = blocks.find(b => typeOf(b.id) === 'suburban')!;
    expect(tb && sub).toBeTruthy();
    const base = createCityDoc({ name: 'pins', seed: 1, now: 'n', id: 'o', stages: STAGES });
    const pin = (b: RegionNode, zone: string, k: number) => ({ id: `o${k}`, stage: 'blocks', kind: 'block', anchor: centroid(b.geometry.footprint), settings: { 'block.zone': zone }, createdAt: `2026-11-25T00:00:0${k}Z` });
    const res = generate({ doc: { ...base, generatedThrough: THROUGH, overrides: [pin(tb, 'HO', 1), pin(sub, 'UO', 2)] }, fromStage: 0, stages: STAGES });
    let pinned: RegionNode | undefined;
    walk(res.tree, n => { if (n.id === tb.id) pinned = n; });
    expect(pinned?.attrs['block.zone']).toBe('HO');
    expect(res.dropped.map(d => d.override.id)).toEqual(['o2']);
    expect(res.dropped[0].reason).toBe('invalid-setting');
  }, 120_000);

  it('zones every block by its district and the roads it faces', async () => {
    const { zoneFits } = await import('./zones.js');
    let zoned = 0, all = 0;
    const typeOf = heldBy(city(1), 'district', 'district.type');
    walk(city(1), n => {
      if (n.kind !== 'block') return;
      all++;
      if (isSpecial(n.attrs['block.zone'])) return; // (a scrap, or facing no road homes may: a park in any district)
      zoned++;
      expect(zoneFits(typeOf(n.id) as 'urban', facesOn(n), n.attrs['block.zone'] as 'MR'), n.id).toBe(true);
    });
    expect(zoned / all).toBeGreaterThan(0.6);
  }, 120_000);
});

describe('blocks at 30 km', () => {
  it('still divides the developed land', async () => {
    const { LARGE_SCALE } = await import('../testing.js');
    const L = LARGE_SCALE as unknown as Record<string, Record<string, number>> & { site: number };
    const base = createCityDoc({ name: '30', seed: 1, now: 'n', id: 'o', stages: STAGES });
    const doc = { ...base, site: { size: L.site }, parameters: Object.assign({}, ...STAGES.map(st => L[st.id])), generatedThrough: THROUGH };
    const stats = countsOf(generate({ doc, fromStage: 0, stages: STAGES }).tree, 'blocks');
    expect(stats.blocks).toBeGreaterThan(5000);
  }, 300_000);
});
