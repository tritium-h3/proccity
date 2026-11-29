import { describe, expect, it } from 'vitest';
import { addressOn, stitch, type RouteGeom } from './addresses.js';

// A street along x from 0 to 1000 m, cross streets at 200 and 450; the city centre west of it.
const town: RouteGeom = { id: 'r', points: [[0, 0], [1000, 0]], crossings: [200, 450], rural: false };
const origin: [number, number] = [-500, 0];

describe('addressOn', () => {
  it('counts up away from the centre', () => {
    expect(addressOn(town, [50, 10], origin)).toBeLessThan(addressOn(town, [150, 10], origin));
    // From the other end, the numbers still rise away from the centre.
    const flipped = { ...town, points: [[1000, 0], [0, 0]] as [number, number][], crossings: [550, 800] };
    expect(addressOn(flipped, [50, 10], origin)).toBeLessThan(addressOn(flipped, [150, 10], origin));
    expect(addressOn(flipped, [50, 10], origin)).toBe(addressOn(town, [50, 10], origin));
  });
  it('puts odd numbers on one side and even on the other', () => {
    const a = addressOn(town, [80, 10], origin), b = addressOn(town, [80, -10], origin);
    expect(a % 2).not.toBe(b % 2);
    expect(addressOn(town, [300, 10], origin) % 2).toBe(a % 2);
  });
  it('starts a new hundred at each cross street in town', () => {
    expect(addressOn(town, [100, 10], origin)).toBeLessThan(100);
    const n = addressOn(town, [210, 10], origin);
    expect(n).toBeGreaterThanOrEqual(100);
    expect(n).toBeLessThan(200);
    expect(Math.floor(addressOn(town, [600, 10], origin) / 100)).toBe(2);
  });
  it('numbers by distance in the countryside', () => {
    const rural = { ...town, rural: true };
    const n = addressOn(rural, [800, 10], origin);
    expect(Math.abs(n - 160)).toBeLessThanOrEqual(1);
  });
  it('never gives zero', () => {
    expect(addressOn(town, [0, 10], origin)).toBeGreaterThan(0);
    expect(addressOn({ ...town, rural: true }, [0, -10], origin)).toBeGreaterThan(0);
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
