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
