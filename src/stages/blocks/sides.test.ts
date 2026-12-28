import { describe, expect, it } from 'vitest';
import { rect } from '../../grammar/polygon.js';
import { RoadIndex } from './roads.js';
import { sideAt, sidesOf } from './sides.js';

const roads = new RoadIndex();
roads.add({ points: [[-50, -6], [60, -6]], category: 'L', half: 6, id: 'l' });
roads.add({ points: [[60, -9], [150, -9]], category: 'C', half: 9, id: 'c' });
const sides = sidesOf(rect(0, 0, 100, 50), roads, r => (r.id === 'c' ? 70 : 12));

describe('a block’s sides', () => {
  it('goes all the way round, with a side for each road an edge runs along', () => {
    // (a road reaches a meter or so round a corner, onto land that's open)
    const long = sides.filter(s => Math.hypot(s.to[0] - s.from[0], s.to[1] - s.from[1]) > 3);
    expect(long.map(s => [s.facing, s.road, s.rank])).toEqual([['L', 'l', 1], ['C', 'c', 2], ['open', undefined, undefined], ['open', undefined, undefined], ['open', undefined, undefined]]);
    sides.forEach((s, i) => expect(s.to).toEqual(sides[(i + 1) % sides.length].from));
    expect(sides[0].to[0]).toBeGreaterThan(55);
    expect(sides[0].to[0]).toBeLessThan(65);
  });
  it('finds what a point of the outline faces, and nothing on a cut across the block', () => {
    const on = sideAt(sides);
    expect(on([20, 0])?.road).toBe('l');
    expect(on([90, 0.01])?.road).toBe('c');
    expect(on([100, 25])?.facing).toBe('open');
    expect(on([50, 25])).toBeNull();
  });
});
