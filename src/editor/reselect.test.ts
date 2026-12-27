import { describe, expect, it } from 'vitest';
import type { Point2, RegionNode } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import { pointIn, reselect } from './reselect.js';

const box = (x: number, z: number, w: number, d: number): Point2[] => [[x, z], [x + w, z], [x + w, z + d], [x, z + d]];
const node = (id: string, kind: string, ring: Point2[], children: RegionNode[] = []): RegionNode =>
  ({ id, name: id, kind, stage: kind, attrs: {}, children, geometry: { footprint: [[ring]], height: { low: 0, high: null } } }) as RegionNode;
const city = (...lots: RegionNode[]) => node('site', 'site', box(0, 0, 100, 100), lots);
const lot = (i: number, x: number, ...inside: RegionNode[]) => node(`site/lot:${i}`, 'lot', box(x, 0, 20, 40), inside);
const house = (i: number, x: number, z = 5) => node(`site/lot:${i}/building:0`, 'building', box(x, z, 10, 10));

describe('what stays selected after an edit', () => {
  const before = city(lot(1, 0, house(1, 5)), lot(2, 20, house(2, 25)));
  it('a building picked by its wall, on its edge or just outside it', () => {
    for (const at of [[5, 8], [4.99, 8], [10, 15.2]] as Point2[]) expect(reselect(before, before, 'site/lot:1/building:0', at)).toBe('site/lot:1/building:0');
  });
  it('one that moved', () => {
    expect(reselect(before, city(lot(1, 0, house(1, 5, 12)), lot(2, 20, house(2, 25))), 'site/lot:1/building:0', [6, 6])).toBe('site/lot:1/building:0');
  });
  it('one whose id changed hands', () => {
    expect(reselect(before, city(lot(1, 20, house(1, 25)), lot(2, 0, house(2, 5))), 'site/lot:1/building:0', null)).toBe('site/lot:2/building:0');
  });
  it('what held it, once it’s gone', () => {
    expect(reselect(before, city(lot(1, 0), lot(2, 20, house(2, 25))), 'site/lot:1/building:0', [6, 6])).toBe('site/lot:1');
  });
  it('a point inside any shape, not on its corner', () => {
    const ell = node('l', 'building', [[0, 0], [30, 0], [30, 4], [4, 4], [4, 30], [0, 30]]);
    expect(containsPoint(ell.geometry.footprint, pointIn(ell))).toBe(true);
    expect(pointIn(ell)).not.toEqual([0, 0]);
  });
});
