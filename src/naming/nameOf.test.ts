import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import type { CityDoc, MultiPolygon, RegionNode } from '../doc/types.js';
import { makeSlab } from '../grammar/slab.js';
import { frontOfLot, pieceNames, whereabouts } from './nameOf.js';

const sq = (x: number, z: number, w: number, d = w): MultiPolygon => [[[[x, z], [x + w, z], [x + w, z + d], [x, z + d]]]];
const n = (parent: string, name: string, kind: string, stage: string, fp: MultiPolygon, attrs: RegionNode['attrs'] = {}, children: RegionNode[] = []): RegionNode =>
  ({ id: `${parent}/${name}`, name, kind, stage, attrs, children, geometry: makeSlab(fp) });

const D = 'site/flat:0/district:0', S = `${D}/superblock:0`, U = `${S}/sub:0`, B = `${U}/block:0`, L = `${B}/lot:0`;
const lot = (k: number, address: string, children: RegionNode[] = []) => n(B, `lot:${k}`, 'lot', 'lots', sq(k * 20, 0, 20, 40), { address, edges: 'L---', front: 'L' }, children);
const city = (): CityDoc => {
  const doc = createCityDoc({ name: 'Ashford', seed: 1, now: 'n', id: 'o', stages: [] });
  const lots = [
    lot(0, '423 Main Street', [n(L, 'building:0', 'building', 'layout', sq(2, 30, 5), { role: 'main' }), n(L, 'building:1', 'building', 'layout', sq(2, 5, 5), { role: 'main' }),
      n(L, 'building:2', 'building', 'layout', sq(12, 5, 5), { role: 'garage' }), n(L, 'yard', 'yard', 'layout', sq(8, 8, 2))]),
    lot(1, '425 Main Street'), lot(2, '12 Oak Avenue'),
  ];
  doc.tree.children = [n('site', 'flat:0', 'flat', 'terrain', sq(0, 0, 1000), { regionName: 'Rubin Fen' }, [
    n('site/flat:0', 'district:0', 'district', 'districts', sq(0, 0, 1000), { districtName: 'Downtown' }, [n(D, 'superblock:0', 'superblock', 'arterials', sq(0, 0, 1000), {}, [
      n(S, 'sub:0', 'subdistrict', 'subdistricts', sq(400, 0, 200), {}, [n(U, 'block:0', 'block', 'blocks', sq(0, 0, 100), {}, lots), n(U, 'block:1', 'block', 'blocks', sq(100, 0, 100))]),
      n(S, 'sub:1', 'subdistrict', 'subdistricts', sq(450, 450, 100)), n(S, 'sub:2', 'subdistrict', 'subdistricts', sq(400, 200, 200)),
    ])])])];
  return doc;
};

describe('names of pieces', () => {
  const names = pieceNames(city());
  it('start at the nearest named piece, a step for each below it', () => {
    expect(names.of('site')).toBe('Ashford');
    expect(names.of(D)).toBe('Downtown');
    expect(names.of(L)).toBe('423 Main Street');
    expect(names.of(`${L}/yard`)).toBe('423 Main Street › yard');
    expect(names.of(`${L}/building:2`)).toBe('423 Main Street › garage');
    expect(names.of(S)).toBe('Downtown › superblock');
    expect(names.within(L)).toEqual(['main building 2', 'main building 1', 'garage', 'yard']);
    expect(names.within(S)).toEqual(names.within(S).map((_, i) => names.trail(`${S}/sub:${i}`).at(-1)!.step));
  });
  it('number by position, not by the order pieces were made in', () => {
    // building:1 stands nearer the street
    expect(names.of(`${L}/building:1`)).toBe('423 Main Street › main building 1');
    expect(names.of(`${L}/building:0`)).toBe('423 Main Street › main building 2');
  });
  it('sub-districts go by where they lie, blocks by their lots’ addresses', () => {
    expect(names.of(`${S}/sub:1`)).toBe('central Downtown');
    expect(names.of(U)).toBe('north Downtown 1');
    expect(names.of(`${S}/sub:2`)).toBe('north Downtown 2');
    expect(names.of(B)).toBe('400 block of Main Street, odd side');
    expect(names.of(`${U}/block:1`)).toBe('north Downtown 1 › block 2');
  });
  it('a rename shows in every name below it', () => {
    const doc = city();
    doc.overrides = [{ id: 'r', stage: 'districts', kind: 'district', anchor: [500, 500], settings: { name: 'Old Town' }, createdAt: '1' }, { id: 'h', stage: 'lots', kind: 'lot', anchor: [10, 20], settings: { name: 'Ada’s house' }, createdAt: '2' }];
    const renamed = pieceNames(doc);
    expect(renamed.of(`${U}/block:1`)).toBe('north Old Town 1 › block 2');
    expect(renamed.of(`${L}/yard`)).toBe('Ada’s house (423 Main Street) › yard');
    expect(renamed.trail(L).map(t => t.step)).toEqual(['Ashford', 'Rubin Fen', 'Old Town', 'superblock', 'north Old Town 1', '400 block of Main Street, odd side', 'Ada’s house (423 Main Street)']);
  });
  it('places directions and a lot’s front', () => {
    expect(whereabouts([0, 0], [0, -100], 10)).toBe('north');
    expect(whereabouts([0, 0], [100, 90], 10)).toBe('southeast');
    expect(whereabouts([0, 0], [5, 5], 10)).toBe('central');
    expect(frontOfLot(lot(0, ''))).toEqual([10, 0]);
  });
});
