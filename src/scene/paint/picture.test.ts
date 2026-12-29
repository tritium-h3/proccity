import { describe, expect, it } from 'vitest';
import type { MultiPolygon } from '../../doc/types.js';
import { rasterise } from '../rasterise.js';
import { pack, PolyIndex, type Painted, type Rgba } from './index.js';
import { Picture, type Keyed } from './picture.js';
import { putTiles, tilesUnder } from './tiles.js';

const sq = (x: number, z: number, s: number): MultiPolygon => [[[[x, z], [x + s, z], [x + s, z + s], [x, z + s]]]];
const paint = (x: number, s: number, c: number, pass = 0): Painted => ({ footprint: sq(x, x, s), rgba: [c, 255 - c, c, 255] as Rgba, pass });
const frame = { minX: 0, minZ: 0, size: 256, px: 256 };
const first = (): Keyed => new Map([['a', [paint(0, 100, 10)]], ['b', [paint(50, 100, 20)]], ['c', [paint(20, 60, 30, 1)]], ['d', [paint(200, 20, 40)]]]);
const edit = (): Keyed => new Map([['a', [paint(0, 100, 10)]], ['b', [paint(40, 90, 21)]], ['d', []], ['e', [paint(10, 100, 50)]]]);

describe('a picture that was changed', () => {
  it('is the one that would be made afresh, whatever overlaps, and tells only what differs', () => {
    const p = new Picture(first()), { gone, made } = p.change(edit()), fresh = new Picture(new Map([...new Map([...first(), ...edit()])].filter(([, items]) => items.length)));
    expect(p.list).toEqual(fresh.list);
    expect(gone.map(x => x.rgba[0]).sort()).toEqual([20, 40]);
    expect(made.map(x => x.rgba[0]).sort()).toEqual([21, 50]);
    expect(p.change(edit())).toEqual({ gone: [], made: [] });
  });
  it('is painted so, by the squares it touches', () => {
    const p = new Picture(first()), was = p.list, index = new PolyIndex(pack(was)), picture = rasterise(was, 0, 0, 256, 256), { gone, made } = p.change(edit());
    index.change(Uint32Array.from(gone, g => was.indexOf(g)), pack(made));
    const tiles = Uint32Array.from(tilesUnder([...gone, ...made], frame));
    expect(tiles.length).toBeLessThan(16);
    putTiles(picture, tiles, index.tiles(tiles, frame), 256);
    expect(picture).toEqual(rasterise(p.list, 0, 0, 256, 256));
    expect(index.paint(0, 0, 256, 256)).toEqual(picture);
  });
});
