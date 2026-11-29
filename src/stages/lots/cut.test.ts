import { describe, expect, it } from 'vitest';
import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { checkPartition } from '../../grammar/partition.js';
import { area, rect } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { obb } from '../blocks/geometry.js';
import { cutBlock } from './cut.js';

// Allowed roads along chosen sides of the box [0, w] × [0, h]: points within 0.5 m of that side.
const sides = (w: number, h: number, which: ('S' | 'N' | 'W' | 'E')[]) => (p: Point2) =>
  (which.includes('S') && Math.abs(p[1]) < 0.5) || (which.includes('N') && Math.abs(p[1] - h) < 0.5)
  || (which.includes('W') && Math.abs(p[0]) < 0.5) || (which.includes('E') && Math.abs(p[0] - w) < 0.5);

/** Does the lot's outline touch an allowed road (sampled every metre)? */
function fronts(lot: MultiPolygon, allowed: (p: Point2) => boolean): boolean {
  for (const poly of lot) for (const ring of poly) for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]));
    for (let k = 0; k < n; k++) if (allowed([a[0] + ((b[0] - a[0]) * (k + 0.5)) / n, a[1] + ((b[1] - a[1]) * (k + 0.5)) / n])) return true;
  }
  return false;
}
function partitions(block: MultiPolygon, out: { lots: MultiPolygon[]; open: MultiPolygon | null }) {
  const kids = [...out.lots, ...(out.open ? [out.open] : [])];
  expect(checkPartition(makeSlab(block), kids.map(k => makeSlab(k)), 1e-4).problems).toEqual([]);
}

describe('cutting a block into lots', () => {
  it('makes two rows of lots in a block with roads on both long sides', () => {
    const block = rect(0, 0, 100, 50), allowed = sides(100, 50, ['S', 'N']);
    const out = cutBlock(block, { target: { frontage: 12, depth: 24 }, allowed });
    partitions(block, out);
    expect(out.lots.length).toBeGreaterThanOrEqual(12);
    expect(out.lots.length).toBeLessThanOrEqual(20);
    for (const l of out.lots) {
      expect(fronts(l, allowed)).toBe(true);
      expect(obb(l).short).toBeLessThan(30); // a row, not the whole depth
    }
  });
  it('keeps one row where only one side has a road', () => {
    const block = rect(0, 0, 200, 50), allowed = sides(200, 50, ['S']);
    const out = cutBlock(block, { target: { frontage: 7, depth: 20 }, allowed });
    partitions(block, out);
    for (const l of out.lots) expect(fronts(l, allowed)).toBe(true);
    // 40 m deep (open ground beyond), so at least 16 m wide: 12 lots.
    expect(out.lots.length).toBeGreaterThanOrEqual(11);
  });
  it('leaves open ground in the middle of a very deep block', () => {
    const block = rect(0, 0, 300, 300), allowed = sides(300, 300, ['S', 'N', 'W', 'E']);
    const out = cutBlock(block, { target: { frontage: 12, depth: 24 }, allowed });
    partitions(block, out);
    expect(out.open).not.toBeNull();
    for (const l of out.lots) expect(fronts(l, allowed)).toBe(true);
  });
  it('keeps a big-lot block of ordinary size whole', () => {
    const block = rect(0, 0, 150, 70);
    const out = cutBlock(block, { target: { frontage: 160, depth: 70 }, allowed: sides(150, 70, ['S', 'N', 'W', 'E']) });
    expect(out.lots).toHaveLength(1);
  });
  it('keeps a lot with no other frontage whole rather than strand part of it', () => {
    // A road along a short stub of the west side only.
    const block = rect(0, 0, 100, 100);
    const allowed = (p: Point2) => Math.abs(p[0]) < 0.5 && p[1] < 15;
    const out = cutBlock(block, { target: { frontage: 12, depth: 24 }, allowed });
    for (const l of out.lots) expect(fronts(l, allowed)).toBe(true);
  });
  it('cuts an L-shaped block into single-polygon lots', () => {
    const block: MultiPolygon = [[[[0, 0], [120, 0], [120, 50], [50, 50], [50, 120], [0, 120]]]];
    const allowed = (p: Point2) => p[0] < 0.5 || p[1] < 0.5 || Math.abs(p[0] - 120) < 0.5 || Math.abs(p[1] - 120) < 0.5;
    const out = cutBlock(block, { target: { frontage: 12, depth: 24 }, allowed });
    partitions(block, out);
    for (const l of out.lots) { expect(l).toHaveLength(1); expect(area(l)).toBeGreaterThan(100); }
    expect(out.lots.length).toBeGreaterThan(10);
  });
  it('leaves land beyond lot depth of any allowed road as open ground', () => {
    // A deep block with an allowed road along the south only: the north is far from it.
    const block = rect(0, 0, 200, 200), allowed = sides(200, 200, ['S']);
    const out = cutBlock(block, { target: { frontage: 12, depth: 24 }, allowed });
    partitions(block, out);
    expect(out.open).not.toBeNull();
    for (const l of out.lots) {
      expect(fronts(l, allowed), JSON.stringify(obb(l))).toBe(true);
      expect(area(l), JSON.stringify(obb(l))).toBeLessThan(6 * 12 * 24); // no lot wrapping round the open ground
    }
  });
  it('never makes strips running the block’s length that front only on its ends', () => {
    // Roads all round, ends included: repeated spine cuts left lots 200 m long and 10 m wide.
    const block = rect(0, 0, 200, 80), allowed = sides(200, 80, ['S', 'N', 'W', 'E']);
    const out = cutBlock(block, { target: { frontage: 7, depth: 20 }, allowed });
    partitions(block, out);
    for (const l of out.lots) expect(obb(l).long, JSON.stringify(obb(l))).toBeLessThan(80);
  });
  it('never fronts a lot on less than the target frontage: lots stretch instead', () => {
    // 103 m of road each side, 12 m frontage: 8 lots a row of ~12.9 m, never 9 narrower ones.
    const block = rect(0, 0, 103, 50), allowed = sides(103, 50, ['S', 'N']);
    const out = cutBlock(block, { target: { frontage: 12, depth: 24 }, allowed });
    partitions(block, out);
    for (const l of out.lots) {
      const b = obb(l), along = Math.abs(Math.cos(b.axis)) > 0.7 ? b.long : b.short; // x extent
      expect(along, JSON.stringify(b)).toBeGreaterThanOrEqual(12 - 0.1);
    }
    expect(out.lots.length).toBeLessThanOrEqual(16);
  });
  it('widens deep lots: none more than 2.5 times deeper than it is wide', () => {
    // Two rows 45 m deep (12 × 24 targets): at least 18 m of frontage each, so 6 a row, not 10.
    const block = rect(0, 0, 120, 90), allowed = sides(120, 90, ['S', 'N']);
    const out = cutBlock(block, { target: { frontage: 12, depth: 24 }, allowed });
    partitions(block, out);
    expect(out.lots.length).toBeLessThanOrEqual(12);
    for (const l of out.lots) expect(obb(l).short, JSON.stringify(obb(l))).toBeGreaterThanOrEqual(45 / 2.5 - 0.2);
  });
  it('cuts lots facing the higher-ranked road first (the owner: lots favour the same road)', () => {
    // A 60 × 120 m block: a local road along its short south side, a collector along its long west
    // side, both allowed. Unranked, lots face the south road in rows; ranked, a row a lot deep runs
    // along the collector and its lots face it.
    const block = rect(0, 0, 60, 120), allowed = sides(60, 120, ['S', 'W']);
    const rank = (p: Point2) => (Math.abs(p[0]) < 0.5 ? 2 : 1);
    const target = { frontage: 12, depth: 24 };
    // Lots along the west road, cut square to it: touching it for a frontage, no deeper than a lot.
    const facesWest = (l: MultiPolygon) => {
      let run = 0;
      for (const ring of l[0]) for (let i = 0; i < ring.length; i++) { const a = ring[i], c = ring[(i + 1) % ring.length]; if (Math.abs(a[0]) < 0.5 && Math.abs(c[0]) < 0.5) run += Math.abs(c[1] - a[1]); }
      const xs = l[0][0].map(p => p[0]);
      return run >= 12 - 0.1 && Math.max(...xs) <= 1.4 * 24;
    };
    const plain = cutBlock(block, { target, allowed }), ranked = cutBlock(block, { target, allowed, rank });
    partitions(block, ranked);
    expect(ranked.lots.filter(facesWest).length).toBeGreaterThan(plain.lots.filter(facesWest).length + 2);
    for (const l of ranked.lots) expect(fronts(l, allowed)).toBe(true);
  });
  it('cuts a block with one allowed road the same, ranked or not', () => {
    const block = rect(0, 0, 100, 50), allowed = sides(100, 50, ['S']), target = { frontage: 12, depth: 24 };
    const a = cutBlock(block, { target, allowed }), b = cutBlock(block, { target, allowed, rank: () => 5 });
    expect(b.lots.map(area)).toEqual(a.lots.map(area));
  });
});
