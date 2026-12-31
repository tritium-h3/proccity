// Values set anywhere (one-grammar spec, step 2): a setting set on a piece holds for every piece below
// it, over the site's; it regenerates from the stage that uses it; one that doesn't fit is dropped.
import { first } from './run.js';
import { describe, it, expect } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { childId, walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { split } from '../grammar/split.testing.js';
import { settingsAt } from '../stages/settings.js';
import type { Stage } from '../stages/types.js';
import { settable, settableOn } from '../stages/values.js';
import { runBetween, editStateOf } from '../editor/history.js';
import { generate } from './generate.js';

const NAMES = { limit: 'block.height-limit' } as const;

const districts: Stage = {
  id: 'fake-districts', title: 'Districts', settings: [],
  run({ leaves }) {
    const children = new Map<string, RegionNode[]>();
    for (const site of leaves.filter(l => l.kind === 'site'))
      children.set(site.id, split(site.geometry, 'x', ['1r', '1r']).map((geometry, i) => ({
        id: childId(site.id, `district:${i}`), name: `district:${i}`, kind: 'district', stage: 'fake-districts', geometry, attrs: {}, children: [],
      })));
    return { children };
  },
};
const blocks: Stage = {
  id: 'fake-blocks', title: 'Blocks',
  settings: [{ key: NAMES.limit, label: 'Height limit', type: 'number', min: 0, max: 200, step: 5, default: 60, unit: 'm' }],
  decisions: [{ key: 'block.use', label: 'Use', type: 'choice', options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }] }],
  run({ leaves, settings, attr, kernel }) {
    const children = new Map<string, RegionNode[]>();
    for (const d of leaves.filter(l => l.kind === 'district')) {
      const own = settingsAt(k => attr(d, k), NAMES, { limit: settings[NAMES.limit] as number });
      // The first district's blocks may be either use, the second's only b.
      const uses = d.name === 'district:0' ? [{ value: 'a' }, { value: 'b' }] : [{ value: 'b' }];
      children.set(d.id, split(d.geometry, 'z', ['1r', '1r']).map((geometry, i) => {
        const id = childId(d.id, `block:${i}`);
        const use = kernel!.decide({ id, kind: 'block', parent: d, footprint: geometry.footprint }, 'block.use', { values: uses });
        return { id, name: `block:${i}`, kind: 'block', stage: 'fake-blocks', geometry, attrs: { limit: own.limit, 'block.use': use }, children: [] };
      }));
    }
    return { children };
  },
};
const STAGES = [districts, blocks];

const doc = (overrides: Override[] = []): CityDoc => ({
  ...createCityDoc({
    name: 'T', seed: 1, now: '2026-12-13T00:00:00.000Z', id: 'c',
    stages: STAGES,
  }),
  generatedThrough: 1, overrides,
});
const onDistrict = (x: number, value: unknown): Override => ({
  id: `v${x}`, stage: 'fake-districts', kind: 'district', anchor: [x, 0],
  settings: { [NAMES.limit]: value as number }, createdAt: '2026-12-13T01:00:00.000Z',
});
const uses = (tree: RegionNode) => {
  const out: Record<string, unknown> = {};
  walk(tree, n => { if (n.kind === 'block') out[n.id] = n.attrs['block.use']; });
  return out;
};
const limits = (tree: RegionNode) => {
  const out: Record<string, unknown> = {};
  walk(tree, n => { if (n.kind === 'block') out[n.id] = n.attrs.limit; });
  return out;
};

const from = (...x: Parameters<typeof runBetween>) => first(runBetween(...x));
describe('values set anywhere', () => {
  it('settable: at or above the level that uses it, never the site (the panel)', () => {
    const f = blocks.settings[0];
    expect(settableOn(f, 'district')).toBe(true);
    expect(settableOn(f, 'block')).toBe(true);
    expect(settableOn(f, 'lot')).toBe(false);
    expect(settableOn(f, 'site')).toBe(false);
    expect(settableOn(f, 'strip')).toBe(false);
    expect(settableOn({ ...f, setAt: 'site' }, 'district')).toBe(false);
    expect(settable(STAGES, 'district').map(x => x.field.key)).toEqual([NAMES.limit, 'block.use']);
  });

  it('a value set on a district holds for its blocks, the others keep the site’s', () => {
    const r = generate({ doc: doc([onDistrict(-500, 120)]), fromStage: 0, stages: STAGES });
    expect(r.dropped).toEqual([]);
    const l = limits(r.tree);
    expect(Object.values(l).sort()).toEqual([120, 120, 60, 60]);
    expect(l['site/district:0/block:0']).toBe(120);
  });

  it('lands the layer of an earlier stage when regenerating from a later one', () => {
    const d = doc([onDistrict(-500, 120)]);
    const first = generate({ doc: d, fromStage: 0, stages: STAGES });
    const again = generate({ doc: { ...d, tree: first.tree }, fromStage: 1, stages: STAGES });
    expect(limits(again.tree)).toEqual(limits(first.tree));
  });

  it('is never written into the piece’s attributes', () => {
    const r = generate({ doc: doc([onDistrict(-500, 120)]), fromStage: 0, stages: STAGES });
    walk(r.tree, n => { if (n.kind === 'district') expect(n.attrs[NAMES.limit]).toBeUndefined(); });
  });

  it('drops a value out of range, or on a piece below its level', () => {
    const bad = generate({ doc: doc([onDistrict(-500, 900)]), fromStage: 0, stages: STAGES });
    expect(bad.dropped.map(x => x.reason)).toEqual(['invalid-setting']);
    expect(Object.values(limits(bad.tree))).toEqual([60, 60, 60, 60]);
  });

  it('regenerates from the stage that uses it, not the stage of the piece it is on', () => {
    const a = editStateOf(doc()), b = editStateOf(doc([onDistrict(-500, 120)]));
    expect(from(a, b, STAGES)).toBe(1);
  });

  it('a decision set on a district holds on its blocks', () => {
    const o = { ...onDistrict(-500, 0), settings: { 'block.use': 'a' } };
    const r = generate({ doc: doc([o]), fromStage: 0, stages: STAGES });
    expect(r.dropped).toEqual([]);
    expect(uses(r.tree)).toMatchObject({ 'site/district:0/block:0': 'a', 'site/district:0/block:1': 'a', 'site/district:1/block:0': 'b' });
    expect(from(editStateOf(doc()), editStateOf(doc([o])), STAGES)).toBe(1);
  });

  it('removes a decision that holds nowhere, and says so', () => {
    const o = { ...onDistrict(500, 0), settings: { 'block.use': 'a' } };
    const r = generate({ doc: doc([o]), fromStage: 0, stages: STAGES });
    expect(r.dropped.map(d => [d.reason, d.detail])).toEqual([['nowhere', '(here: b)']]);
    expect(r.overrides).toEqual([]);
    expect(Object.values(uses(r.tree))).not.toContain(undefined);
  });

  it('a parameter reaches every piece, says where it doesn’t hold, and stays', () => {
    const d = { ...doc(), parameters: { 'block.use': 'a' } };
    const r = generate({ doc: d, fromStage: 0, stages: STAGES });
    expect(r.dropped.map(x => [x.override.kind, x.reason, x.detail])).toEqual([['city', 'not-held', 'on 2 of 4 blocks (here: b)']]);
    expect(r.parameters).toEqual({ 'block.use': 'a' });
    expect(Object.values(uses(r.tree)).filter(u => u === 'a')).toHaveLength(2);
  });

  it('a district’s value overrides the parameters’, and a limit leaves a choice', () => {
    const o = { ...onDistrict(-500, 0), settings: { 'block.use': ['a', 'b'] } };
    const r = generate({ doc: { ...doc([o]), parameters: { 'block.use': 'b' } }, fromStage: 0, stages: STAGES });
    expect(r.dropped).toEqual([]);
    for (const [id, u] of Object.entries(uses(r.tree))) if (id.startsWith('site/district:1')) expect(u).toBe('b');
    const range = generate({ doc: doc([{ ...onDistrict(-500, 0), settings: { [NAMES.limit]: { min: 100, max: 120 } } }]), fromStage: 0, stages: STAGES });
    const l = limits(range.tree)['site/district:0/block:0'] as number;
    expect(l).toBeGreaterThanOrEqual(100); expect(l).toBeLessThanOrEqual(120);
  });

  it('drops a decision set on a piece that can’t take it, with why', () => {
    const o: Override = { id: 'b1', stage: 'fake-blocks', kind: 'block', anchor: [500, -500], settings: { 'block.use': 'a' }, createdAt: '2026-12-13T02:00:00.000Z' };
    const r = generate({ doc: doc([o]), fromStage: 0, stages: STAGES });
    expect(r.dropped.map(d => [d.reason, d.detail])).toEqual([['invalid-setting', 'block.use: a (here: b)']]);
    expect(r.overrides).toEqual([]);
    const ok = generate({ doc: doc([{ ...o, anchor: [-500, -500] }]), fromStage: 0, stages: STAGES });
    expect(ok.dropped).toEqual([]);
    expect(Object.values(uses(ok.tree)).filter(u => u === 'a').length).toBeGreaterThanOrEqual(1);
  });
});
