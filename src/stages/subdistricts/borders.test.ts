import { describe, expect, it } from 'vitest';
import type { MultiPolygon } from '../../doc/types.js';
import { area } from '../../grammar/polygon.js';
import { layBorders, type Bordering } from './borders.js';

const box = (x0: number, z0: number, x1: number, z1: number): MultiPolygon => [[[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]]];
const sub = (id: string, fp: MultiPolygon, over: Partial<Bordering> = {}): Bordering => ({ id, parent: 'p', fp, developed: true, dense: true, ...over });
const none = () => false;
const total = (r: ReturnType<typeof layBorders>) => [...r.rest, ...r.streets.flatMap(s => [...s.land.values()])].reduce((t, fp) => t + area(fp), 0);

describe('streets along sub-districts’ borders', () => {
  it('lays one street, one piece, between two in one superblock', () => {
    const r = layBorders([sub('a', box(0, 0, 500, 400)), sub('b', box(500, 0, 1000, 400))], 18, none);
    expect(r.streets).toHaveLength(1);
    const [street] = r.streets;
    expect(street.line.every(p => Math.abs(p[0] - 500) < 0.01)).toBe(true);
    expect([...street.land.keys()]).toEqual(['p']);
    expect(street.land.get('p')).toHaveLength(1);
    expect(area(street.land.get('p')!)).toBeCloseTo(18 * 400, 0);
    expect(total(r)).toBeCloseTo(1000 * 400, 0);
  });

  it('gives each superblock the half on its side', () => {
    const [street] = layBorders([sub('a', box(0, 0, 500, 400)), sub('b', box(500, 0, 1000, 400), { parent: 'q' })], 18, none).streets;
    expect([...street.land].map(([p, fp]) => [p, Math.round(area(fp))])).toEqual([['p', 9 * 400], ['q', 9 * 400]]);
  });

  it('runs a whole street on a dense side of undeveloped land, and none on a sparse one', () => {
    const open = sub('u', box(500, 0, 1000, 400), { developed: false });
    const dense = layBorders([sub('a', box(0, 0, 500, 400)), open], 18, none);
    expect(dense.streets.map(s => [s.edge, s.line.every(p => Math.abs(p[0] - 491) < 0.01)])).toEqual([[true, true]]);
    expect(area(dense.rest[0])).toBeCloseTo(482 * 400, 0);
    expect(area(dense.rest[1])).toBeCloseTo(500 * 400, 0);
    expect(layBorders([sub('a', box(0, 0, 500, 400), { dense: false }), open], 18, none).streets).toEqual([]);
  });

  it('lays none along an arterial, and shares the land where streets meet', () => {
    expect(layBorders([sub('a', box(0, 0, 500, 400)), sub('b', box(500, 0, 1000, 400))], 18, p => Math.abs(p[0] - 500) < 1).streets).toEqual([]);
    const r = layBorders([sub('a', box(0, 0, 500, 400)), sub('b', box(500, 0, 1000, 400)), sub('c', box(0, 400, 1000, 800))], 18, none);
    expect(r.streets).toHaveLength(3);
    expect(total(r)).toBeCloseTo(1000 * 800, 0);
  });

  it('leaves nothing of a sliver no wider than its street', () => {
    const r = layBorders([sub('a', box(0, 0, 500, 400)), sub('b', box(500, 0, 508, 400))], 18, none);
    expect(r.rest[1]).toEqual([]);
    expect(total(r)).toBeCloseTo(508 * 400, 0);
  });
});
