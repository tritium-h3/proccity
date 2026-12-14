import { describe, expect, it } from 'vitest';
import { choose, pieceStream, Refusal } from './decide.js';
import type { Candidates } from './types.js';

const C: Candidates = { values: [{ value: 'a', weight: 3 }, { value: 'b', weight: 1 }, { value: 'c', weight: 0 }] };
const R: Candidates = { min: 2, max: 6, step: 0.5 };

describe('the kernel', () => {
  it('takes a value set above that fits, by whoever set it', () => {
    expect(choose('x', 'x.v', C, { set: { value: 'b', by: 'user' } })).toEqual({ value: 'b', source: 'user' });
    expect(choose('x', 'x.v', C, { set: { value: 'c', by: 'rule' } })).toEqual({ value: 'c', source: 'above' });
  });
  it('drops a user’s value that isn’t a candidate, and decides without it', () => {
    expect(choose('x', 'x.v', C, { set: { value: 'z', by: 'user' } })).toEqual({ value: 'a', source: 'fallback', dropped: 'z' });
    expect(choose('x', 'x.v', R, { set: { value: 9, by: 'user' }, stored: 3 })).toEqual({ value: 3, source: 'stored', dropped: 9 });
  });
  it('refuses a rule’s value that isn’t a candidate', () => {
    expect(() => choose('x', 'x.v', C, { set: { value: 'z', by: 'rule' } })).toThrow(Refusal);
  });
  it('adjusts a stored value that no longer fits to the nearest candidate', () => {
    expect(choose('x', 'x.v', R, { stored: 9 })).toEqual({ value: 6, source: 'adjusted' });
    expect(choose('x', 'x.v', C, { stored: 'a' })).toEqual({ value: 'a', source: 'stored' });
  });
  it('draws by weight, never a weight of 0, else falls back to the heaviest', () => {
    const rng = pieceStream(1, 'site/p');
    for (let i = 0; i < 200; i++) expect(choose('x', 'x.v', C, { rng }).value).not.toBe('c');
    expect(choose('x', 'x.v', C, {})).toEqual({ value: 'a', source: 'fallback' });
  });
  it('gives each piece and name its own stream', () => {
    const a = pieceStream(1, 'site/p', 'x.v')(), b = pieceStream(1, 'site/q', 'x.v')(), c = pieceStream(1, 'site/p', 'x.w')();
    expect(new Set([a, b, c]).size).toBe(3);
    expect(pieceStream(1, 'site/p', 'x.v')()).toBe(a);
  });
});
