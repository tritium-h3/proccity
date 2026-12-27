import { describe, expect, it } from 'vitest';
import type { CityDoc, MultiPolygon, Override, RegionNode } from '../doc/types.js';
import { displayNames } from './display.js';

const sq = (x: number, z: number, s: number): MultiPolygon => [[[[x, z], [x + s, z], [x + s, z + s], [x, z + s]]]];
const node = (id: string, kind: string, stage: string, fp: MultiPolygon, attrs: RegionNode['attrs']): RegionNode =>
  ({ id, name: id, kind, stage, attrs, children: [], geometry: { type: 'slab', footprint: fp, height: { ref: 'ground', low: 0, high: null } } });
const doc = (overrides: Override[]): CityDoc => ({
  format: 'proccity/1', id: 'd', name: 'Ashford', createdAt: '', modifiedAt: '', seed: 1, site: { size: 1000 }, parameters: {}, stages: [], generatedThrough: 5, overrides,
  tree: {
    ...node('site', 'site', 'site', sq(0, 0, 100), {}),
    data: { streets: [{ id: 's1', route: 's1', category: 'L', width: 8, name: 'Maple Street', points: [[0, 5], [50, 5]] }] },
    children: [
      node('d', 'district', 'districts', sq(0, 50, 50), { districtName: 'Riverside' }),
      node('a', 'local', 'blocks', sq(0, 0, 10), { route: 's1', roadName: 'Maple Street' }),
      node('b', 'local', 'blocks', sq(20, 0, 10), { route: 's1', roadName: 'Maple Street' }),
    ],
  },
});
const rename = (kind: string, stage: string, at: [number, number], name: string, createdAt = '1'): Override =>
  ({ id: name, stage, kind, anchor: at, settings: { name }, createdAt });

describe('displayNames', () => {
  it('shows generated names when nothing is renamed', () => {
    const d = doc([]), n = displayNames(d);
    expect(n.city).toBe('Ashford');
    expect(n.region(d.tree.children[0])).toBe('Riverside');
    expect(n.route('s1')).toBe('Maple Street');
    expect(n.address('12 Maple Street')).toBe('12 Maple Street');
  });
  it('applies renames: the newest rename on any strip names the route, and addresses follow it', () => {
    const d = doc([rename('local', 'blocks', [5, 5], 'Old Road', '1'), rename('local', 'blocks', [25, 5], 'Union Avenue', '2'),
      rename('district', 'districts', [10, 60], 'Old Town')]);
    const n = displayNames(d);
    expect(n.route('s1')).toBe('Union Avenue');
    expect(n.address('12 Maple Street')).toBe('12 Union Avenue');
    expect(n.region(d.tree.children[0])).toBe('Old Town');
  });
  it('leaves an address on an unknown road alone', () => {
    expect(displayNames(doc([])).address('3 Nowhere Lane')).toBe('3 Nowhere Lane');
  });
});
