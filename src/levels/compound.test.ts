import { describe, expect, it } from 'vitest';
import { convex, group, openSpans } from './compound.js';
import { lotFromCity } from './fromCity.js';
import { checkConvexFootprint } from './footprint.js';
import { volume } from './shape.js';
import type { P2, Shape } from './types.js';

/** A box from x0..x1, z0..z1, in footprint order (side 0 at +z, running towards +x). */
const box = (x0: number, x1: number, z0: number, z1: number): Shape => ({
  poly: [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], low: 0, high: 3,
  sides: [0, 1, 2, 3].map(() => ({ facing: 'open' as const, distance: 0, entrances: [] })),
});

describe('group', () => {
  it('makes a T of a bar and a stem, with the stem met along its whole back and the bar along part of its front', () => {
    const bar = box(0, 12, 0, 8), stem = box(4, 8, 8, 13), t = group([bar, stem]);
    expect(t.parts).toHaveLength(2);
    const [b, s] = t.parts!;
    // the bar's front (side 0, +z, from x 0 to 12) is met from 4 to 8
    expect(b.sides[0].joins).toEqual([{ left: 4, right: 8 }]);
    expect(b.sides[0].facing).toBe('open');
    expect(openSpans(b, 0)).toEqual([{ left: 0, right: 4 }, { left: 8, right: 12 }]);
    // the stem's back (side 2, -z) is wholly against the bar
    expect(s.sides[2].facing).toBe('inside');
    expect(volume(t)).toBeCloseTo(volume(bar) + volume(stem));
  });

  it('merges pieces end to end in a line into one part, its sides carried on', () => {
    const a = box(0, 5, 0, 8), b = box(5, 12, 0, 8);
    b.sides[0] = { facing: 'open', distance: 0, entrances: [{ left: 1, right: 2, low: 0, high: 2, kind: 'pedestrian', main: true }] };
    const one = group([a, b]);
    expect(one.parts).toBeUndefined();
    expect(one.poly).toHaveLength(4);
    expect(convex(one.poly)).toBe(true);
    // b's door, now on the merged front, 5 m further along
    const front = one.sides.find(s => s.entrances.length)!;
    expect(front.entrances[0].left).toBeCloseTo(6);
  });

  it('merges a bar split by a drive band and keeps a stem on it (an L with its garage in the bar)', () => {
    const l = group([box(0, 8, 0, 8), box(4, 8, 8, 12), box(8, 11.6, 0, 8)]);
    expect(l.parts).toHaveLength(2);
    expect(l.parts![0].poly).toHaveLength(4);
  });

  it('refuses pieces that don\'t meet', () => {
    expect(() => group([box(0, 4, 0, 4), box(5, 9, 0, 4)])).toThrow(/don't all meet/);
  });
});

describe('a city lot as a lot', () => {
  // City rings keep their interior on the left (counterclockwise in x, z); edges run in ring order.
  const ccw: P2[] = [[0, 0], [20, 0], [20, 30], [0, 30]];

  it('reverses the ring and carries each edge\'s facing to its side', () => {
    // edges: 0→1 a local road, then lots
    const lot = lotFromCity(ccw, 'L---', 'L')!;
    expect(checkConvexFootprint(lot.footprint)).toBeNull();
    const front = lot.context.sides.findIndex(s => s.facing === 'street-L');
    expect(lot.front).toBe(front);
    // the street side runs along z = 0 in the city
    const a = lot.footprint[front], b = lot.footprint[(front + 1) % 4];
    expect(a[1] + lot.origin[1]).toBeCloseTo(0);
    expect(b[1] + lot.origin[1]).toBeCloseTo(0);
  });

  it('straightens corners that barely turn', () => {
    const lot = lotFromCity([[0, 0], [10, 0.05], [20, 0], [20, 30], [0, 30]], 'LL---', 'L')!;
    expect(lot.footprint).toHaveLength(4);
  });

  it('lays a concave lot out on its largest convex part', () => {
    // an L-shaped lot
    const lot = lotFromCity([[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]], 'L-----', 'L')!;
    expect(checkConvexFootprint(lot.footprint)).toBeNull();
    expect(lot.context.sides.some(s => s.facing === 'street-L')).toBe(true);
  });
});
