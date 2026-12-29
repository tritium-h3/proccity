import { describe, expect, it } from 'vitest';
import { counting, numbersIn, stitch, type RouteGeom } from './addresses.js';

// A street along x from 0 to 1000 m, cross streets at 200 and 450; the city centre west of it.
const town: RouteGeom = { id: 'r', points: [[0, 0], [1000, 0]], crossings: [200, 450], rural: false };
const origin: [number, number] = [-500, 0];

describe('counting', () => {
  it('counts up away from the center, whichever way the line runs', () => {
    const a = counting(town, origin), b = counting({ ...town, points: [[1000, 0], [0, 0]], crossings: [550, 800] }, origin);
    expect([a.flip, b.flip]).toEqual([false, true]);
    for (const d of [0, 50, 210, 700, 1000]) expect(b.at(d)).toBe(a.at(d));
    for (let d = 10; d <= 1000; d += 10) expect(a.at(d)).toBeGreaterThanOrEqual(a.at(d - 10));
    expect(a.at(0)).toBeGreaterThan(0);
  });
  it('starts a new hundred at each cross street in town, and another where none crosses for long', () => {
    const { at } = counting(town, origin);
    expect([100, 210, 440, 455].map(d => Math.floor(at(d) / 100))).toEqual([0, 1, 1, 2]);
    expect(Math.floor(at(990) / 100)).toBe(3); // (550 m)
  });
  it('takes the ends on both sides of a street crossed for one crossing', () => {
    expect(counting({ ...town, crossings: [194, 206, 450] }, origin).at(300)).toBeLessThan(200);
  });
  it('counts by distance in the countryside', () => {
    expect(counting({ ...town, rural: true }, origin).at(800)).toBe(160);
  });
});

describe('numbersIn', () => {
  it('gives each lot its own number, in order and in the range', () => {
    expect(numbersIn(101, 121, [103, 110, 118.6])).toEqual([103, 111, 119]);
    expect(numbersIn(100, 120, [119, 118, 120])).toEqual([118, 116, 120]);
    expect(numbersIn(100, 104, [104, 104, 104])).toEqual([100, 102, 104]);
  });
  it('leaves out what there’s no room for', () => {
    expect(numbersIn(1, 3, [1, 2, 3])).toEqual([1, 3, null]);
  });
});

describe('stitch', () => {
  it('orders a route\'s segments end to end, flipping as needed, across gaps', () => {
    const raw = stitch([[[300, 0], [500, 0]], [[0, 0], [100, 0]], [[280, 0], [120, 0]]]);
    // Either direction is a route; addressOn orients it by the centre.
    const line = raw[0][0] > raw[raw.length - 1][0] ? [...raw].reverse() : raw;
    expect(line[0]).toEqual([0, 0]);
    expect(line.at(-1)).toEqual([500, 0]);
    for (let i = 1; i < line.length; i++) expect(line[i][0]).toBeGreaterThan(line[i - 1][0]);
  });
});
