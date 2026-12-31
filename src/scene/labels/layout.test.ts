import { describe, expect, it } from 'vitest';
import type { Point2 } from '../../doc/types.js';
import { layoutLabels, overlaps, type MapView, type Measure } from './layout.js';
import { piece, type LabelSources, type RoadClass } from './sources.js';

const measure: Measure = (text, style) => ({ w: text.length * (style === 'district' ? 8 : 6.5), h: 14 });
const line = (text: string, cls: RoadClass, points: Point2[]) => {
  const p = piece(points);
  return { text, cls, route: text, pieces: [p], length: p.along[p.along.length - 1] };
};
const grid = (): LabelSources => ({
  areas: [{ text: 'Riverside', at: [0, 0], span: 3000 }], places: [],
  lines: [
    line('Main Avenue', 'A', [[-5000, 0], [5000, 0]]),
    line('Oak Street', 'C', [[0, -5000], [0, 5000]]),
    ...Array.from({ length: 40 }, (_, i) => line(`Lane ${i}`, 'L', [[-2000, -1000 + i * 50], [2000, -1000 + i * 50]])),
  ],
});
const view = (gpp: number, cx = 0, cz = 0): MapView => ({ cx, cz, gpp, w: 1000, h: 700 });

describe('overlaps', () => {
  it('tests rotated rectangles', () => {
    const a = { x: 0, y: 0, angle: 0, hx: 10, hy: 2 };
    expect(overlaps(a, { x: 15, y: 0, angle: 0, hx: 10, hy: 2 })).toBe(true);
    expect(overlaps(a, { x: 25, y: 0, angle: 0, hx: 4, hy: 2 })).toBe(false);
    // A thin bar rotated 45° beside the end: its bounding box overlaps, the bar doesn't.
    expect(overlaps(a, { x: 14, y: 6, angle: -Math.PI / 4, hx: 3, hy: 0.5 })).toBe(false);
  });
});

describe('layoutLabels', () => {
  it('shows road classes as the map zooms in', () => {
    const classes = (gpp: number) => new Set(layoutLabels(grid(), view(gpp), measure).map(p => p.style));
    expect(classes(10)).toEqual(new Set(['district']));
    expect(classes(5)).toEqual(new Set(['district', 'A']));
    expect(classes(1.8)).toEqual(new Set(['district', 'A', 'C']));
    expect(classes(0.5).has('L')).toBe(true);
  });
  it('never overlaps labels, keeps them on screen and upright', () => {
    for (const gpp of [0.3, 0.6, 1.2, 3]) {
      const placed = layoutLabels(grid(), view(gpp), measure);
      const boxes = placed.map(p => ({ x: p.x, y: p.y, angle: p.angle, ...(({ w, h }) => ({ hx: w / 2, hy: h / 2 }))(measure(p.text, p.style)) }));
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j])).toBe(false);
      for (const p of placed) {
        expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(1000);
        expect(Math.abs(p.angle)).toBeLessThanOrEqual(Math.PI / 2);
      }
    }
  });
  it('reads a road running right to left, or upwards, the right way up', () => {
    const src: LabelSources = { areas: [], places: [], lines: [line('Back Street', 'A', [[500, 30], [-500, 30]]), line('Up Street', 'A', [[200, 300], [200, -300]])] };
    const placed = layoutLabels(src, view(1), measure);
    expect(placed.find(p => p.text === 'Back Street')!.angle).toBeCloseTo(0);
    expect(Math.abs(placed.find(p => p.text === 'Up Street')!.angle)).toBeCloseTo(Math.PI / 2);
  });
  it('keeps labels on the same ground point while the map pans', () => {
    const world = (gpp: number, cx: number) => layoutLabels(grid(), view(gpp, cx), measure)
      .filter(p => p.style === 'A').map(p => Math.round((p.x - 500) * gpp + cx));
    const a = world(2, 0), b = world(2, 300);
    expect(a.filter(x => b.includes(x)).length).toBeGreaterThan(0);
  });
  it('skips a road where it bends too sharply for its name', () => {
    const src: LabelSources = { areas: [], places: [], lines: [line('Zigzag Road', 'A', [[0, 0], [40, 40], [80, 0], [120, 40], [160, 0]])] };
    expect(layoutLabels(src, view(1, 80, 20), measure)).toEqual([]);
  });
  it('names a place once there’s room on its land, once however many lots it’s in', () => {
    const src: LabelSources = { areas: [], lines: [], places: [{ text: 'Union Woods', at: [-200, 0], span: 200, green: true }, { text: 'Union Woods', at: [200, 0], span: 180, green: true }, { text: 'Fire Station 12', at: [0, 100], span: 50, green: false }] };
    expect(layoutLabels(src, view(1), measure).map(p => [p.text, p.style, p.x])).toEqual([['Union Woods', 'green', 300]]);
    expect(layoutLabels(src, view(0.5), measure).map(p => p.text).sort()).toEqual(['Fire Station 12', 'Union Woods']);
    expect(layoutLabels(src, view(6), measure)).toEqual([]);
  });
});
