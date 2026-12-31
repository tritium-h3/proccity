import { describe, expect, it } from 'vitest';
import type { OutlineSide, Point2 } from '../../doc/types.js';
import { numberSides, type NumberedRoute } from './numbers.js';

const main: NumberedRoute = { id: 'm', name: 'Main Street', segments: [[[0, 0], [200, 0]], [[200, 0], [400, 0]]], half: 6, rural: false };
const cross: NumberedRoute = { id: 'x', name: 'Oak Avenue', segments: [[[200, 6], [200, 300]]], half: 6, rural: false };
const routes = new Map([main, cross].map(r => [r.id, r]));
const side = (from: Point2, to: Point2, road = 'm'): OutlineSide => ({ from, to, facing: 'L', road });
/** Two blocks on each side of Main Street, either side of Oak. */
const blocks = () => [[side([10, 6], [194, 6])], [side([206, 6], [390, 6])], [side([194, -6], [10, -6])], [side([390, -6], [206, -6])]];
const range = (s: OutlineSide) => [Math.min(...s.numbers!), Math.max(...s.numbers!)];

describe('numberSides', () => {
  it('gives each side of a block its range: a new hundred past the cross street, one parity on each side', () => {
    const b = blocks();
    numberSides(b, routes, [0, 0]);
    expect(b.map(([s]) => s.street)).toEqual(Array(4).fill('Main Street'));
    expect(b.map(([s]) => Math.floor(range(s)[0] / 100))).toEqual([0, 1, 0, 1]);
    for (const [s] of b) expect(s.numbers![0] % 2).toBe(s.numbers![1] % 2);
    expect(b[0][0].numbers![0] % 2).toBe(b[1][0].numbers![0] % 2);
    expect(b[0][0].numbers![0] % 2).not.toBe(b[2][0].numbers![0] % 2);
  });
  it('counts up from the center, whichever way a side or a street runs', () => {
    const b = blocks();
    numberSides(b, routes, [400, 0]);
    expect(b[0][0].numbers![0]).toBeGreaterThan(b[0][0].numbers![1]);
    expect(range(b[0][0])[0]).toBeGreaterThan(range(b[1][0])[1]);
  });
  it('never lets ranges on one side of a street overlap', () => {
    // (round a corner, and many short blocks)
    const b = [[side([10, 6], [120, 6])], [side([90, 6], [200, 6])], ...Array.from({ length: 10 }, (_, i) => [side([210 + i * 15, 6], [224 + i * 15, 6])])];
    numberSides(b, routes, [0, 0]);
    const rs = b.map(([s]) => range(s));
    for (let i = 1; i < rs.length; i++) expect(rs[i][0]).toBeGreaterThan(rs[i - 1][1]);
  });
  it('leaves room for every lot of a block whose stretch another lies along too', () => {
    const b = [[side([10, 6], [390, 6])], [side([100, 6], [200, 6])], [side([150, 6], [300, 6])]];
    numberSides(b, routes, [0, 0]);
    for (const [s] of b) expect(range(s)[1] - range(s)[0], JSON.stringify(s)).toBeGreaterThanOrEqual(2 * (Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]) / 10 - 1));
  });
  it('gives nothing to a side on no street', () => {
    const open: OutlineSide = { from: [0, 0], to: [10, 0], facing: 'open' };
    numberSides([[open]], routes, [0, 0]);
    expect(open).toEqual({ from: [0, 0], to: [10, 0], facing: 'open' });
  });
});
