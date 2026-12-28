import { describe, expect, it } from 'vitest';
import type { Point2 } from '../../doc/types.js';
import { dashes } from './paint.js';

const length = (l: Point2[]) => l.slice(1).reduce((t, p, i) => t + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0);

describe('dashed lines', () => {
  it('run 3 m on, 9 m off, round bends too', () => {
    const d = dashes([[0, 0], [25, 0], [25, 35]]);
    expect(d.map(length).map(x => Math.round(x * 1e6) / 1e6)).toEqual([3, 3, 3, 3, 3]);
    expect(d[1][0]).toEqual([12, 0]);
    expect(d[2]).toEqual([[24, 0], [25, 0], [25, 2]]);
  });
});
