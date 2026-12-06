import { describe, expect, it } from 'vitest';
import { sampleFootprint } from './footprint.js';
import { area, inset, overlap, setback, shell, splitAlong, splitHeight, startShape, volume } from './shape.js';
import type { Context, Opening, Shape } from './types.js';

const door = (left: number, right: number, low = 0): Opening & { side: number } => ({ side: 0, left, right, low, high: low + 2.1, kind: 'pedestrian', main: true });
const ctx: Context = {
  sides: [{ facing: 'street-L', distance: 6 }, { facing: 'neighbor', distance: 2 }, { facing: 'neighbor', distance: 12 }, { facing: 'open', distance: 0 }],
  entrances: [door(5.5, 6.5), door(9, 10, 3)],
};
// 12 wide along side 0 (at +z), 9 deep, 6 high
const house = (skew = 0): Shape => startShape(sampleFootprint(12, 9, skew), ctx, 0, 6);

/** Pieces tile the parent: each within it, none overlapping another, volumes adding up. */
function tiles(parent: Shape, pieces: Shape[]) {
  const live = pieces.filter(p => p.poly.length);
  for (const p of live) {
    expect(overlap(p.poly, parent.poly)).toBeCloseTo(area(p.poly), 6);
    expect(p.low).toBeGreaterThanOrEqual(parent.low - 1e-9);
    expect(p.high).toBeLessThanOrEqual(parent.high + 1e-9);
  }
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const h = Math.min(live[i].high, live[j].high) - Math.max(live[i].low, live[j].low);
    if (h > 1e-9) expect(overlap(live[i].poly, live[j].poly) * h).toBeCloseTo(0, 6);
  }
  expect(live.reduce((t, p) => t + volume(p), 0)).toBeCloseTo(volume(parent), 6);
}

describe('splitHeight', () => {
  it('tiles, and hands each story the entrances that start on it, or at its top', () => {
    const s = house(), [ground, upper] = splitHeight(s, [3, '1r']);
    tiles(s, [ground, upper]);
    expect(ground.sides[0].entrances.map(e => e.left)).toEqual([5.5, 9]); // its own, and one reached across it
    expect(upper.sides[0].entrances.map(e => e.left)).toEqual([9]);
    const [base] = splitHeight(startShape(sampleFootprint(12, 9), ctx, -0.6, 6), [0.6, '1r']);
    expect(base.sides[0].entrances.map(e => e.left)).toEqual([5.5]); // steps up to the door
  });
});

describe('splitAlong', () => {
  it('tiles, shifts entrances into each piece, and faces inside at the cuts', () => {
    const s = house(), pieces = splitAlong(s, 0, [4, 4, '1r']);
    tiles(s, pieces);
    const mid = pieces[1], front = mid.sides.findIndex(x => x.facing === 'street-L');
    expect(mid.sides[front].entrances.map(e => [e.left, e.right])).toEqual([[1.5, 2.5]]);
    expect(mid.sides.filter(x => x.facing === 'inside')).toHaveLength(2);
    expect(pieces[2].sides.find(x => x.facing === 'street-L')!.entrances.map(e => e.left)).toEqual([1]);
  });

  it('never cuts an entrance', () => {
    const s = house(), pieces = splitAlong(s, 0, [6, '1r']); // 6 falls inside the door at 5.5–6.5
    tiles(s, pieces);
    const all = pieces.flatMap(p => p.sides.filter(x => x.facing === 'street-L').flatMap(x => x.entrances));
    expect(all).toHaveLength(2);
  });

  it('tiles a skewed shape', () => {
    const s = house(5);
    tiles(s, splitAlong(s, 1, ['1r', '2r', '1r']));
  });
});

describe('shell, setback and inset', () => {
  it('shell: mitered walls and an inner volume tile the shape; walls keep their side', () => {
    for (const skew of [-5, 0, 5]) {
      const s = house(skew), { walls, inner } = shell(s, 0.3);
      tiles(s, [...walls, inner]);
      expect(walls.map(w => w.sides[0].facing)).toEqual(['street-L', 'neighbor', 'neighbor', 'open']);
      expect(walls.every(w => w.sides.slice(1).every(x => x.facing === 'inside'))).toBe(true);
      expect(inner.sides.every(x => x.facing === 'inside')).toBe(true);
      expect(walls[0].sides[0].entrances).toHaveLength(2);
    }
  });

  it('setback: the core faces what the shape faced, farther, with its entrances carried across', () => {
    const s = house(), { ring, core } = setback(s, [1, 0.5, 0.5, 0.5]);
    tiles(s, [...ring, core]);
    expect(core.sides.map(x => [x.facing, x.distance])).toEqual([['street-L', 7], ['neighbor', 2.5], ['neighbor', 12.5], ['open', 0.5]]);
    // the core's side 0 starts 0.5 m in from the footprint's corner
    expect(core.sides[0].entrances.map(e => e.left)).toEqual([5, 8.5]);
  });

  it('inset: a front layer and the rest', () => {
    const s = house(3), { front, back } = inset(s, 0, 0.4);
    tiles(s, [front, back]);
    expect(area(front.poly)).toBeCloseTo(12 * 0.4, 1);
    expect(front.sides.find(x => x.facing === 'street-L')!.entrances).toHaveLength(2);
  });
});
