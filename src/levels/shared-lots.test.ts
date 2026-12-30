// Lots several buildings may share (2026-12-30-shared-lots-design.md): two sums and two products, whichever parts are declared.

import { describe, expect, it } from 'vitest';
import { derive, nodes, type DerivationNode } from './derive.js';
import { sampleFootprint } from './footprint.js';
import { area, partsOf } from './shape.js';
import type { Context, Decisions, Footprint, Given } from './types.js';

const stream = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
const user = (o: Record<string, unknown>): Given => Object.fromEntries(Object.entries(o).map(([k, value], i) => [k, [{ value, by: 'user', id: k, depth: i } as never]]));
const context: Context = { sides: (['street-L', 'neighbor', 'neighbor', 'neighbor'] as const).map(facing => ({ facing, distance: 0 })), entrances: [] };
const ZONES = ['MR', 'MCR', 'MC', 'MO'];
const lay = (zone: string, fp: Footprint, o: Record<string, unknown> = {}, seed?: number, decisions?: Decisions) => {
  const r = derive('lot', { footprint: fp, context, height: 200, plinth: 0, draw: false, rng: seed === undefined ? undefined : stream(seed * 97), decisions, given: { 'block.zone': zone, ...user(o) } });
  const v: Record<string, any> = {};
  for (const n of nodes(r.tree)) for (const d of n.decided) v[d.name] ??= d.value;
  const mains = [...nodes(r.tree)].filter(n => n.rule === 'massing');
  return { v, mains, decisions: r.decisions, built: mains.reduce((t, n) => t + size(n), 0) };
};
const size = (n: DerivationNode) => partsOf(n.shape).reduce((t, p) => t + Math.abs(area(p.poly)), 0);
/** a building's extent across the lot and back from the street */
const box = (n: DerivationNode, h: number) => { const ps = partsOf(n.shape).flatMap(p => p.poly), us = ps.map(p => p[0]), ts = ps.map(p => h / 2 - p[1]); return { u0: Math.min(...us), u1: Math.max(...us), t0: Math.min(...ts), t1: Math.max(...ts) }; };
const SIZES: [number, number][] = [[90, 80], [160, 70], [75, 75], [60, 100]];

describe('a lot several buildings may share', () => {
  it('adds up, and is what its decisions say', () => {
    for (const zone of ZONES) for (const [w, h] of SIZES) for (let seed = 1; seed < 30; seed++) {
      const { v, mains, built, decisions } = lay(zone, sampleFootprint(w, h), {}, seed), name = `${zone} ${w}×${h} ${seed} ${v['layout.fill']}`;
      expect(v['lot.empty'], name).toBe(false);
      expect(mains.length, name).toBe(v['layout.building-count']);
      expect(v['layout.coverage'], name).toBeCloseTo(built / (w * h), 2);
      const pads = v['layout.fill'] === 'strip' ? v['layout.building-count'] - 1 : 0, bs = mains.map(n => box(n, h)).filter(b => !pads || Math.abs(b.u1 - b.u0 - 14) > 0.01), wide = v['layout.building-width'], deep = v['layout.building-depth'], g = v['layout.building-spacing'] ?? 0;
      const cols = new Set(bs.map(b => b.u0.toFixed(2))).size, rows = new Set(bs.map(b => b.t0.toFixed(2))).size;
      for (const b of bs) { expect(b.u1 - b.u0, name).toBeCloseTo(wide, 2); expect(b.t1 - b.t0, name).toBeCloseTo(deep + (v['layout.courtyard-depth'] ?? 0), 2); }
      expect(v['layout.left-yard'] + cols * wide + (cols - 1) * g + v['layout.right-yard'], name).toBeCloseTo(w, 1);
      expect(v['layout.setback'] + rows * deep + (rows - 1) * g + (v['layout.courtyard-depth'] ?? 0) + v['layout.back-yard'], name).toBeCloseTo(h, 1);
      expect(Math.min(...bs.map(b => b.t0)), name).toBeCloseTo(v['layout.setback'], 2);
      expect(lay(zone, sampleFootprint(w, h), {}, undefined, decisions).v, name).toEqual(v);
    }
  });

  const missesOf = (tries: Record<string, unknown>[], zones = ZONES) => {
    const missed: string[] = [];
    for (const t of tries) for (const zone of zones) for (let seed = 1; seed < 15; seed++) {
      const { v } = lay(zone, sampleFootprint(120, 90), t, seed);
      for (const [k, d] of Object.entries(t) as [string, any][]) {
        const ok = typeof d === 'object' ? v[k] >= d.min - 0.012 && v[k] <= d.max + 0.012 : typeof d === 'number' ? Math.abs(v[k] - d) < 0.012 : v[k] === d;
        if (v['lot.empty'] || !ok) missed.push(`${zone} ${seed} ${JSON.stringify(t)} ${k}=${v[k]} ${v['layout.fill']} ${v['layout.parking']}`);
      }
    }
    return missed;
  };
  it('holds whatever’s declared of it, in every zone: the scheme is one that can', () => {
    expect(missesOf([
      ...[1, 2, 3, 4, 6].map(n => ({ 'layout.building-count': n })), { 'layout.courtyard-depth': 20 }, { 'layout.building-count': { min: 2, max: 4 } },
      { 'layout.coverage': 0.2 }, { 'layout.coverage': 0.4 }, { 'layout.coverage': { min: 0.3, max: 0.5 } }, { 'layout.floor-area-ratio': 0.6 }, { 'layout.floor-area-ratio': { min: 0.8, max: 1.2 } },
      { 'layout.building-count': 4, 'layout.coverage': 0.3 }, { 'layout.building-count': 4, 'layout.building-width': 30, 'layout.building-depth': 16 }, { 'layout.fill': 'campus', 'layout.floor-area-ratio': 1 },
      { 'layout.fill': 'perimeter', 'layout.coverage': 0.4 }, { 'layout.fill': 'bars', 'layout.building-spacing': 20, 'layout.building-count': 3 }, { 'layout.setback': 6, 'layout.back-yard': 8 }, { 'layout.setback': 6, 'layout.back-yard': 8, 'layout.building-count': 4 },
    ])).toEqual([]);
  });
  it('says how far apart without asking for several', () => {
    const fills = new Set<string>();
    for (let seed = 1; seed < 30; seed++) { const { v } = lay('MR', sampleFootprint(120, 90), { 'layout.building-spacing': 25 }, seed); fills.add(v['layout.fill']); if (v['layout.building-spacing'] !== undefined) expect(v['layout.building-spacing']).toBe(25); }
    expect([...fills].sort()).toEqual(expect.arrayContaining(['bars', 'campus', 'perimeter']));
  });
});
