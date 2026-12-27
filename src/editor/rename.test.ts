import { describe, expect, it } from 'vitest';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { renameFor } from './useCityEditor.js';

const strip = (id: string, x: number, route: string): RegionNode => ({
  id, name: id, kind: 'local', stage: 'blocks', attrs: { route, roadName: 'Maple Street' }, children: [],
  geometry: { type: 'slab', footprint: [[[[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]]]], height: { ref: 'ground', low: 0, high: null } },
});
const doc = (overrides: Override[]): CityDoc => ({
  format: 'proccity/1', id: 'd', name: 'd', createdAt: '', modifiedAt: '', seed: 1, site: { size: 1000 }, parameters: {}, stages: [], generatedThrough: 5, overrides,
  tree: { id: 'site', name: 'site', kind: 'site', stage: 'site', attrs: {}, geometry: { type: 'slab', footprint: [[[[0, 0], [100, 0], [100, 100], [0, 100]]]], height: { ref: 'ground', low: 0, high: null } },
    children: [strip('a', 0, 'r1'), strip('b', 20, 'r1'), strip('c', 40, 'r2')] },
});
const rename = (x: number, name: string, at: string): Override => ({ id: name, stage: 'blocks', kind: 'local', anchor: [x + 5, 5], settings: { name }, createdAt: at });

describe('renameFor', () => {
  it('finds a rename made on any strip of the same route, newest first', () => {
    const d = doc([rename(0, 'Old Name', '1'), rename(20, 'Union Avenue', '2')]);
    const [a, , c] = d.tree.children;
    expect(renameFor(d, a)?.settings.name).toBe('Union Avenue');
    expect(renameFor(d, c)).toBeUndefined();
  });
});
