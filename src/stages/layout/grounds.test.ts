import { describe, expect, it } from 'vitest';
import type { MultiPolygon, RegionNode } from '../../doc/types.js';
import { rect } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { checkPartition } from '../../grammar/partition.js';
import { createRng } from '../../pipeline/seeds.js';
import { groundsIn, plant } from '../furniture/planting.js';
import { hasBuilding, LOT_USES, USE } from '../lots/uses.js';
import { groundsOf } from './grounds.js';

const SHAPES: [string, MultiPolygon][] = [
  ['a square', rect(0, 0, 90, 90)], ['a long lot', rect(0, 0, 260, 40)], ['a scrap', rect(0, 0, 12, 9)], ['a large one', rect(0, 0, 320, 240)],
  ['a corner', [[[[0, 0], [70, 0], [0, 55]]]]], ['a bend', [[[[0, 0], [120, 0], [120, 30], [30, 30], [30, 120], [0, 120]]]]],
];
const lotOf = (fp: MultiPolygon, use: string): RegionNode => ({ id: 'site/lot:0', name: 'lot:0', kind: 'lot', stage: 'lots', geometry: makeSlab(fp), attrs: { [USE]: use, edges: 'L'.repeat(fp[0][0].length) }, children: [] });
const grounds = LOT_USES.filter(u => !hasBuilding(u));

describe('a lot that’s all grounds', () => {
  it('is divided into them exactly, whatever its shape', () => {
    for (const use of grounds) for (const [what, fp] of SHAPES) for (let s = 0; s < 6; s++) {
      const lot = lotOf(fp, use), kids = groundsOf(lot, use, createRng(s));
      expect(kids.length, `${use}, ${what}`).toBeGreaterThan(0);
      expect(new Set(kids.map(k => k.id)).size).toBe(kids.length);
      expect(checkPartition(lot.geometry, kids.map(k => k.geometry), 1e-3).problems, `${use}, ${what}`).toEqual([]);
    }
  });
});

describe('what grows there', () => {
  it('is the same whichever part of it is asked for', () => {
    for (const use of ['park', 'woods', 'orchard', 'plaza', 'meadow'] as const) {
      const lot = lotOf(rect(0, 0, 320, 240), use);
      lot.children = groundsOf(lot, use, createRng(1));
      const site = { ...lot, id: 'site', kind: 'site', attrs: {}, children: [lot] }, at = (t: { at: [number, number] }) => t.at.join();
      let trees = 0;
      for (const g of groundsIn(site)) {
        const whole = plant(g, { minX: -10, minZ: -10, maxX: 400, maxZ: 400 });
        const parts = [[-10, -10, 111, 400], [111, -10, 400, 93], [111, 93, 400, 400]].flatMap(([minX, minZ, maxX, maxZ]) => plant(g, { minX, minZ, maxX, maxZ }));
        expect(parts.sort((a, b) => at(a).localeCompare(at(b))), use).toEqual(whole.sort((a, b) => at(a).localeCompare(at(b))));
        trees += whole.length;
      }
      expect(trees, use).toBeGreaterThan(3);
    }
  });
});
