import { describe, expect, it } from 'vitest';
import { TYPES } from '../districts/rules.js';
import type { Developed } from '../blocks/rules.js';
import { allowed, codeOf, labelOf, spacing, STEP_BLOCKS, STEPS } from './rules.js';

const DEV = TYPES.filter(t => t !== 'countryside') as Developed[];

describe('density ladder', () => {
  it('codes a sub-district by type letter and step', () => {
    expect(codeOf('financial', 9)).toBe('F9');
    expect(codeOf('urban', 0)).toBe('U0');
    expect(codeOf('town-business', 6)).toBe('B6');
  });
  it('names it by type and level word', () => {
    expect(labelOf('financial', 9)).toBe('Financial High');
    expect(labelOf('financial', 8)).toBe('Financial Low');
    expect(labelOf('urban', 7)).toBe('Urban Mid');
    expect(labelOf('rural', 1)).toBe('Rural');
    expect(labelOf('urban', 0)).toBe('Open land');
  });
  it('allows only the type’s own steps, and 0 always', () => {
    expect(allowed('suburban', 5)).toBe(false);
    expect(allowed('suburban', 4)).toBe(true);
    expect(allowed('financial', 0)).toBe(true);
  });
  it('lists level 1 as the densest step', () => {
    expect(STEPS.financial).toEqual([9, 8]);
    expect(STEPS.rural).toEqual([1]);
  });
  it('keeps types next in rank within a step of each other', () => {
    for (let i = 1; i < DEV.length; i++) {
      const a = DEV[i - 1], b = DEV[i];
      const gap = Math.max(Math.min(...STEPS[a]) - Math.max(...STEPS[b]), Math.min(...STEPS[b]) - Math.max(...STEPS[a]));
      expect(gap, `${a}–${b}`).toBeLessThanOrEqual(1);
    }
  });
  it('spaces streets by the step table, its settings and Block size', () => {
    expect(spacing(9)).toEqual(STEP_BLOCKS[9]);
    expect(spacing(5, { depth5: 80 }).depth).toBe(80);
    expect(spacing(5, { blockSize: 2 }).length).toBe(2 * STEP_BLOCKS[5].length);
  });
  it('evens out the blocks of dense land: a little smaller the denser it is', () => {
    for (let k = 7; k <= 9; k++) { const [a, b] = [spacing(k), spacing(k - 1)]; expect(a.depth * a.length).toBeLessThan(b.depth * b.length); expect(a.depth * a.length).toBeGreaterThan(0.8 * b.depth * b.length); }
  });
  it('gives town cores the tightest blocks and rural land the largest', () => {
    for (let k = 1; k <= 9; k++) expect(spacing(5).depth * spacing(5).length).toBeLessThanOrEqual(spacing(k).depth * spacing(k).length);
    for (let k = 2; k <= 4; k++) expect(spacing(k).length).toBeLessThan(spacing(k - 1).length);
  });
});
