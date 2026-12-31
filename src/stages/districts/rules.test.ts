import { describe, it, expect } from 'vitest';
import { allowedOn, capOn, downtownShare, mainCenterType, middle, mix, outside, RANGE, TYPES, usuallyBeside, within } from './rules.js';

describe('district rules', () => {
  it('has a symmetric table of usual neighbors', () => {
    for (const a of TYPES) for (const b of TYPES) expect(usuallyBeside(a, b), `${a}/${b}`).toBe(usuallyBeside(b, a));
    expect(usuallyBeside('rural', 'financial')).toBe(false);
    expect(usuallyBeside('town-core', 'low-urban')).toBe(true);
    expect(usuallyBeside('countryside', 'financial')).toBe(false);
  });

  it('covers every step of density, each type denser than the last or level with it', () => {
    expect(new Set(TYPES.flatMap(t => RANGE[t]))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
    TYPES.slice(1).forEach((t, i) => expect(middle(t), t).toBeGreaterThan(middle(TYPES[i])));
    expect([outside('suburban', 1), outside('suburban', 3), outside('suburban', 6)]).toEqual([1, 0, 2]);
    expect([within('suburban', 0), within('suburban', 9)]).toEqual([2, 4]);
  });

  it('keeps dense types off slopes, and hills to Countryside', () => {
    expect(TYPES.filter(t => allowedOn(t, 'hills'))).toEqual(['countryside']);
    expect(TYPES.filter(t => allowedOn(t, 'slope'))).toEqual(['countryside', 'rural', 'suburban', 'town-core']);
    expect([capOn('hills'), capOn('slope'), capOn('flat')]).toEqual([0, 5, 9]);
  });

  it('has more city at more Growth', () => {
    expect(mix(0).urban + mix(0)['low-urban'] + downtownShare(0)).toBe(0);
    expect(mix(1).urban).toBeGreaterThan(mix(0.5).urban);
    expect([0.05, 0.15, 0.25, 0.3].map(mainCenterType)).toEqual(['town-core', 'low-urban', 'urban', 'financial']);
  });
});
