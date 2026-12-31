import { describe, expect, it } from 'vitest';
import { BUILT, builtIn, DISTRICT_ZONES, FACES, familyOf, isSpecial, needsOf, USES, ZONES, zoneWeight } from './rules.js';

describe('block rules', () => {
  it('copies the notes: Financial is office towers with optional apartments', () => {
    expect(builtIn('financial')).toEqual(['UO', 'UCO', 'UCOR']);
  });

  it('never lets a purely residential zone face an arterial', () => {
    for (const z of ZONES) if (USES[z].length === 1 && USES[z][0] === 'R') expect(FACES[z], z).not.toContain('A');
  });

  it('keeps HC, MC and MO lots on collectors and arterials', () => {
    for (const z of ['HC', 'MC', 'MO'] as const) expect([...FACES[z]].sort(), z).toEqual(['A', 'C']);
  });

  it('needs a larger road for every zone without homes, and leaves every district one it can put on local roads alone', () => {
    for (const z of BUILT) if (!USES[z].includes('R')) expect(needsOf(z), z).toEqual(['C', 'A']);
    for (const [t, zones] of Object.entries(DISTRICT_ZONES)) expect(zones.some(z => !needsOf(z) && FACES[z].includes('L')), t).toBe(true);
  });

  it('puts every special zone somewhere, on any road, with farmland and utilities where the notes say', () => {
    const where = (z: string) => Object.entries(DISTRICT_ZONES).filter(([, zs]) => (zs as string[]).includes(z)).map(([t]) => t);
    for (const z of ZONES.filter(isSpecial)) expect(where(z).length, z).toBeGreaterThan(0);
    expect(where('AG').sort()).toEqual(['countryside', 'rural']);
    expect(where('PK')).toContain('financial');
  });

  it('weights zones by their uses', () => {
    expect(zoneWeight('suburban', 'LR')).toBeGreaterThan(zoneWeight('suburban', 'LC'));
    expect(zoneWeight('financial', 'UO')).toBeGreaterThan(zoneWeight('financial', 'UCOR'));
    expect(zoneWeight('financial', 'UCOR')).toBeGreaterThan(0);
    expect(zoneWeight('urban', 'MR')).toBe(zoneWeight('low-urban', 'MR'));
  });

  it('has two spacing families', () => {
    expect(familyOf('rural')).toBe('sparse');
    expect(familyOf('suburban')).toBe('sparse');
    expect(familyOf('urban')).toBe('dense');
    expect(familyOf('town-core')).toBe('dense');
  });
});
