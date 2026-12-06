import { describe, expect, it } from 'vitest';
import { derive, nodes } from './derive.js';
import { sampleFootprint } from './footprint.js';
import { activeParams, allParams, checkParams, defaultParams, drawParams, normalize, owner, type Param } from './params.js';
import { TEMPLATES } from './registry.js';
import type { Context } from './types.js';

const schema: Param[] = [
  { key: 'size', label: 'Size', type: 'number', min: 1, max: 9, step: 1, default: 3 },
  { key: 'roof', label: 'Roof', type: 'choice', default: 'flat', options: [
    { value: 'flat', label: 'Flat', weight: 3 },
    { value: 'gable', label: 'Gable', weight: 1, params: [
      { key: 'pitch', label: 'Pitch', type: 'number', min: 10, max: 50, step: 1, default: 30 },
      { key: 'dormer', label: 'Dormer', type: 'choice', default: 'none', options: [
        { value: 'none', label: 'None' },
        { value: 'shed', label: 'Shed', params: [{ key: 'dormerWidth', label: 'Width', type: 'number', min: 1, max: 3, step: 0.5, default: 2 }] },
      ] },
    ] },
  ] },
];
const rng = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);

describe('parameter trees', () => {
  it('holds only the parameters its choices make active, at any depth', () => {
    expect(defaultParams(schema)).toEqual({ size: 3, roof: 'flat' });
    expect(normalize(schema, { size: 5, roof: 'gable', dormer: 'shed' })).toEqual({ size: 5, roof: 'gable', pitch: 30, dormer: 'shed', dormerWidth: 2 });
    // switching back drops the alternative's parameters, keeping the rest
    expect(normalize(schema, { size: 5, roof: 'flat', pitch: 40 })).toEqual({ size: 5, roof: 'flat' });
    expect(activeParams(schema, { roof: 'gable' }).map(f => f.key)).toEqual(['size', 'roof', 'pitch', 'dormer']);
    expect(allParams(schema)).toHaveLength(5);
    expect(owner(schema, 'dormerWidth')?.alternative.value).toBe('shed');
  });

  it('refuses parameters that don\'t apply, and missing ones that do', () => {
    expect(checkParams(schema, { size: 3, roof: 'gable', pitch: 30, dormer: 'none' })).toBeNull();
    expect(checkParams(schema, { size: 3, roof: 'flat', pitch: 30 })).toMatch(/pitch doesn't apply/);
    expect(checkParams(schema, { size: 3, roof: 'gable', dormer: 'none' })).toMatch(/missing parameter pitch/);
    expect(checkParams(schema, { size: 3, roof: 'gable', pitch: 30, dormer: 'none', turrets: 2 })).toMatch(/unknown parameter/);
  });

  it('draws by the weights, and can draw one choice keeping the rest', () => {
    const r = rng(7), roofs = Array.from({ length: 4000 }, () => drawParams(schema, r).roof);
    expect(roofs.filter(x => x === 'flat').length / 4000).toBeCloseTo(0.75, 1);
    const base = { size: 7, roof: 'flat' };
    for (let i = 0; i < 50; i++) {
      const p = drawParams(schema, r, base, new Set(['roof']));
      expect(p.size).toBe(7);
      expect(checkParams(schema, p)).toBeNull();
    }
  });
});

describe('templates\' parameters and rules', () => {
  it.each(TEMPLATES.map(t => [t.id, t] as const))('%s: keys are unique, and every chosen rule exists', (_id, t) => {
    const keys = allParams(t.params).map(f => f.key);
    expect(new Set(keys).size).toBe(keys.length);
    for (const r of Object.values(t.rules)) if (typeof r !== 'function') {
      const f = allParams(t.params).find(x => x.key === r.choose);
      expect(f?.type).toBe('choice');
      if (f?.type === 'choice') for (const o of f.options) expect(t.rules[o.value], o.value).toBeDefined();
    }
  });

  it('a choice hands its shape on to the chosen rule, and attributes pass down', () => {
    const t = TEMPLATES.find(x => x.id === 'house')!, fp = sampleFootprint(12, 9);
    const context: Context = { sides: fp.map(() => ({ facing: 'open', distance: 10 })), entrances: [] };
    for (const roof of ['gable', 'hip', 'mansard']) {
      const { tree } = derive(t, { footprint: fp, context, params: normalize(t.params, { roof }), plinth: 0 });
      const space = [...nodes(tree)].find(n => n.rule === 'roof')!;
      expect(space.children.map(c => c.rule)).toEqual([roof]);
      expect(space.children[0].shape).toBe(space.shape);
      expect(space.attrs.wallLine).toHaveLength(4); // one a side, set by the house
      expect(space.children[0].attrs).toEqual({}); // inherited, not set again
    }
  });
});
