import { describe, expect, it } from 'vitest';
import type { RegionNode } from '../doc/types.js';
import { makeSlab } from '../grammar/slab.js';
import { addressOf, elsewhere, found, placeIn, type Place } from './place.js';

const box = (x0: number, z0: number, x1: number, z1: number) => makeSlab([[[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]]]);
const node = (id: string, kind: string, at: [number, number, number, number], children: RegionNode[] = []): RegionNode => ({ id, name: id, kind, stage: kind, geometry: box(...at), attrs: {}, children });

describe('the address', () => {
  const full: Place = { city: 'c-1', stage: 4, at: { id: 'site/d:3/b:12', point: [120.5, -40.25] }, camera: { mode: 'fly', at: [1, 2.5, -3, 0.123, -0.6] } };
  it('says where you are, and is read back the same', () => {
    expect(placeIn(addressOf(full))).toEqual(full);
    for (const p of [{ city: 'c', stage: -1 }, { city: 'c', stage: 0, camera: { mode: 'map', at: [0, 0, 500] } }, { city: 'c', stage: 9, camera: { mode: 'walk', at: [1, 2, 3, 0] } }, { city: 'c', stage: 7, at: { id: 'site/b', point: [1, 2], part: 'story:2/wall:front/window-bay:3' } }] as Place[]) expect(placeIn(addressOf(p))).toEqual(p);
  });
  it('stays readable', () => {
    expect(addressOf(full)).toBe('#city=c-1&stage=blocks&piece=site/d:3/b:12@120.5,-40.25&fly=1,2.5,-3,0.123,-0.6');
  });
  it('leaves out what makes no sense, and is no place without a city and a stage', () => {
    expect(placeIn('#city=c&stage=blocks&piece=x&fly=1,2')).toEqual({ city: 'c', stage: 4 });
    expect(placeIn('#city=c&stage=blocks&map=1,,3')).toEqual({ city: 'c', stage: 4 });
    for (const h of ['', '#', '#stage=blocks', '#city=c', '#city=c&stage=nonsense']) expect(placeIn(h)).toBeNull();
  });
});

describe('the piece a place had selected', () => {
  const tree = node('site', 'site', [0, 0, 100, 100], [
    node('site/a', 'district', [0, 0, 50, 100], [node('site/a/1', 'block', [0, 0, 50, 50]), node('site/a/2', 'block', [0, 50, 50, 100])]),
    node('site/b', 'district', [50, 0, 100, 100]),
  ]);
  const at = (id: string, point: [number, number]) => found(tree, { city: 'c', stage: 4, at: { id, point } });
  it('is the one by its id', () => expect(at('site/a/2', [10, 60])).toBe('site/a/2'));
  it('is the one there now where the ids have moved', () => expect(at('site/a/1', [10, 60])).toBe('site/a/2'));
  it('is what held it where it’s gone', () => expect(at('site/b/7', [60, 10])).toBe('site/b'));
  it('is none off the land', () => expect(at('site/b/7', [600, 10])).toBeNull());
  it('may be the whole city', () => expect(at('site', [1, 1])).toBe('site'));
});

describe('somewhere else', () => {
  const fly = (x: number, yaw = 0) => ({ mode: 'fly' as const, at: [x, 100, 0, yaw, -0.6] });
  it('is a good part of the way to what’s looked at, or another way round', () => {
    expect(elsewhere(fly(0), fly(20), 200)).toBe(false);
    expect(elsewhere(fly(0), fly(80), 200)).toBe(true);
    expect(elsewhere(fly(0), fly(0, 1), 200)).toBe(true);
    expect(elsewhere(fly(0, 0.1), fly(0, 0.1 + 2 * Math.PI), 200)).toBe(false);
  });
  it('is another way of looking, or another scale of map', () => {
    expect(elsewhere(fly(0), { mode: 'map', at: [0, 0, 100] }, 200)).toBe(true);
    expect(elsewhere({ mode: 'map', at: [0, 0, 100] }, { mode: 'map', at: [0, 0, 110] }, 110)).toBe(false);
    expect(elsewhere({ mode: 'map', at: [0, 0, 100] }, { mode: 'map', at: [0, 0, 300] }, 300)).toBe(true);
  });
});
