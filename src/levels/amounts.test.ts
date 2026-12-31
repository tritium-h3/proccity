// How much is built on a lot (2026-12-29-how-much-is-built-design.md): coverage, floor area and parking, whichever is declared.

import { describe, expect, it } from 'vitest';
import { derive, nodes, Refusal } from './derive.js';
import { sampleFootprint } from './footprint.js';
import { builtAs } from './density.js';
import { ZONE_CODES } from './layout.js';
import { area, partsOf } from './shape.js';
import type { Context, Decisions, Footprint, Given } from './types.js';

const stream = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
const user = (o: Record<string, unknown>): Given => Object.fromEntries(Object.entries(o).map(([k, value], i) => [k, [{ value, by: 'user', id: k, depth: i } as never]]));
const facings = ['street-L', 'neighbor', 'neighbor', 'neighbor'] as const;
const context: Context = { sides: facings.map(facing => ({ facing, distance: 0 })), entrances: [] };
const lay = (zone: string, fp: Footprint, given: Given = {}, rng?: () => number, decisions?: Decisions) => derive('lot', { footprint: fp, context, height: 200, plinth: 0, draw: false, rng, decisions, given: { 'block.zone': zone, ...given } });
type Laid = ReturnType<typeof lay>;
const valuesOf = (r: Laid) => { const out: Record<string, any> = {}; for (const n of nodes(r.tree)) for (const d of n.decided) out[d.name] ??= d.value; return out; };
const size = (r: Laid, of: (n: { rule: string; attrs: Record<string, unknown> }) => boolean) => [...nodes(r.tree)].filter(of).flatMap(n => partsOf(n.shape)).reduce((t, p) => t + Math.abs(area(p.poly)), 0);
const main = (r: Laid) => size(r, n => n.rule === 'massing' && n.attrs['layout.role'] === 'main');
const roofs = (r: Laid) => size(r, n => n.rule === 'massing');
const parked = (r: Laid) => size(r, n => n.rule === 'parking');
const storiesOf = (v: Record<string, any>) => ['stack.shop-stories', 'stack.office-stories', 'stack.home-stories', 'body.stories'].reduce((t, n) => t + Number(v[n] ?? 0), 0);
const SIZES: Record<string, [number, number]> = { L: [30, 45], H: [16, 30], M: [90, 80], U: [75, 75] };
const plain = ZONE_CODES.filter(z => builtAs(z)[0] !== 'M');

describe('how much is built on a lot', () => {
  it('is what its decisions say, in every zone', () => {
    for (const zone of ZONE_CODES) for (let seed = 1; seed < 40; seed++) {
      const [w, h] = SIZES[builtAs(zone)[0]], r = lay(zone, sampleFootprint(w, h), {}, stream(seed * 77)), v = valuesOf(r), name = `${zone} ${seed}`;
      expect(v['lot.empty'], name).toBe(false);
      expect(v['layout.coverage'], name).toBeCloseTo(roofs(r) / (w * h), 2);
      if (v['layout.floor-area-ratio'] !== undefined && v['layout.fill'] !== 'strip') expect(v['layout.floor-area-ratio'], name).toBeCloseTo((main(r) * storiesOf(v)) / (w * h), 1);
      if (v['layout.parking-spaces'] !== undefined) expect(parked(r), name).toBeGreaterThanOrEqual(v['layout.parking-spaces'] * 28 * 0.99);
      if (v['layout.parking'] === 'none') expect(v['layout.parking-spaces'] ?? 0, name).toBe(0);
      expect(valuesOf(lay(zone, sampleFootprint(w, h), {}, undefined, r.decisions)), name).toEqual(v);
    }
  });

  const [w, h] = [30, 40], A = w * h;
  const examples: [string, Record<string, unknown>, (v: Record<string, any>, r: Laid) => void][] = [
    ['coverage', { 'layout.coverage': 0.25 }, (_, r) => expect(roofs(r)).toBeCloseTo(300, 0)],
    ['coverage and a depth', { 'layout.coverage': 0.25, 'layout.building-depth': 12 }, v => expect(v['layout.building-width']).toBeCloseTo(25, 1)],
    ['a floor ratio and coverage', { 'layout.floor-area-ratio': 1, 'layout.coverage': 0.25 }, v => expect(storiesOf(v)).toBe(4)],
    ['a floor ratio and stories', { 'layout.floor-area-ratio': 1, 'stack.shop-stories': 3 }, (_, r) => expect(main(r)).toBeCloseTo(400, 0)],
    ['a floor ratio at most', { 'layout.floor-area-ratio': { min: 0, max: 0.5 } }, (v, r) => expect(main(r) * storiesOf(v)).toBeLessThan(0.511 * A)],
  ];
  for (const [name, given, check] of examples) it(`works out what's not declared: ${name}`, () => {
    for (let seed = 1; seed < 40; seed++) { const r = lay('HC', sampleFootprint(w, h), user(given), stream(seed * 31)), v = valuesOf(r); expect(v['lot.empty']).toBe(false); check(v, r); }
  });
  it('can’t hold three that don’t go together', () => {
    expect(valuesOf((() => { try { return lay('HC', sampleFootprint(w, h), user({ 'lot.empty': false, 'layout.floor-area-ratio': 1, 'layout.coverage': 0.25, 'stack.shop-stories': 3 }), stream(1)); } catch (e) { if (e instanceof Refusal) return lay('HC', sampleFootprint(w, h), { 'lot.empty': true }); throw e; } })())['lot.empty']).toBe(true);
  });

  it('holds a coverage or floor ratio in every zone, whatever the draw', () => {
    const tries: Record<string, unknown>[] = [{ 'layout.coverage': 0.3 }, { 'layout.coverage': { min: 0.2, max: 0.35 } }, { 'layout.floor-area-ratio': 0.6 }, { 'layout.floor-area-ratio': { min: 0, max: 0.4 } }, { 'layout.floor-area-ratio': { min: 0.5, max: 0.8 } }];
    const missed: string[] = [];
    for (const zone of plain) for (const t of tries) for (let seed = 1; seed < 20; seed++) {
      const [a, b] = SIZES[builtAs(zone)[0]], [name, d] = Object.entries(t)[0] as [string, number | { min: number; max: number }];
      const v = valuesOf(lay(zone, sampleFootprint(a, b), user({ 'layout.party-wall': 'none', ...t }), stream(seed * 13))), x = Number(v[name]), [lo, hi] = typeof d === 'number' ? [d, d] : [d.min, d.max];
      if (v['lot.empty'] || !(x >= lo - 0.012 && x <= hi + 0.012)) missed.push(`${zone} ${JSON.stringify(t)} ${seed} ${x}`);
    }
    expect(missed).toEqual([]);
  });

  it('parks the cars declared, in every zone but the houses’, reaching the street or the drive', () => {
    const missed: string[] = [];
    for (const zone of ZONE_CODES.filter(z => !['LR', 'HR'].includes(builtAs(z)))) for (const n of [0, 5, 12, 25]) for (let seed = 1; seed < 20; seed++) {
      const [a, b] = zone[0] === 'H' ? [30, 45] : zone[0] === 'L' ? [36, 60] : SIZES[builtAs(zone)[0]], r = lay(zone, sampleFootprint(a, b), user({ 'layout.parking-spaces': n }), stream(seed * 13)), v = valuesOf(r);
      if (v['lot.empty'] || v['layout.parking-spaces'] !== n || parked(r) < n * 28 * 0.99 || (n === 0) !== (v['layout.parking'] === 'none')) missed.push(`${zone} ${n} ${seed} ${v['layout.parking']} ${parked(r).toFixed(0)}`);
    }
    expect(missed).toEqual([]);
  });

  it('makes a building out of town only as large as its cars can park, and in town parks what fits', () => {
    for (const zone of ['LC', 'LO']) for (let seed = 1; seed < 60; seed++) {
      const v = valuesOf(lay(zone, sampleFootprint(30, 45), {}, stream(seed * 7))), floor = v['layout.floor-area-ratio'] * 30 * 45, per = zone === 'LC' ? 25 : 35;
      expect(v['layout.parking-spaces'], `${zone} ${seed} ${JSON.stringify(v)}`).toBeGreaterThanOrEqual(Math.floor((0.75 * floor) / per) - 1);
    }
    for (let seed = 1; seed < 40; seed++) expect(valuesOf(lay('HO', sampleFootprint(20, 34), user({ 'layout.parking': 'rear', 'stack.office-stories': 6 }), stream(seed)))['layout.parking-spaces']).toBeGreaterThan(0);
  });
});
