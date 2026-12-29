import { describe, expect, it } from 'vitest';
import type { MultiPolygon } from '../../doc/types.js';
import { rasterise } from '../rasterise.js';
import { pack, PolyIndex, type Rgba } from './index.js';

const sq = (x: number, z: number, s: number): MultiPolygon => [[[[x, z], [x + s, z], [x + s, z + s], [x, z + s]]]];

describe('painting over', () => {
  it('is as if the later footprints had been there from the start, also far from the first ones', () => {
    const first: { footprint: MultiPolygon; rgba: Rgba }[] = [{ footprint: sq(0, 0, 10), rgba: [255, 0, 0, 255] }, { footprint: sq(10, 0, 10), rgba: [0, 255, 0, 255] }];
    const more: typeof first = [{ footprint: sq(0, 0, 5), rgba: [0, 0, 255, 255] }, { footprint: sq(600, 600, 10), rgba: [9, 9, 9, 255] }];
    const idx = new PolyIndex(pack(first));
    idx.change(new Uint32Array(), pack(more));
    expect(idx.paint(0, 0, 20, 20)).toEqual(rasterise([...first, ...more], 0, 0, 20, 20));
    expect(idx.paint(595, 595, 20, 20)).toEqual(rasterise(more, 595, 595, 20, 20));
  });
});
