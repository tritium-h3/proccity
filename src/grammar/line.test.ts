import { describe, expect, it } from 'vitest';
import type { Point2 } from '../doc/types.js';
import { footOn, lengthOf, pointAt, shareAlong, slice, toOutline, toSegment } from './line.js';
import { rect } from './polygon.js';

const L: Point2[] = [[0, 0], [10, 0], [10, 20]];

describe('lines', () => {
  it('measures along a line, and stays on it past its ends', () => {
    expect(lengthOf(L)).toBe(30);
    expect(pointAt(L, 15)).toEqual([10, 5]);
    expect(pointAt(L, -5)).toEqual([0, 0]);
    expect(pointAt(L, 99)).toEqual([10, 20]);
  });
  it('reaches exactly the end of a line at its length', () => {
    for (let k = 1; k < 200; k++) {
      const line: Point2[] = [[k / 7, 1 / 3], [k / 3, k / 11], [k * 1.1, k / 13]];
      expect(pointAt(line, lengthOf(line))).toEqual(line[2]);
    }
  });
  it('takes a stretch, with the corners inside it', () => {
    expect(slice(L, 5, 15)).toEqual([[5, 0], [10, 0], [10, 5]]);
    expect(slice(L, 0, 10)).toEqual([[0, 0], [10, 0]]);
  });
  it('finds the nearest point: how far off, how far along, and on which side', () => {
    expect(footOn(L, [4, 3])).toEqual({ d: 3, t: 4, on: [4, 0], dir: [1, 0], side: 1 });
    expect(footOn(L, [13, 8])).toEqual({ d: 3, t: 18, on: [10, 8], dir: [0, 1], side: -1 });
    expect(footOn(L, [4, 0])).toMatchObject({ d: 0, side: 0 });
  });
  it('takes a segment of no length', () => {
    expect(shareAlong([3, 4], [0, 0], [0, 0])).toBe(0);
    expect(toSegment([3, 4], [0, 0], [0, 0])).toBe(5);
  });
  it('measures to an outline from inside and out', () => {
    expect(toOutline(rect(0, 0, 10, 10), [5, 2])).toBe(2);
    expect(toOutline(rect(0, 0, 10, 10), [13, 14])).toBe(5);
  });
});
