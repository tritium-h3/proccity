// The catalog lists every decision the rules make, once, and nothing they decide is wider than it says.
import { group } from '../levels/compound.js';
import type { Shape } from '../levels/types.js';
import { describe, it, expect } from 'vitest';
import { derive, nodes, Refusal } from '../levels/derive.js';
import { sampleFootprint } from '../levels/footprint.js';
import { DECISIONS, STARTS } from '../levels/library.js';
import { ZONE_CODES } from '../levels/layout.js';
import type { Candidates, Entry } from '../levels/types.js';
import { createRng } from '../pipeline/seeds.js';
import { aboutOf, LEVEL_IS } from '../editor/about.js';
import { levelOf } from '../levels/decide.js';
import { PRESETS } from '../bench/state.js';
import { allows, CATALOG } from './catalog.js';

const within = (e: Entry, c: Candidates) => ('values' in c ? c.values.every(x => allows(e, x.value)) : allows(e, c.min) && allows(e, c.max));

/** An L: a bar `length` by `depth`, and a stem `width` wide standing `out` of it to the front. */
const ellOf = (length: number, depth: number, width: number, out: number) => {
  const box = (x: number, z0: number, z1: number): Shape => ({ poly: [[0, z1], [x, z1], [x, z0], [0, z0]], low: 0, high: 9, sides: [0, 1, 2, 3].map(() => ({ facing: 'open', distance: 9, entrances: [] })) });
  return group([box(length, 0, depth), box(width, depth, depth + out)]);
};

describe('the catalog', () => {
  it('lists every decision named in the rules', () => {
    const files = import.meta.glob<string>(['../levels/*.ts', './**/*.ts', '!../**/*.test.ts', '!./testing.ts'], { query: '?raw', import: 'default', eager: true });
    const named = new Set(Object.values(files).flatMap(text => [...text.matchAll(/(?:decide|given)\((?:[^()']*, )?'([a-z][\w-]*\.[\w-]+)'/g)].map(m => m[1])));
    expect(named.size).toBeGreaterThan(35);
    expect([...named].filter(n => !CATALOG.has(n))).toEqual([]);
  });

  it('tells what each decision and each level is, for the information box', () => {
    expect([...CATALOG.values()].filter(e => !e.help).map(e => e.key)).toEqual([]);
    expect([...new Set([...CATALOG.keys()].map(levelOf))].filter(l => !LEVEL_IS[l])).toEqual([]);
    for (const e of CATALOG.values()) expect(Object.values(aboutOf(e)).every(Boolean), e.key).toBe(true);
  });

  it('is as wide as anything the structures’ rules offer', () => {
    const seen = new Set<string>(), wrong = new Set<string>(), rng = createRng(7);
    for (const start of STARTS) for (const zone of ZONE_CODES) for (let i = 0; i < 24; i++) {
      const r = start.ranges, pick = ([a, b]: readonly [number, number]) => a + (b - a) * rng() ** 2;
      const garage: Record<string, string> = start.level === 'building' && i % 6 === 0 ? { 'building.role': 'garage' } : {};
      // (few lots drawn at random are strip malls with room for pads)
      const strip: Record<string, string> = start.level === 'lot' && zone === 'MC' && i % 2 ? { 'layout.fill': 'strip' } : {};
      const fp = strip['layout.fill'] ? sampleFootprint(r.width[1], r.depth[1]) : sampleFootprint(pick(r.width), pick(r.depth));
      const row: Record<string, string> = start.level === 'lot' && zone[0] === 'H' && i % 2 ? { 'layout.party-wall': 'both' } : {};
      try {
        // (a house on an L, whose wings decide too)
        const ell = start.level === 'building' && zone === 'LR' && i % 3 === 0 ? { shape: ellOf(9 + i / 4, 7, 5 + (i % 5) / 2, 4) } : {};
        const d = derive(start.level, { ...ell, footprint: fp, context: PRESETS[i % PRESETS.length].make(fp), height: Math.round(pick(r.height) * 10) / 10, plinth: 0, given: { 'block.zone': zone, ...garage, ...row, ...strip }, rng, draw: false });
        for (const n of nodes(d.tree)) for (const x of n.decided) {
          seen.add(x.name);
          const e = CATALOG.get(x.name);
          if (!e || !within(e, x.candidates)) wrong.add(`${x.name}: ${JSON.stringify(x.candidates)}`);
        }
      } catch (e) { if (!(e instanceof Refusal)) throw e; }
    }
    expect([...wrong]).toEqual([]);
    // and it lists nothing the rules never decide (a row is the block's)
    expect(DECISIONS.map(e => e.key).filter(k => !seen.has(k) && k !== 'building.row')).toEqual([]);
  });
});
