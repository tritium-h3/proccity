// What stands in a back yard has its room there (2026-12-30-shared-lots-design.md): declared, it's never lost to what's drawn.

import { describe, expect, it } from 'vitest';
import { derive, nodes } from './derive.js';
import { sampleFootprint } from './footprint.js';
import { groundOf } from './layout.js';
import { area } from './shape.js';
import type { Context, Given } from './types.js';

const stream = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
const user = (o: Record<string, unknown>): Given => Object.fromEntries(Object.entries(o).map(([k, value], i) => [k, [{ value, by: 'user', id: k, depth: i } as never]]));
/** backing onto open land, so a rear path may lead out */
const context: Context = { sides: (['street-L', 'neighbor', 'open', 'neighbor'] as const).map(facing => ({ facing, distance: 0 })), entrances: [] };
const lay = (zone: string, [w, h]: [number, number], o: Record<string, unknown>, seed: number) => {
  const r = derive('lot', { footprint: sampleFootprint(w, h), context, height: 200, plinth: 0, draw: false, rng: stream(seed * 53), given: { 'block.zone': zone, ...user(o) } }), v: Record<string, any> = {};
  for (const n of nodes(r.tree)) for (const d of n.decided) v[d.name] ??= d.value;
  return { v, gardens: groundOf(r.tree).filter(g => g.level === 'garden').map(g => Math.abs(area(g.poly))) };
};

describe('a back yard', () => {
  const LOTS: [string, [number, number]][] = [['LR', [24, 40]], ['LR', [16, 30]], ['LR', [30, 16]], ['HR', [14, 28]], ['HCR', [16, 30]]];
  it('has room for what’s declared to stand in it', () => {
    const missed: string[] = [];
    const tries: Record<string, unknown>[] = [{ 'layout.garden': 'back' }, { 'layout.garden': 'by-house' }, { 'layout.garden': 'back', 'layout.garden-size': 8 }, { 'layout.garden': ['by-house', 'back'] }, { 'layout.garden': 'by-house', 'layout.rear-path': true }];
    for (const t of tries) for (const [zone, size] of LOTS) for (let seed = 1; seed < 25; seed++) {
      if (size[1] < 17 && t['layout.garden-size']) continue; // no room for it: below
      const { v, gardens } = lay(zone, size, t, seed);
      const held = Object.entries(t).every(([k, d]) => (Array.isArray(d) ? d.includes(v[k]) : v[k] === d));
      if (v['lot.empty'] || !held || gardens.length !== 1 || (t['layout.garden-size'] && Math.abs(gardens[0] - 64) > 0.5)) missed.push(`${zone} ${size} ${seed} ${JSON.stringify(t)} ${v['layout.garden']} ${gardens}`);
    }
    expect(missed).toEqual([]);
  });
  it('is refused where the lot has no room for it behind the least of buildings', () => {
    for (let seed = 1; seed < 10; seed++) expect(lay('LR', [30, 16], { 'layout.garden': 'back', 'layout.garden-size': 8 }, seed).v['lot.empty']).toBe(true);
  });
  it('says how large a garden is without asking for one', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 60; seed++) { const { v } = lay('LR', [24, 40], { 'layout.garden-size': 8 }, seed); seen.add(v['layout.garden']); if (v['layout.garden-size'] !== undefined) expect(v['layout.garden-size']).toBe(8); }
    expect([...seen].sort()).toEqual(['back', 'by-house', 'no']);
  });
});
