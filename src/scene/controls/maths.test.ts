import { describe, expect, it } from 'vitest';
import { rayGround } from './maths.js';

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
