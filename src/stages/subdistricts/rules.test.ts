import { describe, expect, it } from 'vitest';
import { TYPES, type DistrictType } from '../districts/rules.js';
import { allowed, codeOf, labelOf, largeParks, spacing, STEP_BLOCKS, STEPS } from './rules.js';

const DEV = TYPES.filter(t => t !== 'countryside') as DistrictType[];

describe('large parks', () => {
  const subs = Array.from({ length: 100 }, (_, i) => ({ id: `s${i}`, type: (i % 10 < 2 ? 'rural' : 'urban') as DistrictType, step: i % 10 < 2 ? 1 : 7, ha: i % 7 ? 100 : 20, at: [(i % 10) * 1000, Math.floor(i / 10) * 1000] as [number, number] }));
  const luck = (id: string) => (Number(id.slice(1)) * 0.6180339) % 1, picked = (l = subs, many = 3) => [...largeParks(l, many, 10_000, luck)].map(id => subs.find(s => s.id === id)!);
  it('are as many as asked, in town, where there’s room, well apart', () => {
    for (const many of [0, 1, 2, 3]) expect(picked(subs, many).length).toBe(many);
    const p = picked();
    for (const s of p) expect([s.type, s.ha]).toEqual(['urban', 100]);
    for (const a of p) for (const b of p) if (a !== b) expect(Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1])).toBeGreaterThan(2500);
  });
  it('stay where they are when another sub-district changes', () => {
    const was = picked().map(s => s.id), other = subs.find(s => s.type === 'urban' && s.ha === 100 && !was.includes(s.id))!;
    expect(picked(subs.filter(s => s !== other)).map(s => s.id)).toEqual(was);
  });
  it('are fewer where there’s nowhere for them', () => expect(picked(subs.slice(0, 4)).length).toBeLessThan(3));
});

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
