// The parts always fill the width, whatever it is, and sidewalks are never given up for room.
import { describe, expect, it } from 'vitest';
import type { Declaration, Given } from '../../levels/types.js';
import { allows, CATALOG } from '../catalog.js';
import { section, STREET_DECISIONS, streetCandidates, type Beside, type Category } from './section.js';
import { settle, settleStreet, streetOptions } from './settle.js';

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
      expect('values' in x ? x.values.every(v => allows(CATALOG.get(e.key)!, v.value)) : allows(CATALOG.get(e.key)!, x.min) && allows(CATALOG.get(e.key)!, x.max)).toBe(true);
    }
  });

  it('hold what a user declares, giving up the rest for it', () => {
    const b = beside('L', 13, 'town-core'), given: Given = { 'street.parking': user('both') };
    const { decisions, gaveWay } = settle(b, given, 1, 'r', 'r|0');
    expect(decisions['street.parking']).toBe('both');
    expect(gaveWay).toEqual([]);
    section('L', 13, decisions);
    // on 11 m there's no room for it and proper sidewalks
    expect(settle(beside('L', 11, 'town-core'), given, 1, 'r', 'r|0').gaveWay.length).toBe(1);
  });

  it('let a user leave the sidewalks out, or put them on a rural road', () => {
    expect(settle(beside('C', 18, 'suburban'), { 'street.sidewalk': user('none') }, 1, 'r', 's').decisions['street.sidewalk']).toBe('none');
    const r = settle(beside('L', 12, 'rural'), { 'street.sidewalk': user('both') }, 1, 'r', 's').decisions;
    expect(width(section('L', 12, r), 'sidewalk').length).toBe(2);
  });

  it('hold any width declared, whatever the street has, and never give up a sidewalk for it', () => {
    const ROAD = { A: 25, C: 18, L: 12 };
    for (const c of ['A', 'C', 'L'] as const) for (const type of TYPES.slice(1)) for (const w of [2, 3, { min: 2.5, max: 8 }]) for (let k = 0; k < 8; k++) {
      const { decisions, gaveWay } = settle(beside(c, ROAD[c], type), { 'street.sidewalk-width': user(w) }, k, 'r', 's'), s = section(c, ROAD[c], decisions), walks = width(s, 'sidewalk');
      expect(gaveWay, `${c} ${type}`).toEqual([]);
      expect(walks.length).toBe(2);
      for (const x of walks) if (typeof w === 'number') expect(x, `${c} ${type}`).toBeCloseTo(w); else expect(x).toBeGreaterThanOrEqual(w.min - 1e-6);
      expect(s.parts.at(-1)!.to).toBeCloseTo(ROAD[c] / 2);
    }
    // 4 m on each side of a 12 m road leaves no room for two lanes
    expect(settle(beside('L', 12, 'urban'), { 'street.sidewalk-width': user(4) }, 1, 'r', 's').gaveWay.length).toBe(1);
  });

  it('hold the widths of a lawn strip, a median and a parking lane', () => {
    const given: Given = { 'street.planting': user('strip', 'a'), 'street.planting-width': user(1.5, 'b'), 'street.median': user('planted', 'c'), 'street.median-width': user(2, 'd'), 'street.parking': user('one', 'e'), 'street.parking-width': user(2.5, 'f') };
    const { decisions, gaveWay } = settle(beside('A', 25, 'urban'), given, 1, 'r', 's'), s = section('A', 25, decisions);
    expect(gaveWay).toEqual([]);
    for (const x of width(s, 'planting')) expect(x).toBeCloseTo(1.5);
    expect(width(s, 'median')[0]).toBeCloseTo(2);
    expect(width(s, 'parking')).toEqual([expect.closeTo(2.5)]);
  });

  it('keep the same lanes along a street, whatever is declared on a stretch of it', () => {
    const b = beside('C', 18, 'urban'), lanes = settleStreet([{ beside: b, given: {}, key: 'a' }, { beside: b, given: { 'street.sidewalk-width': user(4.5), 'street.parking': user('both', 'v') }, key: 'b' }], 1, 'r');
    expect(lanes.flatMap(x => x.gaveWay)).toEqual([]);
    for (const name of ['street.lanes', 'street.lane-width']) expect(lanes[0].decisions[name]).toBe(lanes[1].decisions[name]);
  });

  it('offer what still fits', () => {
    const b = beside('L', 12, 'urban'), says = (n: string) => (n === 'street.sidewalk-width' ? 2.5 : undefined), { decisions } = settle(b, { 'street.sidewalk-width': user(2.5) }, 1, 'r', 's');
    const parking = streetOptions(b, decisions, says, 'street.parking');
    expect('values' in parking && parking.values.map(v => v.value)).toEqual(['one', 'none']);
    const lane = streetOptions(b, decisions, says, 'street.lane-width');
    expect('max' in lane && lane.max).toBeLessThanOrEqual(3.5);
  });

  it('give way where a value can’t be built', () => {
    const { decisions, gaveWay } = settle(beside('L', 12, 'suburban'), { 'street.lanes': user(4) }, 1, 'r', 's');
    expect(gaveWay.map(g => g.name)).toEqual(['street.lanes']);
    expect(decisions['street.lanes']).toBe(2);
  });
});
