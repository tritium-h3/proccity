import { describe, expect, it } from 'vitest';
import type { OutlineSide } from '../../doc/types.js';
import { rect } from '../../grammar/polygon.js';
import { draw, none } from '../../levels/decide.js';
import { createRng } from '../../pipeline/seeds.js';
import { RoadIndex } from './roads.js';
import { DISTRICT_ZONES, isSpecial, USES, type Zone } from './rules.js';
import { facesOf, sidesOf } from './sides.js';
import { zoneCandidates } from './zones.js';
import type { DistrictType } from '../districts/rules.js';

/** A 200 × 100 m block: what's along its two long sides, then its two short ones. */
const block = (a: OutlineSide['facing'], b: OutlineSide['facing'] = a, c = b, d = c): OutlineSide[] => [
  { from: [0, 0], to: [200, 0], facing: a }, { from: [200, 0], to: [200, 100], facing: c }, { from: [200, 100], to: [0, 100], facing: b }, { from: [0, 100], to: [0, 0], facing: d },
];
const drawn = (t: DistrictType, sides: OutlineSide[], step = 5) => {
  const { candidates } = zoneCandidates(t, step, sides), rng = createRng(3);
  return none(candidates) ? [] : Array.from({ length: 400 }, () => draw(candidates, rng) as Zone);
};

describe('zones', () => {
  it('has no homes, shops or offices for a Suburban block facing only arterials', () => {
    for (const z of drawn('suburban', block('A'))) expect(isSpecial(z), z).toBe(true);
  });

  it('is the one its sub-district set it aside for, and never another special zone', () => {
    const { candidates } = zoneCandidates('suburban', 3, block('L'), 'PK'), rng = createRng(3);
    for (let i = 0; i < 100; i++) expect(draw(candidates, rng)).toBe('PK');
    expect(drawn('suburban', block('C', 'L')).some(isSpecial)).toBe(false);
  });

  it('puts homes on every block with local roads alone, in every district', () => {
    for (const t of Object.keys(DISTRICT_ZONES) as DistrictType[]) {
      const zones = drawn(t, block('L'));
      expect(zones.length, t).toBeGreaterThan(0);
      for (const z of zones) expect(USES[z], `${t} ${z}`).toContain('R');
    }
  });

  it('puts shops and offices where a collector or an arterial runs along the block', () => {
    for (const road of ['C', 'A'] as const) for (const t of (Object.keys(DISTRICT_ZONES) as DistrictType[]).filter(x => x !== 'countryside')) expect(drawn(t, block(road, 'L')).some(z => !USES[z].includes('R')), `${t} ${road}`).toBe(true);
  });

  it('takes a corner touching a larger road for a quiet block', () => {
    const sides = [...block('L').slice(0, 3), { from: [0, 100], to: [0, 5], facing: 'L' }, { from: [0, 5], to: [0, 0], facing: 'C' }] as OutlineSide[];
    for (const z of drawn('town-core', sides)) expect(USES[z]).toContain('R');
  });

  it('puts HC only where its road runs along a good part of the block', () => {
    expect(drawn('town-core', block('C', 'L'))).toContain('HC');
    expect(drawn('town-core', block('L', 'L', 'C', 'L'))).not.toContain('HC'); // along one short end
  });

  it('still lets a user declare offices on a quiet block', () => {
    const c = zoneCandidates('town-core', 5, block('L')).candidates;
    expect('values' in c && c.values.find(v => v.value === 'HO')).toMatchObject({ unusual: true });
  });

  it('weights Suburban toward houses', () => {
    const zones = drawn('suburban', block('C', 'L'), 3);
    expect(zones.filter(z => z === 'LR').length / zones.length).toBeGreaterThan(0.6);
  });

  it('keeps Financial to its own zones, and flags restriction', () => {
    for (const z of drawn('financial', block('C', 'L', 'A'))) expect(DISTRICT_ZONES.financial).toContain(z);
    expect(zoneCandidates('town-core', 5, block('L')).restricted).toBe(true);
    expect(zoneCandidates('suburban', 3, block('L', 'C')).restricted).toBe(false);
  });

  it('reads the roads along a block', () => {
    const roads = new RoadIndex();
    roads.add({ points: [[-100, -6], [300, -6]], category: 'L', half: 6 });
    roads.add({ points: [[209, -100], [209, 300]], category: 'C', half: 9 });
    expect(facesOf(sidesOf(rect(0, 0, 200, 100), roads, () => 1))).toEqual(['C', 'L']);
  });
});

describe('zones by density', () => {
  const share = (t: DistrictType, step: number, of: (z: Zone) => boolean) => { const zs = drawn(t, block('C', 'L'), step); return zs.filter(of).length / zs.length; };
  it('makes the heavier zone of the same uses likelier the denser it is', () => {
    expect(share('urban', 8, z => z === 'UR')).toBeGreaterThan(1.4 * share('urban', 6, z => z === 'UR'));
    expect(share('urban', 8, z => z === 'MR')).toBeLessThan(share('urban', 6, z => z === 'MR'));
  });
  it('leaves the balance of uses to the type', () => {
    for (const [t, lo, hi] of [['urban', 6, 8], ['town-business', 5, 6]] as const) for (const use of ['R', 'C'] as const)
      expect(Math.abs(share(t, hi, z => z.slice(1) === use) - share(t, lo, z => z.slice(1) === use)), `${t} ${use}`).toBeLessThan(0.07);
  });
});
