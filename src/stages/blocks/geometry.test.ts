import { describe, expect, it } from 'vitest';
import { area, rect } from '../../grammar/polygon.js';
import { chordThrough, obb, offsetPath, splitBand, splitBy, thickness, walkToRoad } from './geometry.js';

describe('block geometry', () => {
  it('finds the oriented bounding box', () => {
    const b = obb(rect(0, 0, 200, 50));
    expect(b.long).toBeCloseTo(200, 3);
    expect(b.short).toBeCloseTo(50, 3);
    expect(Math.abs(Math.sin(b.axis))).toBeLessThan(1e-6);
    expect(b.centre[0]).toBeCloseTo(100, 3);
    const t = obb([[[[0, 0], [100, 100], [80, 120], [-20, 20]]]]);
    expect(t.long).toBeCloseTo(Math.hypot(100, 100), 3);
    expect(t.short).toBeCloseTo(Math.hypot(20, 20), 3);
  });

  it('measures thickness', () => {
    expect(thickness(rect(0, 0, 100, 100))).toBeCloseTo(50, 6);
  });

  it('finds the chord through a point', () => {
    const c = chordThrough(rect(0, 0, 200, 100), [50, 50], [0, 1])!;
    expect(c.map(p => p[1]).sort((a, b) => a - b)).toEqual([0, 100]);
    expect(chordThrough(rect(0, 0, 200, 100), [500, 50], [0, 1])).toBeNull();
    // A U shape: the chord through one arm stops at the gap.
    const u: [number, number][] = [[0, 0], [300, 0], [300, 100], [200, 100], [200, 50], [100, 50], [100, 100], [0, 100]];
    const cu = chordThrough([[u]], [50, 75], [1, 0])!;
    expect(cu.map(p => p[0]).sort((a, b) => a - b)).toEqual([0, 100]);
  });

  it('splits a piece by a road band', () => {
    const r = splitBy(rect(0, 0, 200, 100), [[100, 0], [100, 100]], 12)!;
    expect(r).not.toBeNull();
    const [strip, a, b] = r;
    expect(area(strip)).toBeCloseTo(1200, 0);
    expect(area(a)).toBeCloseTo(9400, 0);
    expect(area(b)).toBeCloseTo(9400, 0);
  });

  it('refuses a line that does not cross the piece', () => {
    expect(splitBy(rect(0, 0, 200, 100), [[300, 0], [300, 100]], 12)).toBeNull();
    expect(splitBy(rect(0, 0, 200, 100), [[100, 0], [100, 50]], 12)).toBeNull();
  });
});

describe('turning along a roadless edge', () => {
  it('follows the outline the shorter way to a road', () => {
    // Road along the bottom edge (z = 0) only.
    const isRoad = (p: [number, number]) => Math.abs(p[1]) < 0.01;
    const w = walkToRoad(rect(0, 0, 200, 100), [150, 100], isRoad, 1000)!;
    expect(w).not.toBeNull();
    // Shorter: right along the top to (200,100), then down the right side to the bottom.
    expect(w.length).toBeCloseTo(150, -1);
    expect(w.path[1]).toEqual([200, 100]);
    expect(walkToRoad(rect(0, 0, 200, 100), [150, 100], isRoad, 100)).toBeNull();
  });

  it('offsets a path to the left', () => {
    expect(offsetPath([[0, 0], [10, 0], [10, 10]], 1).map(p => p.map(v => Math.round(v * 1000) / 1000))).toEqual([[0, 1], [9, 1], [9, 10]]);
  });

  it('splits by any band, leaving two parts', () => {
    const r = splitBand(rect(0, 0, 200, 100), rect(95, -10, 105, 110))!;
    expect(area(r[1]) + area(r[2])).toBeCloseTo(19000, 0);
    expect(splitBand(rect(0, 0, 200, 100), rect(95, 50, 105, 110))).toBeNull();
  });
});

describe('solid pieces', () => {
  it('passes a plain block and refuses a wedge tail', async () => {
    const { solid } = await import('./divide.js');
    expect(solid(rect(0, 0, 160, 70), 30)).toBe(true);
    // A block with a 300 m tail 10 m wide.
    expect(solid([[[[0, 0], [160, 0], [160, 70], [100, 70], [100, 370], [90, 370], [90, 70], [0, 70]]]], 30)).toBe(false);
  });
});

describe('strip width', () => {
  it('measures a rectangle and a curved strip by their width', async () => {
    const { rectWidth } = await import('./divide.js');
    const { offsetPolyline } = await import('../../grammar/clipper.js');
    expect(rectWidth(rect(0, 0, 160, 70))).toBeCloseTo(70, 6);
    const arc: [number, number][] = Array.from({ length: 50 }, (_, i) => [600 * Math.cos(i / 49), 600 * Math.sin(i / 49)]);
    expect(rectWidth(offsetPolyline(arc, 15))).toBeCloseTo(30, 0);
  });

  it('keeps a shifted path near its own, even where it nearly doubles back', () => {
    const path: [number, number][] = [[0, 0], [250, 50], [0, 50.001 - 0.0005], [10, 60]], out = offsetPath([[0, 0], [250, 0], [0, 0.0005]], 6);
    for (const [i, p] of out.entries()) expect(Math.hypot(p[0] - [0, 250, 0][i], p[1])).toBeLessThan(25);
    for (const [i, p] of offsetPath(path, 6).entries()) expect(Math.hypot(p[0] - path[i][0], p[1] - path[i][1])).toBeLessThan(25);
    expect(offsetPath([[0, 0], [100, 0], [100, 100]], 5)[1]).toEqual([95, 5]);
  });
});
