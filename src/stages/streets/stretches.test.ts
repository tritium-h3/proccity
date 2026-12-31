import { describe, expect, it } from 'vitest';
import type { Point2 } from '../../doc/types.js';
import { inOrder, stretchesOf, type Unit } from './stretches.js';

const unit = (id: string, from: number, to: number, types: Record<string, number>, declared = ''): Unit =>
  ({ id, points: [[from, 0], [to, 0]] as Point2[], length: Math.abs(to - from), types: new Map(Object.entries(types)), declared });
const always = () => true;

describe('stretches', () => {
  it('follow the route end to end, turning roads drawn the other way', () => {
    const o = inOrder([unit('b', 200, 100, {}), unit('c', 200, 300, {}), unit('a', 0, 100, {})]);
    const ids = o.map(x => x.unit.id + (x.back ? '-' : '+'));
    expect([['a+', 'b-', 'c+'], ['c-', 'b+', 'a-']]).toContainEqual(ids);
  });
  it('never change a local road', () => {
    const s = stretchesOf([unit('a', 0, 900, { suburban: 900 }), unit('b', 900, 2000, { financial: 1100 })], 'L', always);
    expect(s.map(x => x.type)).toEqual(['financial']);
  });
  it('ignore what’s different for a short way only', () => {
    const us = [unit('a', 0, 900, { suburban: 900 }), unit('b', 900, 1200, { urban: 300 }), unit('c', 1200, 2000, { suburban: 800 })];
    expect(stretchesOf(us, 'C', always).length).toBe(1);
  });
  it('change a collector where it’s long enough and meets a big road, and only there', () => {
    const us = [unit('a', 0, 900, { suburban: 900 }), unit('b', 900, 1800, { urban: 900 })];
    expect(stretchesOf(us, 'C', always).map(x => x.type).sort()).toEqual(['suburban', 'urban']);
    expect(stretchesOf(us, 'C', () => false).length).toBe(1);
    expect(stretchesOf(us, 'A', always).length).toBe(1);
  });
  it('keep sidewalks unless it’s all far rural', () => {
    const walks = (t: Record<string, number>) => stretchesOf([unit('a', 0, 1000, t)], 'C', always)[0].sidewalks;
    expect(walks({ rural: 1000 })).toBe(false);
    expect(walks({ rural: 600, countryside: 400 })).toBe(false);
    expect(walks({ rural: 990, suburban: 10 })).toBe(true);
    expect(walks({ countryside: 1000 })).toBe(false);
  });
  it('change where a user declared something on part of the way', () => {
    expect(stretchesOf([unit('a', 0, 100, { urban: 100 }), unit('b', 100, 200, { urban: 100 }, 'x')], 'L', always).length).toBe(2);
  });
});
