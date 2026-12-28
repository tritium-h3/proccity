// The parts always fill the width, whatever it is, and sidewalks are never given up for room.
import { describe, expect, it } from 'vitest';
import type { Declaration, Given } from '../../levels/types.js';
import { allows, CATALOG } from '../catalog.js';
import { section, STREET_DECISIONS, streetCandidates, type Beside, type Category } from './section.js';
import { settle } from './settle.js';

const TYPES = ['rural', 'suburban', 'town-core', 'town-business', 'low-urban', 'urban', 'financial'];
const WIDTHS: Record<Category, [number, number]> = { A: [15, 40], C: [12, 30], L: [8, 20] };
const beside = (category: Category, width: number, type: string, sidewalks = type !== 'rural'): Beside => ({ category, width, type, routeType: type, sidewalks });
const user = (value: Declaration['value'], id = 'u'): Declaration[] => [{ value, by: 'user', id, at: '1', depth: 3 }];
const width = (s: ReturnType<typeof section>, kind: string) => s.parts.filter(p => p.kind === kind).map(p => p.to - p.from);

describe('cross-sections', () => {
  it('fill the width at every width the sliders allow, with the lanes and sidewalks they need', () => {
    for (const c of ['A', 'C', 'L'] as const) for (let w = WIDTHS[c][0]; w <= WIDTHS[c][1]; w++) for (const type of TYPES) for (const walks of [true, type !== 'rural']) for (let k = 0; k < 8; k++) {
      const b = beside(c, w, type, walks), { decisions, gaveWay } = settle(b, {}, k, 'r', 'r|0'), s = section(c, w, decisions);
      expect(gaveWay).toEqual([]);
      expect(s.parts[0].from).toBeCloseTo(-w / 2);
      expect(s.parts.at(-1)!.to).toBeCloseTo(w / 2);
      s.parts.forEach((p, i) => { expect(p.to).toBeGreaterThan(p.from); if (i) expect(p.from).toBeCloseTo(s.parts[i - 1].to); });
      expect(width(s, 'sidewalk').length).toBe(walks ? 2 : 0);
      for (const x of width(s, 'sidewalk')) expect(x).toBeGreaterThanOrEqual(1.5 - 1e-9);
      expect(s.curbed).toBe(walks);
    }
  });

  it('decides nothing wider than the catalog', () => {
    for (const c of ['A', 'C', 'L'] as const) for (const type of TYPES) for (const e of STREET_DECISIONS) {
      const x = streetCandidates(beside(c, WIDTHS[c][1], type), e.key);
      expect('values' in x ? x.values.every(v => allows(CATALOG.get(e.key)!, v.value)) : x.min >= 2.5 - 1 && allows(CATALOG.get(e.key)!, x.max)).toBe(true);
    }
  });

  it('hold what a user declares, giving up the rest for it', () => {
    const b = beside('L', 13, 'town-core'), given: Given = { 'street.parking': user('both') };
    const { decisions, gaveWay } = settle(b, given, 1, 'r', 'r|0');
    expect(decisions['street.parking']).toBe('both');
    expect(gaveWay).toEqual([]);
    section('L', 13, decisions);
    // on 12 m there's no room for it and proper sidewalks
    expect(settle(beside('L', 12, 'town-core'), given, 1, 'r', 'r|0').gaveWay.length).toBe(1);
  });

  it('let a user leave the sidewalks out, or put them on a rural road', () => {
    expect(settle(beside('C', 18, 'suburban'), { 'street.sidewalk': user('none') }, 1, 'r', 's').decisions['street.sidewalk']).toBe('none');
    const r = settle(beside('L', 12, 'rural'), { 'street.sidewalk': user('both') }, 1, 'r', 's').decisions;
    expect(width(section('L', 12, r), 'sidewalk').length).toBe(2);
  });

  it('give way where a value can’t be built', () => {
    const { decisions, gaveWay } = settle(beside('L', 12, 'suburban'), { 'street.lanes': user(4) }, 1, 'r', 's');
    expect(gaveWay.map(g => g.name)).toEqual(['street.lanes']);
    expect(decisions['street.lanes']).toBe(2);
  });
});
