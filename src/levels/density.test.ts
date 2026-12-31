import { describe, expect, it } from 'vitest';
import { createRng } from '../pipeline/seeds.js';
import { thickened, thickness } from './density.js';
import { derive, nodes, Refusal } from './derive.js';
import { area, partsOf } from './shape.js';
import type { Context, Footprint } from './types.js';

/** The mean height and coverage of 60 lots of a zone at a step. */
function lots(zone: string, step: number | undefined, w: number, d: number) {
  const footprint: Footprint = [[0, 0], [0, d], [w, d], [w, 0]], context: Context = { sides: (['neighbor', 'neighbor', 'neighbor', 'street-C'] as const).map(facing => ({ facing, distance: 0 })), entrances: [] };
  let height = 0, cover = 0, n = 0;
  for (let i = 0; i < 60; i++) try {
    const r = derive('lot', { footprint, context, height: 200, plinth: 0, draw: false, rng: createRng(i + 1), given: { 'block.zone': zone, 'lot.area': w * d, ...(step === undefined ? {} : { 'subdistrict.step': step }) } });
    if (r.decisions['lot.empty'] === true) continue;
    height += Number(r.decisions['layout.height']); cover += [...nodes(r.tree)].filter(x => x.rule === 'massing').flatMap(x => partsOf(x.shape)).reduce((t, p) => t + Math.abs(area(p.poly)), 0) / (w * d); n++;
  } catch (e) { if (!(e instanceof Refusal)) throw e; }
  expect(n).toBeGreaterThan(50);
  return { height: height / n, cover: cover / n };
}

describe('density on a lot', () => {
  it('is measured on the zone’s own scale of steps', () => {
    expect([7, 9, 4].map(s => thickness('UR', s))).toEqual([0.5, 1, 0]);
    expect(thickness('MR', undefined)).toBe(0.5);
  });
  it('stays within the zone’s range, and reaches its top only where thickest', () => {
    const r = { min: 30, max: 150, fallback: 60 };
    for (const t of [0, 0.5, 1]) { const x = thickened(r, t); expect(x.min).toBeGreaterThanOrEqual(30); expect(x.max).toBeLessThanOrEqual(150); expect(x.fallback).toBeGreaterThanOrEqual(x.min); expect(x.fallback).toBeLessThanOrEqual(x.max); }
    expect(thickened(r, 1).max).toBe(150);
    expect(thickened(r, 0).max).toBeLessThan(115);
  });
  it('makes buildings taller, and cover more', () => {
    for (const [zone, lo, hi, w, d] of [['UR', 6, 8, 75, 75], ['UO', 8, 9, 75, 75], ['MR', 5, 8, 120, 75], ['MC', 5, 8, 120, 75]] as const) {
      const a = lots(zone, lo, w, d), b = lots(zone, hi, w, d);
      expect(b.height, zone).toBeGreaterThan(a.height);
      expect(b.cover, zone).toBeGreaterThan(a.cover);
    }
  });
});
