// A sub-district's rule sees only what it's handed, and what it made is found again in the tree.
import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { walk } from '../../doc/tree.js';
import type { Point2 } from '../../doc/types.js';
import { rect } from '../../grammar/polygon.js';
import { generate } from '../../pipeline/generate.js';
import { project } from '../arterials/loops.js';
import { STAGES } from '../index.js';
import { defaultsFor, settingsFrom } from '../settings.js';
import type { BlockSettings } from './divide.js';
import { nearStretches } from './roads.js';
import { BLOCKS_NAMES } from './settings.js';
import { blocks } from './stage.js';
import { subdistrict } from './subdistrict.js';

describe('a sub-district’s rule', { timeout: 60_000 }, () => {
  it('is found again in the tree as it was made, over a save', () => {
    const at = STAGES.findIndex(s => s.id === 'blocks'), doc = { ...createCityDoc({ name: 'd', seed: 2, now: 'n', id: 'o', size: 5000, stages: STAGES }), generatedThrough: at }, made = new Map<string, unknown>();
    const stages = STAGES.map((s, i) => (i !== at ? s : { ...s, run: (input: Parameters<NonNullable<typeof s.run>>[0]) => { for (const [id, p] of input.parts!) made.set(id, structuredClone(p.made)); return s.run!(input); } }));
    const { tree } = generate({ doc, fromStage: 0, stages }), found = subdistrict.made(JSON.parse(JSON.stringify(tree)));
    let subs = 0;
    walk(tree, n => { if (n.kind === 'subdistrict' && n.attrs['subdistrict.step'] !== 0) subs++; });
    expect([made.size, found.size]).toEqual([subs, subs]);
    for (const [id, m] of found) {
      // (a street carried on across a road goes by the first of them, whatever it was called while cutting)
      const by = new Map<unknown, number>(), named = (c: typeof m) => ({ ...c, streets: c.streets.map((s, i) => { if (s.route !== undefined && !by.has(s.route)) by.set(s.route, i); return { ...s, route: s.route === undefined ? null : by.get(s.route) }; }) });
      const f = named(m); by.clear();
      expect(f, id).toEqual(JSON.parse(JSON.stringify(named(made.get(id) as typeof m))));
    }
  });

  it('is handed the stretches of road beside it, and nothing of those farther off', () => {
    const line = (...points: Point2[]) => ({ points, category: 'A' as const, half: 12 }), fp = rect(0, 0, 400, 400);
    const along: Point2[] = [[-3000, -12], [-200, -12], [200, -12], [600, -12], [3000, -12], [3000, 412], [600, 412], [200, 412], [-200, 412]];
    expect(nearStretches([line(...along), line([0, -100], [400, -100])], fp).map(r => r.points)).toEqual([[[-200, -12], [200, -12], [600, -12]], [[600, 412], [200, 412], [-200, 412]]]);
  });

  it('carries its streets on over a road’s leftover land, to the roadway', () => {
    const settings = settingsFrom(defaultsFor([...blocks.settings, ...blocks.uses!]), BLOCKS_NAMES) as unknown as BlockSettings;
    // roads close by on three sides, and one 40 m off along the top
    const line = (category: 'A' | 'C', ...points: Point2[]) => ({ points, category, half: category === 'A' ? 12.5 : 9 }), top = line('C', [-50, 449], [650, 449]);
    const roads = [line('C', [-9, -9], [-9, 449]), line('C', [-9, -9], [609, -9]), line('C', [609, -9], [609, 449]), top];
    const slope = { x: -500, z: -500, cell: 100, from: [0, 0] as [number, number], size: [20, 20] as [number, number], heights: new Array(400).fill(0) };
    const { streets } = subdistrict.make({ footprint: rect(0, 0, 600, 400), type: 'urban', step: 6, settings, lots: { frontage: 1, depth: 1 }, roads, open: [], verge: [[[600, 400], [0, 400]]], offers: [], slope });
    const up = streets.flatMap(st => [st.points[0], st.points.at(-1)!]).filter(p => p[1] > 399);
    expect(up.length).toBeGreaterThan(0);
    for (const p of up) expect(Math.abs(project(top.points, p).d - 9)).toBeLessThan(1.5);
  });
});
