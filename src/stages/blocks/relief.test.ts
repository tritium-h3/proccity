import { describe, expect, it } from 'vitest';
import type { GroundSurface } from '../../doc/types.js';
import { rect } from '../../grammar/polygon.js';
import { heightOn, reliefOf } from './relief.js';

/** Level to x = 100, then rising 1 in 10. */
const ground = (up = 0): GroundSurface => ({
  points: [[0, 0, up], [100, 0, up], [100, 100, up], [0, 100, up], [300, 0, up + 20], [300, 100, up + 20]],
  triangles: [[0, 1, 2], [0, 2, 3], [1, 4, 5], [1, 5, 2]],
});

describe('reliefOf', () => {
  it('is how the ground lies, from the block’s own lowest point', () => {
    const at = heightOn(reliefOf(rect(200, 20, 240, 60), ground()));
    expect(at(200, 40)).toBeCloseTo(0, 2);
    expect(at(240, 40)).toBeCloseTo(4, 2);
  });
  it('is the same wherever the whole region is raised to', () => {
    expect(reliefOf(rect(200, 20, 240, 60), ground(6))).toEqual(reliefOf(rect(200, 20, 240, 60), ground()));
  });
  it('is nothing on level ground, even right beside a slope', () => {
    expect(reliefOf(rect(20, 20, 100, 80), ground())).toBeUndefined();
    expect(heightOn(undefined)(50, 50)).toBe(0);
  });
  it('takes the nearest corner’s height just off its triangles', () => {
    expect(heightOn(reliefOf(rect(200, 0, 300, 100), ground()))(300.5, 0)).toBeCloseTo(10, 2);
  });
});
