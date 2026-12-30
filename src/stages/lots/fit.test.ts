import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { walk } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode } from '../../doc/types.js';
import { area, rect } from '../../grammar/polygon.js';
import type { Declared, Given } from '../../levels/types.js';
import { generate } from '../../pipeline/generate.js';
import { STAGES } from '../index.js';
import { cutTo, fared } from './fit.js';
import { askedLot } from './rules.js';

// a 160 × 60 m block with streets all round
const W = 160, D = 60, block = rect(0, 0, W, D), edge = (p: Point2) => Math.min(p[0], p[1], W - p[0], D - p[1]) < 0.1;
const front = (l: MultiPolygon) => { const r = l[0][0]; let most = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; if (edge([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])) most = Math.max(most, Math.hypot(b[0] - a[0], b[1] - a[1])); } return most; };
const cut = (values: Record<string, Declared>, depths: Record<string, number> = {}) => {
  const given: Given = Object.fromEntries(Object.entries(values).map(([k, value]) => [k, [{ value, by: 'user', id: k, depth: depths[k] ?? 1 }]]));
  const { out } = cutTo(block, askedLot({ frontage: 16, depth: 30 }, n => values[n]), { allowed: edge }, given, front);
  expect(area(out.lots.flat())).toBeCloseTo(W * D, 0);
  return { lots: out.lots, held: Object.fromEntries(fared(given, out.lots, out.lots.map(front)).map(f => [f.name, f.held])) };
};

describe('lots as declared', () => {
  it('are as many as declared', () => {
    for (const n of [2, 6, 8, 12, 14]) expect(cut({ 'block.lot-count': n }).lots.length, String(n)).toBe(n);
  });
  it('are within a range', () => {
    const { lots, held } = cut({ 'block.lot-count': { min: 5, max: 7 } });
    expect(lots.length).toBeGreaterThanOrEqual(5); expect(lots.length).toBeLessThanOrEqual(7);
    expect(held['block.lot-count']).toBe(true);
  });
  it('are about as wide as declared', () => {
    for (const w of [20, 26, 40]) expect(cut({ 'block.lot-frontage': w }).held, String(w)).toEqual({ 'block.lot-frontage': true });
  });
  it('are as deep as the block allows: one or two rows', () => {
    expect(cut({ 'block.lot-depth': 30 }).held['block.lot-depth']).toBe(true);
    expect(cut({ 'block.lot-depth': 200 }).held['block.lot-depth']).toBe(false);
  });
  it('say so where a count can’t be had, and come nearest', () => {
    const { lots, held } = cut({ 'block.lot-count': 60 });
    expect(held['block.lot-count']).toBe(false);
    expect(lots.length).toBeGreaterThan(14);
  });
});

describe('blocks follow the lots declared for them', () => {
  const LOTS = STAGES.findIndex(s => s.id === 'lots');
  const city = (parameters: Record<string, Declared>) => {
    const { tree } = generate({ doc: { ...createCityDoc({ name: 'f', seed: 1, now: 'n', id: 'o', size: 6000, stages: STAGES }), generatedThrough: LOTS, parameters }, fromStage: 0, stages: STAGES }), blocks: RegionNode[] = [];
    walk(tree, n => { if (n.kind === 'block' && String(n.attrs['block.zone'])[0] === 'H') blocks.push(n); });
    const mean = (f: (n: RegionNode) => number) => blocks.reduce((t, n) => t + f(n), 0) / blocks.length;
    return { area: mean(n => area(n.geometry.footprint)), lots: mean(n => n.children.filter(c => c.kind === 'lot').length), ids: blocks.map(n => JSON.stringify(n.geometry.footprint)) };
  };
  const plain = city({});
  it('larger lots get larger blocks, with about as many lots', () => {
    const large = city({ 'block.lot-size': 1.5 });
    expect(large.area).toBeGreaterThan(1.5 * plain.area);
    expect(large.lots / plain.lots).toBeGreaterThan(0.75); expect(large.lots / plain.lots).toBeLessThan(1.35);
  }, 60_000);
  it('a block size declared stays', () => {
    const steps = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(k => [[`subdistrict.block-depth-${k}`, 60], [`subdistrict.block-length-${k}`, 110]]));
    expect(city({ ...steps, 'block.lot-size': 1.5 }).ids).toEqual(city(steps).ids);
  }, 60_000);
  it('a count moves no street', () => expect(city({ 'block.lot-count': 6 }).ids).toEqual(plain.ids), 60_000);
});
