import { describe, expect, it } from 'vitest';
import type { MultiPolygon } from '../../doc/types.js';
import { rasterise } from '../rasterise.js';
import { pack, PolyIndex } from './index.js';

const sq = (x: number, z: number, s: number): MultiPolygon => [[[[x, z], [x + s, z], [x + s, z + s], [x, z + s]]]];
type P = { footprint: MultiPolygon; rgba: [number, number, number, number] };

const polys: P[] = [];
for (let i = 0; i < 40; i++) {
  const x = ((i * 37) % 23) * 40 - 400, z = ((i * 53) % 19) * 40 - 400;
  polys.push({ footprint: sq(x, z, 30 + (i % 5) * 20), rgba: [i * 5, 255 - i * 5, i, 255] });
}
// One with a hole.
polys.push({ footprint: [[[[-100, -100], [100, -100], [100, 100], [-100, 100]], [[-50, -50], [-50, 50], [50, 50], [50, -50]]]], rgba: [1, 2, 3, 200] });

describe('PolyIndex', () => {
  const idx = new PolyIndex(pack(polys));
  it('paints a window exactly as rasterising everything', () => {
    for (const [x, z, s] of [[-80, -80, 160], [-450, -450, 300], [300, -100, 400], [-1000, -1000, 4000]]) {
      expect(idx.paint(x, z, s, 64)).toEqual(rasterise(polys, x, z, s, 64));
    }
  });
  it('is empty wholly outside', () => {
    expect(idx.paint(5000, 5000, 100, 32).every(b => b === 0)).toBe(true);
  });
  it('keeps the original order where footprints overlap', () => {
    const two: P[] = [{ footprint: sq(0, 0, 10), rgba: [9, 9, 9, 255] }, { footprint: sq(5, 5, 10), rgba: [7, 7, 7, 255] }];
    expect(new PolyIndex(pack(two)).paint(0, 0, 20, 20)).toEqual(rasterise(two, 0, 0, 20, 20));
  });
});

describe('supersampled painting', () => {
  const one = (fp: MultiPolygon): P[] => [{ footprint: fp, rgba: [200, 100, 50, 255] }];
  it('is plain painting at 1×', () => {
    expect(new PolyIndex(pack(polys)).paint(-80, -80, 160, 64, 1)).toEqual(rasterise(polys, -80, -80, 160, 64));
  });
  it('leaves pixel-aligned squares unchanged', () => {
    const p = one(sq(2, 2, 4));
    expect(new PolyIndex(pack(p)).paint(0, 0, 8, 8, 3)).toEqual(rasterise(p, 0, 0, 8, 8));
  });
  it('blends a pixel an edge crosses, keeping its colour', () => {
    const px = new PolyIndex(pack(one(sq(2.5, 0, 6)))).paint(0, 0, 8, 8, 4);
    const at = (c: number) => Array.from(px.subarray(c * 4, c * 4 + 4));
    expect(at(1)[3]).toBe(0);
    expect(at(2)[3]).toBeGreaterThan(100);
    expect(at(2)[3]).toBeLessThan(155);
    expect(at(2).slice(0, 3)).toEqual([200, 100, 50]); // colour kept: no dark fringe
    expect(at(3)[3]).toBe(255);
  });
  it('leaves no seam where two footprints share an edge', () => {
    const p: P[] = [{ footprint: sq(0, 0, 4.5), rgba: [10, 10, 10, 255] }, { footprint: [[[[4.5, 0], [8, 0], [8, 4.5], [4.5, 4.5]]]], rgba: [250, 250, 250, 255] }];
    const px = new PolyIndex(pack(p)).paint(0, 0, 8, 8, 4);
    expect(px[(1 * 8 + 4) * 4 + 3]).toBe(255);
  });
});
