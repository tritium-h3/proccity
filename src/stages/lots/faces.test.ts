import { describe, expect, it } from 'vitest';
import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { rect } from '../../grammar/polygon.js';
import { RoadIndex, type RoadLine } from '../blocks/roads.js';
import { sideAt, sidesOf } from '../blocks/sides.js';
import { edgesOf, frontOf } from './faces.js';

/** A block's sides, by what its roads are, as its lots find them. */
const CATEGORY = { A: 3, C: 2, L: 1 };
const on = (block: MultiPolygon, roads: RoadLine[], rank = (r: RoadLine) => CATEGORY[r.category]) => {
  const index = new RoadIndex();
  for (const r of roads) index.add(r);
  return sideAt(sidesOf(block, index, rank));
};

// A block [0,100] × [0,50] with an arterial (25 m) to the south and a local road (12 m) to the east;
// the lot is its eastern half; the western half is another lot; north of the block is open land.
const at = on(rect(0, 0, 100, 50), [
  { points: [[-50, -12.5], [150, -12.5]], category: 'A', half: 12.5, id: 'a' },
  { points: [[106, -50], [106, 100]], category: 'L', half: 6, id: 'l' },
]);
const lot = rect(50, 0, 100, 50);
const inBlock = (p: Point2) => (p[0] >= 0 && p[0] < 50 && p[1] >= 0 && p[1] <= 50 ? 'lot' as const : null);

describe('lot faces', () => {
  it('records each side’s road category, a neighbor lot, or open land, in ring order', () => {
    // rect() runs (50,0) → (100,0) → (100,50) → (50,50): south, east, north, west.
    expect(edgesOf(lot, at, inBlock)).toBe('ALo-');
  });
  it('fronts on an allowed road, whatever else it faces', () => {
    expect(frontOf(lot, at, ['L', 'C'])).toMatchObject({ category: 'L', road: 'l' });
    expect(frontOf(lot, at, ['C', 'A'])?.category).toBe('A');
    expect(frontOf(lot, at, ['C'])).toBeNull();
  });
  it('finds a short allowed stretch on a side that is mostly another road', () => {
    // One edge, mostly along the arterial, ends with 10 m along a collector: two sides.
    const block = rect(0, 0, 90, 40), roads: RoadLine[] = [
      { points: [[-50, -12.5], [80, -12.5]], category: 'A', half: 12.5 }, { points: [[80, -9], [150, -9]], category: 'C', half: 9 },
    ];
    expect(frontOf(block, on(block, roads), ['C', 'L'])?.category).toBe('C');
  });
  it('fronts on the highest-order road it runs along far enough, not the longest', () => {
    // A corner lot [0,20] × [0,30]: a local road along its 30 m west side, a collector along its 20 m
    // south side. Ranked by category, the collector wins.
    const local: RoadLine = { points: [[-6, -50], [-6, 100]], category: 'L', half: 6, id: 'l' }, collector: RoadLine = { points: [[-50, -9], [100, -9]], category: 'C', half: 9, id: 'c' };
    const corner = rect(0, 0, 20, 30), narrow = rect(0, 0, 4, 30);
    expect(frontOf(corner, on(corner, [local, collector]), ['C', 'L'], 6)).toMatchObject({ category: 'C', road: 'c' });
    // Touching the collector for only 4 m, under the least run, it fronts the local road.
    expect(frontOf(narrow, on(narrow, [local, collector]), ['C', 'L'], 10)?.road).toBe('l');
    // Two collectors: the higher-ranked one, though it runs shorter.
    const long: RoadLine = { points: [[-9, -50], [-9, 100]], category: 'C', half: 9, id: 'long' }, big = { ...collector, id: 'big' };
    expect(frontOf(corner, on(corner, [long, big], r => (r.id === 'big' ? 2 : 1)), ['C'], 6)?.road).toBe('big');
  });
});
