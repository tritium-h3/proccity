import { describe, expect, it } from 'vitest';
import type { MultiPolygon, RegionNode } from '../../doc/types.js';
import { locator, placeLine } from './locate.js';

const rect = (x0: number, z0: number, x1: number, z1: number): MultiPolygon => [[[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]]];
const node = (id: string, kind: string, fp: MultiPolygon, attrs: RegionNode['attrs'], children: RegionNode[] = []): RegionNode =>
  ({ id, name: id, kind, stage: kind, attrs, children, geometry: { type: 'slab', footprint: fp, height: { ref: 'ground', low: 0, high: null } } });
const tree = node('site', 'site', rect(-500, -500, 500, 500), {}, [
  node('d', 'district', rect(-500, -500, 500, 500), { districtName: 'Riverside' }, [
    node('road', 'local', rect(0, 0, 400, 10), { route: 'r', roadName: 'Maple Street' }),
    node('lot1', 'lot', rect(0, 10, 30, 40), { address: '101 Maple Street' }),
    node('lot2', 'lot', rect(300, 10, 330, 40), { address: '131 Maple Street' }),
    node('lot3', 'lot', rect(40, 10, 70, 40), { address: '7 Elm Street' }),
  ]),
]);
const names = { city: 'Ashford', region: (n: RegionNode) => n.attrs.districtName as string, route: () => 'Maple Street', address: (a: string) => a };

describe('locator', () => {
  const at = locator(tree, names);
  it('gives the nearest lot on the road underfoot, the district and the city', () => {
    expect(at([10, 5])).toEqual({ street: '101 Maple Street', district: 'Riverside', city: 'Ashford' });
    expect(at([310, 5]).street).toBe('131 Maple Street');
    // Elm Street's lot is nearer, but it isn't on this road.
    expect(at([55, 5]).street).toBe('101 Maple Street');
  });
  it('falls back to the road name where no lot on it is in reach', () => {
    const far = locator(node('site', 'site', rect(-500, -500, 500, 500), {}, [node('road', 'local', rect(0, 0, 400, 10), { route: 'r', roadName: 'Maple Street' })]), names);
    expect(far([200, 5]).street).toBe('Maple Street');
  });
  it('writes the place as one address line', () => {
    expect(placeLine(at([10, 5]))).toBe('101 Maple Street, Riverside, Ashford');
  });
});
