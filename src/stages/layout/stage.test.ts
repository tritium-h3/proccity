import { countsOf } from '../../pipeline/reports.js';
import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { walk } from '../../doc/tree.js';
import type { Override, RegionNode } from '../../doc/types.js';
import { checkPartition } from '../../grammar/partition.js';
import { area } from '../../grammar/polygon.js';
import { blockRow, rowLook } from './rows.js';
import { derive, nodes } from '../../levels/derive.js';
import { sampleFootprint } from '../../levels/footprint.js';
import type { Given } from '../../levels/types.js';
import { cityKernel } from '../kernel.js';
import { rect } from '../../grammar/polygon.js';
import { generate } from '../../pipeline/generate.js';
import { STAGES } from '../index.js';
import { declaredIn } from '../../pipeline/declaredIn.js';
import { LEFT_OUT } from '../declared.js';
import { givenOn, layLot, piecesOf } from './stage.js';

let cached: RegionNode | undefined;
function city(): RegionNode {
  if (!cached) {
    const base = createCityDoc({ name: 'layout', seed: 1, now: 'n', id: 'o', stages: STAGES });
    cached = generate({ doc: { ...base, generatedThrough: STAGES.findIndex(s => s.id === 'layout') }, fromStage: 0, stages: STAGES }).tree;
  }
  return cached;
}
const lotsOf = () => { const out: { lot: RegionNode; block: RegionNode }[] = []; walk(city(), n => { if (n.kind === 'block') for (const c of n.children) if (c.kind === 'lot') out.push({ lot: c, block: n }); }); return out; };

describe('layout stage', () => {
  it('comes right after lots', () => {
    const ids = STAGES.map(s => s.id);
    expect(ids.indexOf('layout')).toBe(ids.indexOf('lots') + 1);
  });

  it('lays out every zoned lot, its pieces partitioning it', { timeout: 120_000 }, () => {
    const all = lotsOf();
    expect(all.length).toBeGreaterThan(10_000);
    for (const [i, { lot }] of all.entries()) {
      expect(lot.children.length, lot.id).toBeGreaterThan(0);
      if (i % 40) continue;
      // Clipper's millimeter rounding along cut lines: allow 1 mm per meter of outline (as districts do).
      const outline = lot.geometry.footprint.flat().reduce((m, r) => m + r.reduce((t, p, k) => t + Math.hypot(r[(k + 1) % r.length][0] - p[0], r[(k + 1) % r.length][1] - p[1]), 0), 0);
      const r = checkPartition(lot.geometry, lot.children.map(c => c.geometry), Math.max(1e-4, (1e-3 * outline) / area(lot.geometry.footprint)));
      expect(r.problems, lot.id).toEqual([]);
    }
    const s = countsOf(city(), 'layout');
    expect(s.threw).toBe(0);
    expect(s.empty / s.lots).toBeLessThan(0.06);
  });

  it('gives every building a footprint, a height and a role; vacant lots none', () => {
    for (const { lot } of lotsOf()) {
      const bs = lot.children.filter(c => c.kind === 'building');
      if (lot.attrs['lot.empty'] === true) { expect(bs, lot.id).toHaveLength(0); continue; }
      for (const b of bs) {
        expect(Number(b.attrs.height), b.id).toBeGreaterThan(2);
        expect(['main', 'garage']).toContain(b.attrs.role);
      }
    }
  });

  it('builds a row block\'s lots side line to side line, at its setback', () => {
    let rows = 0;
    for (const { lot, block } of lotsOf()) {
      if (block.data?.row?.['layout.party-wall'] !== 'both' || lot.data?.layout?.['lot.empty'] !== false || lot.data.gaveWay?.some(g => g.id === LEFT_OUT)) continue;
      rows++;
      expect(lot.children.some(c => c.kind === 'building'), lot.id).toBe(true);
      // made above: the lot stores none of the block's decisions
      expect(lot.data!.layout!['layout.setback'], lot.id).toBeUndefined();
      expect(lot.data!.layout!['layout.left-yard'], lot.id).toBeUndefined();
    }
    expect(rows).toBeGreaterThan(500);
  });

  it('builds a lot that can\'t take its block\'s row without it, the rest keeping theirs', () => {
    const declared = declaredIn({ tree: city(), parameters: {}, overrides: [] }, STAGES), rule = (n: RegionNode, name: string) => { const ds = declared(n)[name]; return Array.isArray(ds) ? ds.findLast(d => d.by === 'rule')?.value : undefined; };
    const out = lotsOf().filter(x => x.lot.data?.gaveWay?.some(g => g.id === LEFT_OUT));
    expect(out.length).toBeGreaterThan(5);
    for (const { lot, block } of out) {
      expect(block.data!.row!['layout.party-wall']).toBe('both');
      const all = block.children.filter(c => c.kind === 'lot' && c.attrs['lot.empty'] !== true), without = all.filter(l => l.data?.gaveWay?.some(g => g.id === LEFT_OUT));
      expect(without.length * 2, block.id).toBeLessThanOrEqual(all.length);
      // none of the row's answers reach it, nor its building
      for (const n of [lot, ...lot.children.filter(c => c.kind === 'building')]) { expect(rule(n, 'layout.party-wall')).toBe('none'); for (const name of ['layout.setback', 'layout.height', 'building.row']) expect(rule(n, name), name).toBeUndefined(); }
      // (a fence its neighbor's stands for isn't built, and the yard has its ground)
      const own = (cs: RegionNode[]) => cs.filter(c => c.kind !== 'barrier' && c.kind !== 'yard').map(c => [c.kind, c.geometry]);
      expect(own(piecesOf(lot, layLot(lot, givenOn(declared, lot), 1, lot.data!.layout)))).toEqual(own(lot.children));
    }
  });

  it('stores a lot\'s decisions, which rebuild the same pieces', () => {
    const { lot } = lotsOf().find(x => x.lot.attrs['lot.empty'] !== true && x.block.attrs['block.zone'] === 'LR')!;
    // Rebuilt from its stored decisions, whatever the stream: the same pieces.
    const declared = declaredIn({ tree: city(), parameters: {}, overrides: [] }, STAGES);
    const rebuilt = piecesOf(lot, layLot(lot, givenOn(declared, lot), 12345, lot.data!.layout));
    expect(rebuilt.map(c => [c.kind, c.geometry])).toEqual(lot.children.map(c => [c.kind, c.geometry]));
  });
});

describe('the block\'s row decisions', () => {
  const site = createCityDoc({ name: 'r', seed: 1, now: 'n', id: 'o', stages: [] }).tree;
  const piece = (id: string) => ({ id, kind: 'block', parent: site, footprint: rect(0, 0, 50, 50) });
  const k = (overrides: Override[] = []) => cityKernel({ tree: site, overrides, seed: 1 });
  it('only in H zones, as shared', () => {
    expect(blockRow('LR', piece('site/b'), k(), { storefront: 1, other: 1 }).row).toEqual({});
    expect(blockRow('MCR', piece('site/b'), k(), { storefront: 1, other: 1 }).row).toEqual({});
    expect(blockRow('HCR', piece('site/b'), k(), { storefront: 1, other: 1 }).row).toMatchObject({ 'layout.party-wall': 'both', 'layout.setback': 0 });
    expect(blockRow('HCR', piece('site/b'), k(), { storefront: 0, other: 0 }).row).toEqual({ 'layout.party-wall': 'none' });
    expect(Number(blockRow('HR', piece('site/c'), k(), { storefront: 0, other: 1 }).row['layout.setback'])).toBeGreaterThanOrEqual(2);
  });
  it('fits the shallowest of its lots, keeping what was declared', () => {
    const row = (least: number, settings?: Override['settings']) => blockRow('HR', piece('site/c'), k(settings ? [{ id: 'u', stage: 'layout', kind: 'block', anchor: [25, 25], settings, createdAt: 't' }] : []), { storefront: 0, other: 1 }, [[least, least]]).row;
    const of = (r: ReturnType<typeof row>) => [Number(r['layout.setback']), Number(r['layout.building-depth'])];
    for (let least = 14; least < 30; least += 0.7) { const [setback, depth] = of(row(least)); expect(setback + depth + 3, `${least} m`).toBeLessThanOrEqual(least); expect(depth).toBeGreaterThanOrEqual(9); }
    // a setback or a back yard declared leaves the building less
    expect(of(row(20, { 'layout.setback': 7 }))[0]).toBe(7);
    expect(of(row(20, { 'layout.setback': 7 }))[1]).toBeLessThanOrEqual(10);
  });
  it('leaves how deep a building is to each lot where something declared depends on it', () => {
    const row = (zone: string, lots: [number, number][], settings: Override['settings']) => blockRow(zone, piece('site/c'), k([{ id: 'u', stage: 'layout', kind: 'block', anchor: [25, 25], settings, createdAt: 't' }]), { storefront: 1, other: 1 }, lots).row;
    for (const s of [{ 'layout.back-yard': 8 }, { 'layout.coverage': 0.6 }, { 'layout.floor-area-ratio': 1.5 }] as Override['settings'][]) for (const zone of ['HCR', 'HR']) {
      const r = row(zone, [[30, 30], [45, 40]], s);
      expect(r['layout.party-wall']).toBe('both');
      expect(r['layout.building-depth']).toBeUndefined();
      expect(Number(r['layout.setback'])).toBeLessThanOrEqual(4);
    }
    // its setback leaves the shallowest room for a building
    expect(Number(row('HR', [[18, 18], [45, 40]], { 'layout.back-yard': 8 })['layout.setback'])).toBeLessThanOrEqual(1);
    // a depth declared is each lot's already
    expect(row('HR', [[40, 40]], { 'layout.building-depth': 11 })['layout.building-depth']).toBeUndefined();
  });
  it('hands down answers every lot can hold what was declared with, whatever its own depth', () => {
    const lots: [string, [number, number]][] = [['HC', [16, 32]], ['HCO', [16, 46]], ['HCR', [18, 38]], ['HR', [14, 30]], ['HR', [14, 44]]];
    for (const s of [{ 'layout.back-yard': 8 }, { 'layout.back-yard': { min: 6, max: 10 } }, { 'layout.coverage': 0.55 }, { 'layout.floor-area-ratio': 1.4 }] as Override['settings'][]) for (const [zone, [w, d]] of lots) {
      const { row } = blockRow(zone, piece('site/c'), k([{ id: 'u', stage: 'layout', kind: 'block', anchor: [25, 25], settings: s, createdAt: 't' }]), { storefront: 1, other: 1 }, [[d, d], [36, 36]]);
      const user = Object.fromEntries(Object.entries(s).map(([name, value]) => [name, [{ value, by: 'user' as const, id: 'u', depth: 0 }]]));
      const sides = (['street-L', 'neighbor', 'neighbor', 'neighbor'] as const).map(facing => ({ facing, distance: 0 }));
      const r = derive('layout', { footprint: sampleFootprint(w, d), context: { sides, entrances: [] }, height: 200, plinth: 0, draw: false, rng: () => 0.4, given: { 'block.zone': zone, ...row, ...user } as Given });
      const at = [...nodes(r.tree)].flatMap(n => n.decided).find(x => x.name === Object.keys(s)[0])!, says = Object.values(s)[0] as number | { min: number; max: number };
      const [lo, hi] = typeof says === 'number' ? [says, says] : [says.min, says.max];
      expect(Number(at.value), `${zone} ${JSON.stringify(s)}`).toBeGreaterThanOrEqual(lo - 0.02); expect(Number(at.value)).toBeLessThanOrEqual(hi + 0.02);
    }
  });
  it('gives a row a house style only where all its buildings can take it', () => {
    const at = (houses: string[]) => rowLook('HR', piece('site/c'), k(), { 'building.row': 'one-style' }, houses)['building.style'];
    expect(at(['craftsman'])).toBe('craftsman');
    expect(['brick', 'stucco', 'concrete']).toContain(at([]));
    expect(rowLook('HR', piece('site/c'), k(), { 'building.row': 'eclectic' }, [])).toEqual({});
  });
});
