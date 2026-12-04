import { describe, expect, it } from 'vitest';
import { ZONES } from '../blocks/rules.js';
import { BIG_LOT, lotTarget, minLot, openReach } from './rules.js';

describe('lot sizes', () => {
  it('grows low-density lots steeply from the town core to rural land', () => {
    expect(lotTarget('LR', 5)).toEqual({ frontage: 15, depth: 30 });
    for (let k = 2; k <= 5; k++) expect(lotTarget('LR', k - 1).frontage).toBeGreaterThan(lotTarget('LR', k).frontage);
    const rural = lotTarget('LR', 1);
    expect(rural.frontage * rural.depth).toBeGreaterThan(10_000);
    expect(lotTarget('LC', 3).frontage).toBeGreaterThan(lotTarget('LR', 3).frontage);
  });
  it('keeps town-core storefronts narrow at any step', () => {
    expect(lotTarget('HC', 4)).toEqual(lotTarget('HC', 6));
    expect(lotTarget('HC', 5).frontage).toBeLessThanOrEqual(16);
  });
  it('gives big-lot zones a block-sized lot', () => {
    expect(lotTarget('UO', 9)).toEqual({ frontage: 160, depth: 70 });
    expect(BIG_LOT.has('MC')).toBe(true);
  });
  it('scales by the Lot size setting', () => {
    expect(lotTarget('HR', 9, 2)).toEqual({ frontage: 28, depth: 60 });
  });
  it('has a target for every zone, and a modest minimum even for big lots', () => {
    for (const z of ZONES) expect(lotTarget(z, 5).frontage, z).toBeGreaterThan(0);
    expect(minLot('UO', 9)).toEqual({ frontage: 30, depth: 30 });
    expect(minLot('LR', 5)).toEqual({ frontage: 15, depth: 30 });
  });
  it('leaves rural blocks open beyond one lot depth', () => {
    expect(openReach('rural')).toBe(1);
    expect(openReach('suburban')).toBe(2);
  });
});
