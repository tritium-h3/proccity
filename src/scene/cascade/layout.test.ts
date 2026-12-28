import { describe, expect, it } from 'vitest';
import { accepts, cascadeSizes, liveLevels, place } from './layout.js';

describe('cascadeSizes', () => {
  it('doubles from 0.025 m pixels until the next level would cover the site', () => {
    const s = cascadeSizes(10000);
    expect(s).toHaveLength(9);
    expect(s[0]).toBeCloseTo(25.6);
    expect(s[8]).toBeCloseTo(6553.6);
    for (let i = 1; i < s.length; i++) expect(s[i]).toBeCloseTo(2 * s[i - 1]);
  });
  it('caps the number of levels', () => {
    expect(cascadeSizes(60000)).toHaveLength(10);
  });
});

describe('place', () => {
  it('snaps to an eighth of the level', () => {
    expect(place(102.4, [5, 5])).toEqual(place(102.4, [6, 5]));
    expect(place(102.4, [20, 5])).not.toEqual(place(102.4, [5, 5]));
  });
  it('keeps the focus near the centre', () => {
    for (const f of [[0, 0], [123.4, -987.6], [-5000, 31]] as [number, number][]) {
      const p = place(204.8, f);
      expect(Math.abs(p.minX + p.size / 2 - f[0])).toBeLessThanOrEqual(204.8 / 8);
      expect(Math.abs(p.minZ + p.size / 2 - f[1])).toBeLessThanOrEqual(204.8 / 8);
      expect(p.size).toBe(204.8);
    }
  });
});

describe('liveLevels', () => {
  it('skips levels much finer than a screen pixel', () => {
    const s = cascadeSizes(10000);
    // pixels: 0.025, 0.05, 0.1, 0.2, 0.4, 0.8, 1.6, …; ground pixel 1 m → finer than 0.5 m is skipped
    expect(liveLevels(s, 1024, 1)).toEqual([false, false, false, false, false, true, true, true, true]);
    expect(liveLevels(s, 1024, 0).every(Boolean)).toBe(true);
  });
});

describe('accepts', () => {
  it('rejects a result painted for an older placement', () => {
    const a = place(102.4, [5, 5]);
    expect(accepts(a, place(102.4, [6, 5]))).toBe(true);
    expect(accepts(a, place(102.4, [40, 5]))).toBe(false);
  });
});
