import { describe, expect, it } from 'vitest';
import { clampAbove, rayGround, zoomToward } from './maths.js';

const flat = () => 10;

describe('rayGround', () => {
  it('finds where a ray meets the ground', () => {
    const s = Math.SQRT1_2;
    const hit = rayGround([0, 100, 0], [s, -s, 0], flat, 10000)!;
    expect(hit[0]).toBeCloseTo(90, 0);
    expect(hit[1]).toBeCloseTo(10, 0);
    expect(hit[2]).toBeCloseTo(0, 5);
  });
  it('follows a hill', () => {
    const hill = (x: number) => (x > 50 ? 60 : 0);
    const hit = rayGround([0, 100, 0], [Math.SQRT1_2, -Math.SQRT1_2, 0], hill, 10000)!;
    expect(hit[0]).toBeGreaterThan(49);
    expect(hit[0]).toBeLessThan(51);
  });
  it('misses when looking up', () => {
    expect(rayGround([0, 100, 0], [0, 1, 0], flat, 10000)).toBeNull();
  });
});

describe('zoomToward', () => {
  it('moves a share of the distance to the point', () => {
    const p = zoomToward([0, 100, 0], [0, 0, 0], 0.15, 2);
    expect(p[1]).toBeCloseTo(85);
  });
  it('reaches the minimum distance without stalling, never closer', () => {
    let p: [number, number, number] = [0, 1000, 0];
    for (let i = 0; i < 200; i++) p = zoomToward(p, [0, 0, 0], 0.15, 2);
    expect(p[1]).toBeCloseTo(2);
  });
  it('backs away with a negative factor', () => {
    expect(zoomToward([0, 100, 0], [0, 0, 0], -0.15, 2)[1]).toBeCloseTo(115);
  });
});

describe('clampAbove', () => {
  it('lifts a camera below the clearance to exactly it', () => {
    expect(clampAbove([3, 5, 4], flat, 2)).toEqual([3, 12, 4]);
    expect(clampAbove([3, 50, 4], flat, 2)).toEqual([3, 50, 4]);
  });
});
