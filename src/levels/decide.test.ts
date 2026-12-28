import { describe, expect, it } from 'vitest';
import { choose, declaredAs, effective, givingWay, pieceStream, Refusal } from './decide.js';
import type { Candidates, Declaration, Declared, Given } from './types.js';

const C: Candidates = { values: [{ value: 'a', weight: 3 }, { value: 'b', weight: 1 }, { value: 'c', weight: 0 }] };
const R: Candidates = { min: 2, max: 6, step: 0.5 };

describe('the kernel', () => {
  it('takes a value set above that fits, by whoever set it', () => {
    expect(choose('x', 'x.v', C, { declared: [{ value: 'b', by: 'user' }] })).toMatchObject({ value: 'b', source: 'user' });
    expect(choose('x', 'x.v', C, { declared: [{ value: 'c', by: 'rule' }] })).toMatchObject({ value: 'c', source: 'above' });
  });
  it('drops a user’s value that isn’t a candidate, and decides without it', () => {
    expect(choose('x', 'x.v', C, { declared: [{ value: 'z', by: 'user' }], yielding: true })).toMatchObject({ value: 'a', source: 'fallback', gaveWay: { value: 'z' } });
    expect(choose('x', 'x.v', R, { declared: [{ value: 9, by: 'user' }], stored: 3, yielding: true })).toMatchObject({ value: 3, source: 'stored', gaveWay: { value: 9 } });
  });
  it('refuses a rule’s value that isn’t a candidate', () => {
    expect(() => choose('x', 'x.v', C, { declared: [{ value: 'z', by: 'rule' }] })).toThrow(Refusal);
  });
  it('keeps the nearest user’s and what rules narrow below it, and lets a rule only narrow', () => {
    const user = (value: Declared) => ({ value, by: 'user' as const }), rule = (value: Declared) => ({ value, by: 'rule' as const });
    // a user replaces what's above, a rule's selection or another user's answer
    expect(choose('x', 'x.v', C, { declared: [rule(['a']), user('b')] })).toMatchObject({ value: 'b', source: 'user' });
    expect(choose('x', 'x.v', C, { declared: [user('a'), user('b')] }).value).toBe('b');
    // a rule draws within a user's selection
    expect(choose('x', 'x.v', C, { declared: [user(['b', 'c']), rule('c')] })).toMatchObject({ value: 'c', source: 'above' });
    // a rule's answer against a user's above it: the user's gave way there
    expect(effective([user('a'), rule('b')])).toEqual([rule('b')]);
  });
  it('takes both answers of a yes or no as an override, which undeclared isn’t', () => {
    const yesNo: Candidates = { values: [{ value: true, weight: 1 }, { value: false, weight: 3 }] }, yes: Declaration = { value: true, by: 'user' };
    expect(choose('x', 'x.v', yesNo, { declared: [yes] })).toMatchObject({ value: true, source: 'user' });
    const both = { declared: [yes, { value: [true, false], by: 'user' as const }] }, rng = pieceStream(3, 'site/p');
    const drawn = Array.from({ length: 200 }, () => choose('x', 'x.v', yesNo, { ...both, rng }).value);
    expect(drawn.filter(v => v === false).length).toBeGreaterThan(100);
    expect(drawn).toContain(true);
    // a rule below may still narrow it
    expect(choose('x', 'x.v', yesNo, { declared: [...both.declared, { value: true, by: 'rule' }] })).toMatchObject({ value: true, source: 'above' });
  });
  it('chooses within a declared limit', () => {
    const rng = pieceStream(3, 'site/p');
    for (let i = 0; i < 100; i++) {
      const v = Number(choose('x', 'x.v', R, { declared: [{ value: { min: 3, max: 4 }, by: 'user' }], rng }).value);
      expect(v).toBeGreaterThanOrEqual(3); expect(v).toBeLessThanOrEqual(4);
      expect(['a', 'c']).toContain(choose('x', 'x.v', C, { declared: [{ value: ['a', 'c'], by: 'user' }], rng }).value);
    }
  });
  it('draws only what’s usual, but takes anything possible that’s declared', () => {
    const U: Candidates = { min: 0, max: 20, step: 0.5, usual: [3, 10] }, S: Candidates = { values: [{ value: 'a' }, { value: 'glass', unusual: true }] };
    const rng = pieceStream(4, 'site/p');
    for (let i = 0; i < 200; i++) {
      const v = Number(choose('x', 'x.v', U, { rng }).value);
      expect(v).toBeGreaterThanOrEqual(3); expect(v).toBeLessThanOrEqual(10);
      expect(choose('x', 'x.v', S, { rng }).value).toBe('a');
    }
    expect(choose('x', 'x.v', U, { declared: [{ value: 15, by: 'user' }] }).value).toBe(15);
    expect(choose('x', 'x.v', S, { declared: [{ value: 'glass', by: 'user' }] }).value).toBe('glass');
  });
  it('gives way the most distant first, and only what’s at fault', () => {
    const at = (value: Declared, depth: number) => [{ value, by: 'user' as const, id: `u${depth}`, depth }];
    const given = { 'x.far': at(1, 0), 'x.bad': at(2, 1), 'x.near': at(3, 2) };
    const r = givingWay(given, g => { if (g['x.bad']) throw new Refusal('x', 'no'); return Object.keys(g); });
    expect(r.gaveWay.map(g => g.name)).toEqual(['x.bad']);
    expect(r.built).toEqual(['x.far', 'x.near']);
    expect(() => givingWay(given, () => { throw new Refusal('x', 'never'); })).toThrow(Refusal);
  });
  it('adjusts a stored value that no longer fits to the nearest candidate', () => {
    expect(choose('x', 'x.v', R, { stored: 9 })).toMatchObject({ value: 6, source: 'adjusted' });
    expect(choose('x', 'x.v', C, { stored: 'a' })).toMatchObject({ value: 'a', source: 'stored' });
  });
  it('draws by weight, never a weight of 0, else falls back to the heaviest', () => {
    const rng = pieceStream(1, 'site/p');
    for (let i = 0; i < 200; i++) expect(choose('x', 'x.v', C, { rng }).value).not.toBe('c');
    expect(choose('x', 'x.v', C, {})).toMatchObject({ value: 'a', source: 'fallback' });
  });
  it('gives each piece and name its own stream', () => {
    const a = pieceStream(1, 'site/p', 'x.v')(), b = pieceStream(1, 'site/q', 'x.v')(), c = pieceStream(1, 'site/p', 'x.w')();
    expect(new Set([a, b, c]).size).toBe(3);
    expect(pieceStream(1, 'site/p', 'x.v')()).toBe(a);
  });
});

describe('giving way across linked decisions', () => {
  const linked = { 'a.count': ['b.height'] };
  const build = (g: Given) => {
    const one = (name: string) => declaredAs(g[name]) as number | undefined;
    if ((one('a.count') ?? 0) * 3 > (one('b.height') ?? Infinity)) throw new Refusal('a', 'no room');
    return [one('a.count'), one('b.height')];
  };
  const by = (who: 'user' | 'rule', value: number, depth: number): Declaration[] => [{ value, by: who, depth, ...(who === 'user' ? { id: `${who}${depth}` } : {}) }];
  it('a user’s value overrides what a rule declared above it on a linked decision', () => {
    const r = givingWay({ 'a.count': by('user', 6, 5), 'b.height': by('rule', 11, 4) }, build, linked);
    expect(r.built).toEqual([6, undefined]);
    expect(r.gaveWay.map(g => g.name)).toEqual(['b.height']);
  });
  it('but not one below it, nor one that isn’t linked', () => {
    expect(givingWay({ 'a.count': by('user', 6, 3), 'b.height': by('rule', 11, 4) }, build, linked).built).toEqual([undefined, 11]);
    expect(givingWay({ 'a.count': by('user', 6, 5), 'b.height': by('rule', 11, 4) }, build).built).toEqual([undefined, 11]);
  });
  it('of two users’ values the more distant gives way', () => {
    expect(givingWay({ 'a.count': by('user', 6, 5), 'b.height': by('user', 12, 4) }, build, linked).built).toEqual([6, undefined]);
    expect(givingWay({ 'a.count': by('user', 6, 2), 'b.height': by('user', 12, 4) }, build, linked).built).toEqual([undefined, 12]);
  });
  it('a rule sees ranges declared together', () => {
    expect(declaredAs([{ value: { min: 0, max: 15 }, by: 'user', depth: 1 }, { value: { min: 5, max: 20 }, by: 'rule', depth: 2 }])).toEqual({ min: 5, max: 15 });
    expect(declaredAs([])).toBeUndefined();
  });
});
