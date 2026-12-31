import { describe, expect, it } from 'vitest';
import { area, rect } from '../../grammar/polygon.js';
import { checkPartition } from '../../grammar/partition.js';
import { makeSlab } from '../../grammar/slab.js';
import { draw } from '../../levels/decide.js';
import { createRng } from '../../pipeline/seeds.js';
import { SPECIAL } from '../blocks/rules.js';
import { farmhouse, fields } from './farm.js';
import { givenBy, LOT_USES, useCandidates, USES_OF } from './uses.js';

describe('what a lot in a special zone is for', () => {
  it('is one of its zone’s uses, on any lot', () => {
    for (const zone of SPECIAL) for (const ha of [0.05, 0.6, 2, 9]) for (const step of [0, 3, 6, 9]) {
      const c = useCandidates(zone, { ha, short: 80 * Math.sqrt(ha), step, water: false }), rng = createRng(1);
      for (let i = 0; i < 20; i++) { const use = draw(c, rng) as keyof typeof USES_OF; expect(USES_OF[use].zone, use).toBe(zone); expect(use).not.toBe('shore'); }
    }
  });
  it('gives its building a size its lot has room for', () => {
    for (const u of LOT_USES) for (let s = 0; s < 20; s++) { const w = givenBy(u, 60, createRng(s))['layout.building-width']; if (w !== undefined) expect(Number(w)).toBeLessThanOrEqual(27); }
  });
});

describe('farmland', () => {
  const block = rect(0, 0, 900, 500), sides = [{ from: [0, 0], to: [900, 0], facing: 'L' }, { from: [900, 0], to: [900, 500], facing: 'open' }] as { from: [number, number]; to: [number, number]; facing: string }[];
  it('has its farmhouse on the road', () => {
    const h = farmhouse(block, sides)!;
    expect(area(h)).toBeCloseTo(4800);
    expect(Math.min(...h[0][0].map(p => p[1]))).toBe(0);
    expect(farmhouse(rect(0, 0, 100, 100), [{ from: [0, 0], to: [100, 0], facing: 'L' }])).toBeNull();
  });
  it('is cut into fields that fill it', () => {
    for (let s = 0; s < 10; s++) {
      const made = fields(block, createRng(s));
      expect(made.length).toBeGreaterThan(3);
      expect(checkPartition(makeSlab(block), made.map(f => makeSlab(f)), 1e-5).problems).toEqual([]);
      for (const f of made) expect(area(f)).toBeLessThan(1.7 * 7e4);
    }
  });
});
