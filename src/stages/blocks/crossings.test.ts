// Where streets may carry on across the road between two sub-districts.
import { describe, expect, it } from 'vitest';
import type { Point2 } from '../../doc/types.js';
import { rect } from '../../grammar/polygon.js';
import { placeCrossings, type Side } from './crossings.js';

const side = (id: string, z: number, more: Partial<Side> = {}): Side => ({ id, fp: rect(0, z, 1000, 400), depth: 100, length: 250, collectors: 600, axis: 0, ...more });
const road = (category: 'A' | 'C') => ({ points: [[0, 0], [1000, 0]] as Point2[], half: 9, category });

describe('crossings', () => {
  it('are offered to both sides, facing each other on one heading', () => {
    const out = placeCrossings([road('C')], [side('a', 9), side('b', -409, { axis: 0.3 })]), [a, b] = [out.get('a')!, out.get('b')!];
    expect(a.length).toBe(9);
    expect(b.length).toBe(a.length);
    a.forEach((o, i) => {
      expect(o.p).toEqual(b[i].across);
      expect(o.across).toEqual(b[i].p);
      expect(o.heading[0]).toBeCloseTo(-b[i].heading[0]);
      expect(o.heading[1]).toBeCloseTo(-b[i].heading[1]);
      expect(o.heading[1]).toBeGreaterThan(0.95); // into its own side
    });
  });
  it('are as far apart as the sparser side’s blocks are deep, some of them major', () => {
    const o = placeCrossings([road('C')], [side('a', 9), side('b', -409, { depth: 200, length: 400 })]).get('a')!;
    expect(o.map(x => Math.round(x.p[0] / 10) * 10)).toEqual([200, 400, 600, 800].map(x => expect.closeTo(x, -1.5)));
    expect(o.filter(x => x.major).length).toBe(2);
  });
  it('are for collectors only, and fewer, over an arterial', () => {
    const o = placeCrossings([road('A')], [side('a', 9), side('b', -409)]).get('a')!;
    expect(o.length).toBe(2);
    expect(o.every(x => x.category === 'C')).toBe(true);
  });
  it('are only between two sub-districts', () => {
    expect(placeCrossings([road('C')], [side('a', 9)]).size).toBe(0);
  });
});
