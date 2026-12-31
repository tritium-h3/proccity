import { describe, it, expect } from 'vitest';
import { createCityDoc } from './create.js';
import { CityDocError, isCurrent, parseCityDoc } from './validate.js';

const doc = () =>
  createCityDoc({
    name: 'Test',
    stages: [{ id: 'debug-grid' }], parameters: { cells: 6 },
    seed: 42,
    now: '2026-11-20T00:00:00.000Z',
    id: 'city-1',
  });

describe('parseCityDoc', () => {
  it('round-trips a created document through JSON', () => {
    const d = doc();
    expect(parseCityDoc(JSON.parse(JSON.stringify(d)))).toEqual(d);
  });

  it('rejects another format version, naming the format', () => {
    expect(() => parseCityDoc({ ...doc(), format: 'proccity/0' })).toThrow(CityDocError);
    expect(() => parseCityDoc({ ...doc(), format: 'proccity/0' })).toThrow(/format/);
  });

  it('rejects non-objects and missing trees', () => {
    expect(() => parseCityDoc('nope')).toThrow(CityDocError);
    expect(() => parseCityDoc(null)).toThrow(CityDocError);
    const { tree: _tree, ...noTree } = doc();
    expect(() => parseCityDoc(noTree)).toThrow(CityDocError);
  });

  it('rejects unknown geometry kinds, naming the path', () => {
    const d = doc();
    (d.tree.geometry as unknown as { type: string }).type = 'box';
    expect(() => parseCityDoc(d)).toThrow(/tree\.geometry/);
  });
});

describe('createCityDoc', () => {
  it('starts ungenerated with a 10 km open site', () => {
    const d = doc();
    expect(d.format).toBe('proccity/1');
    expect(d.generatedThrough).toBe(-1);
    expect(d.site.size).toBe(10000);
    expect(d.stages).toEqual([{ id: 'debug-grid', seedOffset: 0 }]);
    expect(d.parameters).toEqual({ cells: 6 });
    expect(d.tree.geometry.height).toEqual({ ref: 'ground', low: 0, high: null });
  });
});


describe('parseCityDoc ground surfaces', () => {
  it('accepts a valid ground surface', () => {
    const d = doc();
    d.tree.data = { ground: { points: [[0, 0, 1], [1, 0, 2], [0, 1, 3]], triangles: [[0, 1, 2]] } };
    expect(parseCityDoc(JSON.parse(JSON.stringify(d))).tree.data?.ground?.triangles).toHaveLength(1);
  });
  it('rejects a triangle index out of range', () => {
    const d = doc();
    d.tree.data = { ground: { points: [[0, 0, 1]], triangles: [[0, 1, 2]] } };
    expect(() => parseCityDoc(d)).toThrow(/ground/);
  });
});

describe('parseCityDoc roads', () => {
  it('accepts road centrelines', () => {
    const d = doc();
    d.tree.data = { roads: [{ id: 'r0', points: [[0, 0], [10, 5]], exit: false }] };
    expect(parseCityDoc(JSON.parse(JSON.stringify(d))).tree.data?.roads).toHaveLength(1);
  });
  it('rejects a malformed road', () => {
    const d = doc();
    (d.tree as unknown as { data: unknown }).data = { roads: [{ id: 1 }] };
    expect(() => parseCityDoc(d)).toThrow(/roads/);
  });
});

describe('isCurrent', () => {
  it('takes only a city with these stages, generated through one of them', () => {
    const now = [{ id: 'debug-grid' }];
    expect(isCurrent(doc(), now)).toBe(true);
    expect(isCurrent(doc(), [...now, { id: 'later' }])).toBe(false);
    expect(isCurrent({ ...doc(), stages: [{ id: 'retired', seedOffset: 0 }] }, now)).toBe(false);
    expect(isCurrent({ ...doc(), generatedThrough: 1 }, now)).toBe(false);
    expect(isCurrent({ ...doc(), parameters: undefined } as never, now)).toBe(false);
  });
});
