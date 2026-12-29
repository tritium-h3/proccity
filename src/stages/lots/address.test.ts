import { describe, expect, it } from 'vitest';
import type { OutlineSide, Point2, RegionNode } from '../../doc/types.js';
import { rect } from '../../grammar/polygon.js';
import { addressed, readdressed } from './address.js';

const sides = (first: number): OutlineSide[] => [
  { from: [0, 0], to: [100, 0], facing: 'L', road: 'm', street: 'Main Street', numbers: [first, first + 40] },
  { from: [100, 0], to: [100, 60], facing: 'L', road: 'x', street: 'Oak Avenue', numbers: [40, 20] },
  { from: [100, 60], to: [0, 0], facing: 'open' },
];
const at = (p: Point2, road?: string) => ({ at: p, road });

describe('addressed', () => {
  it('numbers lots by their place along the street they front', () => {
    expect(addressed(sides(101), [at([75, 10], 'm'), at([25, 10], 'm'), at([90, 45], 'x')])).toEqual(['131 Main Street', '111 Main Street', '26 Oak Avenue']);
  });
  it('gives none to a lot on no street', () => {
    expect(addressed(sides(101), [at([75, 10]), at([75, 10], 'gone')])).toEqual([null, null]);
  });
});

describe('readdressed', () => {
  const lot = (id: string, x: number, address: string): RegionNode => ({ id, kind: 'lot', stage: 'lots', attrs: { address }, geometry: { footprint: rect(x, 0, x + 20, 20), low: 0, high: null }, children: [] }) as unknown as RegionNode;
  const block = { id: 'b', kind: 'block', stage: 'blocks', attrs: {}, geometry: { footprint: rect(0, 0, 100, 60), low: 0, high: null }, data: { sides: sides(101) }, children: [lot('b/lot:0', 15, '111 Main Street'), lot('b/lot:1', 65, '131 Main Street')] } as unknown as RegionNode;
  it('gives a block’s lots their numbers in its new range', () => {
    expect(readdressed(block, sides(301)).children.map(l => l.attrs.address)).toEqual(['311 Main Street', '331 Main Street']);
  });
  it('leaves a lot whose number holds the very same', () => {
    readdressed(block, sides(101)).children.forEach((l, i) => expect(l).toBe(block.children[i]));
  });
});
