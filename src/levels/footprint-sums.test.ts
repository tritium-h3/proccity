// Where a building stands on its lot, and how large it is (2026-12-28-lot-footprint-design.md): the sums a lot's width and
// depth make, whichever parts are declared.

import { describe, expect, it } from 'vitest';
import { derive, nodes, Refusal } from './derive.js';
import { sampleFootprint } from './footprint.js';
import { builtAs } from './density.js';
import { profileOf, ZONE_CODES } from './layout.js';
import { partsOf } from './shape.js';
import { adds, settle, type Part } from './sum.js';
import type { Context, Decisions, Footprint, Given, Level, P2 } from './types.js';

const stream = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
const part = (name: string, possible: [number, number], usual: [number, number]): Part => ({ name, possible, usual, step: 0.5 });
const user = (o: Record<string, unknown>): Given => Object.fromEntries(Object.entries(o).map(([k, value], i) => [k, [{ value, by: 'user', id: k, depth: i } as never]]));

describe('a sum', () => {
  const parts = [part('roof.a', [0, 100], [8, 14]), part('roof.b', [0, 100], [3, 6]), part('roof.c', [2, 100], [3, 100])];
  const run = (total: number, given: Given, seed = 1) => {
    const levels: Record<string, Level> = { roof: (_s, k) => { settle(k, total, parts, 'too small'); } };
    const r = derive('roof', { footprint: sampleFootprint(10, 10), context: { sides: [0, 1, 2, 3].map(() => ({ facing: 'open' as const, distance: 9 })), entrances: [] }, height: 5, plinth: 0, rng: stream(seed), given }, levels);
    const of = (name: string) => r.tree.decided.find(d => d.name === name)!;
    return { stored: r.decisions, a: of('roof.a'), b: of('roof.b'), c: of('roof.c') };
  };
  const total = (r: ReturnType<typeof run>) => Number(r.a.value) + Number(r.b.value) + Number(r.c.value);

  it('adds up exactly, storing all but what is left', () => {
    for (let seed = 1; seed < 40; seed++) {
      const r = run(27.3, {}, seed);
      expect(total(r)).toBeCloseTo(27.3, 6);
      expect(r.c.left).toBe(true);
      expect(Object.keys(r.stored).sort()).toEqual(['roof.a', 'roof.b']);
    }
  });
  it('leaves the last one nothing is declared for', () => {
    expect(run(30, user({ 'roof.c': 10 })).b).toMatchObject({ left: true });
    const both = run(30, user({ 'roof.c': 10, 'roof.b': 4 }));
    expect(both.a).toMatchObject({ value: 16, left: true });
    expect(both.stored).toEqual({});
  });
  it('draws only what leaves room for a range declared, whatever the draw', () => {
    for (let seed = 1; seed < 60; seed++) {
      const r = run(24, user({ 'roof.c': { min: 5, max: 7 } }), seed);
      expect(total(r)).toBeCloseTo(24, 6);
      expect(Number(r.c.value)).toBeGreaterThanOrEqual(5);
      expect(Number(r.c.value)).toBeLessThanOrEqual(7);
    }
  });
  it('refuses answers that don’t add up', () => {
    expect(() => run(30, user({ 'roof.a': 10, 'roof.b': 10, 'roof.c': 9 }))).toThrow(Refusal);
    expect(run(30, user({ 'roof.a': 10, 'roof.b': 10, 'roof.c': 10 })).c).toMatchObject({ value: 10, above: true });
    expect(adds(30, parts, n => (n === 'roof.a' ? 29 : undefined))).toEqual({ possible: false, usual: false });
  });
  it('tells what each could be with only what’s declared, not what was drawn', () => {
    expect(run(30, user({ 'roof.c': 10 })).b.candidates).toMatchObject({ min: 0, max: 20 });
    expect(run(30, {}).b.candidates).toMatchObject({ min: 0, max: 28 });
  });
});

const lines = ['street-L', 'neighbor', 'neighbor', 'neighbor'] as const;
const context: Context = { sides: lines.map(facing => ({ facing, distance: 0 })), entrances: [] };
const lay = (zone: string, fp: Footprint, given: Given = {}, rng?: () => number, decisions?: Decisions) => derive('lot', { footprint: fp, context, height: 200, plinth: 0, draw: false, rng, decisions, given: { 'block.zone': zone, ...given } });
const valuesOf = (r: ReturnType<typeof lay>) => { const out: Record<string, unknown> = {}; for (const n of nodes(r.tree)) for (const d of n.decided) out[d.name] ??= d.value; return out; };
/** what the main buildings measure on a rectangular lot, from its lines */
const measured = (r: ReturnType<typeof lay>, w: number, h: number) => {
  const ps = [...nodes(r.tree)].filter(n => n.rule === 'massing' && n.attrs['layout.role'] === 'main').flatMap(n => partsOf(n.shape).flatMap(p => p.poly)) as P2[];
  const xs = ps.map(p => p[0]), zs = ps.map(p => p[1]);
  // seen from the street (the +z side): low u is on the left
  const a = Math.min(...xs) + w / 2, b = w / 2 - Math.max(...xs);
  return { setback: h / 2 - Math.max(...zs), back: Math.min(...zs) + h / 2, yards: [a, b].sort((x, y) => x - y), width: Math.max(...xs) - Math.min(...xs) };
};
const SIZES: Record<string, [number, number]> = { L: [30, 45], H: [16, 30], M: [90, 80], U: [75, 75] };

describe('a lot’s footprint', () => {
  it('is what its decisions say, in every zone: each the real distance, each sum adding up', () => {
    for (const zone of ZONE_CODES) for (let seed = 1; seed < 40; seed++) {
      const [w, h] = SIZES[builtAs(zone)[0]], r = lay(zone, sampleFootprint(w, h), {}, stream(seed * 77)), v = valuesOf(r) as Record<string, number>, name = `${zone} ${seed}`;
      expect(v['lot.empty'], name).toBe(false);
      const m = measured(r, w, h), yards = [v['layout.left-yard'], v['layout.right-yard']];
      // (a strip mall's is the mall's own, behind its pads)
      if (Number(v['layout.building-count'] ?? 1) > 1) continue; // (several: `shared-lots.test.ts`)
      if (v['layout.fill'] as unknown !== 'strip') expect(v['layout.setback'], name).toBeCloseTo(m.setback, 2);
      expect(v['layout.back-yard'], name).toBeCloseTo(m.back, 2);
      expect(v['layout.building-width'], name).toBeCloseTo(m.width, 2);
      expect(yards.sort((a, b) => a - b), name).toEqual(m.yards.map(x => expect.closeTo(x, 2)));
      expect(yards[0] + yards[1] + v['layout.building-width'], name).toBeCloseTo(w, 2);
      if (builtAs(zone)[0] !== 'M') expect(v['layout.setback'] + v['layout.building-depth'] + v['layout.back-yard'], name).toBeCloseTo(h, 2);
      // rebuilt from what's stored
      expect(valuesOf(lay(zone, sampleFootprint(w, h), {}, undefined, r.decisions)), name).toEqual(v);
    }
  });

  it('holds whichever of them is declared, in every zone', () => {
    const tries: Record<string, number>[] = [{ 'layout.back-yard': 9 }, { 'layout.setback': 8 }, { 'layout.back-yard': 7, 'layout.setback': 6 }, { 'layout.left-yard': 3 }, { 'layout.right-yard': 3 }, { 'layout.left-yard': 2, 'layout.right-yard': 2.5 }];
    for (const zone of ZONE_CODES) for (const t of tries) for (let seed = 1; seed < 12; seed++) {
      const [w, h] = SIZES[builtAs(zone)[0]], v = valuesOf(lay(zone, sampleFootprint(w, h), user(t), stream(seed * 31))), name = `${zone} ${JSON.stringify(t)} ${seed}`;
      expect(v['lot.empty'], name).toBe(false);
      expect(v, name).toMatchObject(t);
    }
  });

  it('makes a house as wide as the yards declared leave it, past its usual width', () => {
    const v = valuesOf(lay('LR', sampleFootprint(30, 45), user({ 'layout.left-yard': 2, 'layout.right-yard': 2 }), stream(3)));
    expect(v['layout.building-width']).toBeCloseTo(26);
    expect(profileOf('LR').wide).toBeLessThan(26);
  });

  it('leaves the drive the side with room for it', () => {
    for (let seed = 1; seed < 30; seed++) {
      const v = valuesOf(lay('LR', sampleFootprint(15, 40), user({ 'layout.left-yard': 2, 'layout.parking': 'drive', 'layout.garage': 'none' }), stream(seed)));
      expect(v['layout.drive-side']).toBe('right');
    }
  });

  it('leaves the room everything declared needs: a garage behind, parking in front or behind, a plan', () => {
    const cases: [string, [number, number], Record<string, unknown>, (v: Record<string, never>) => boolean][] = [
      ['LR', [18, 26], { 'layout.garage': 'detached' }, v => v['layout.back-yard'] >= 8.5 && v['layout.parking'] === 'drive'],
      ['LR', [18, 40], { 'layout.garage': 'house' }, v => v['layout.building-width'] >= 9.6],
      ['LC', [36, 45], { 'layout.parking': 'front' }, v => v['layout.setback'] >= 14],
      ['LC', [36, 45], { 'layout.parking': 'rear' }, v => v['layout.back-yard'] >= 13],
      ['LC', [36, 45], { 'layout.parking': 'side' }, v => Math.max(v['layout.left-yard'], v['layout.right-yard']) >= 13],
      ['LR', [18, 30], { 'layout.plan': 'T' }, v => v['layout.building-depth'] >= 9],
    ];
    for (const [zone, size, given, ok] of cases) for (let seed = 1; seed < 30; seed++) {
      const v = valuesOf(lay(zone, sampleFootprint(...size), user(given), stream(seed * 13)));
      expect(v, JSON.stringify(given)).toMatchObject({ 'lot.empty': false, ...given });
      expect(ok(v as never), `${JSON.stringify(given)} ${JSON.stringify(v)}`).toBe(true);
    }
  });

  it('never cuts off a detached garage on a lot with a slanted back', () => {
    const fp: Footprint = sampleFootprint(24, 40).map(([x, z]) => [x, z < 0 ? z + (x + 12) * 0.6 : z] as P2);
    for (let seed = 1; seed < 60; seed++) for (const n of nodes(lay('LR', fp, {}, stream(seed * 7)).tree)) if (n.attrs['layout.role'] === 'garage' && n.rule === 'massing') expect(n.shape.poly).toHaveLength(4);
  });

  // The width is the lot's across the building, not along the piece of road it faces (the owner, 2026-12-29).
  const odd: Record<string, [Footprint, Context['sides'][number]['facing'][], [number, number]]> = {
    'a road that bends, faced along its short piece': [[[0, 0], [10, 0], [95, -8], [90, -110], [-2, -110]], ['street-L', 'street-L', 'neighbor', 'neighbor', 'neighbor'], [0, 95]],
    'a lot that opens out behind a narrow front': [[[-7, 0], [0, 0], [2, -70], [-65, -67]], ['street-L', 'neighbor', 'neighbor', 'open'], [-7, 0]],
  };
  for (const [name, [footprint, facings, street]] of Object.entries(odd)) it(`uses all of the lot's width: ${name}`, () => {
    let wide = 0;
    for (let seed = 1; seed < 60; seed++) {
      const r = derive('lot', { footprint, context: { sides: facings.map(facing => ({ facing, distance: 0 })), entrances: [] }, height: 200, plinth: 0, draw: false, rng: stream(seed * 77), given: { 'block.zone': 'LR', 'layout.front': 0 } }), v = valuesOf(r) as Record<string, number>;
      expect(v['lot.empty']).toBe(false);
      if (v['layout.left-yard'] + v['layout.building-width'] + v['layout.right-yard'] > 30) wide++;
      const main = [...nodes(r.tree)].find(n => n.rule === 'massing' && n.attrs['layout.role'] === 'main')!;
      for (const p of partsOf(main.shape)) expect(p.poly).toHaveLength(4);
      // its door, and any drive, come straight out to the street
      const xs = [...nodes(r.tree)].filter(n => (n.rule === 'path' || n.rule === 'drive') && Math.max(...n.shape.poly.map(p => p[1])) > -v['layout.setback'] + 0.1).map(n => n.shape.poly.map(p => p[0]));
      expect(partsOf(main.shape).flatMap(p => p.sides.flatMap(s => s.entrances)).some(e => e.main)).toBe(true);
      for (const x of xs) expect([Math.min(...x) >= street[0] - 1.3, Math.max(...x) <= street[1] + 1.3], JSON.stringify(v)).toEqual([true, true]);
    }
    expect(wide).toBeGreaterThan(50);
  });
});
