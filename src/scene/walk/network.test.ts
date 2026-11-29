import { describe, expect, it } from 'vitest';
import type { MultiPolygon, Point2, RegionNode } from '../../doc/types.js';
import { RoadNetwork, roadFootprints } from './network.js';

const rect = (x0: number, z0: number, x1: number, z1: number): MultiPolygon => [[[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]]];
// An L: a road along x (0..100, z 0..10) meeting a road along z (x 90..100, z 10..100).
const L = new RoadNetwork([rect(0, 0, 100, 10), rect(90, 10, 100, 100)]);

const walkTo = (net: RoadNetwork, from: Point2, by: Point2, steps: number) => {
  let p = from;
  for (let i = 0; i < steps; i++) p = net.move(p, [p[0] + by[0], p[1] + by[1]]);
  return p;
};

describe('RoadNetwork', () => {
  it('walks along one road and turns into the other at the junction', () => {
    let p = walkTo(L, [5, 5], [1, 0], 90);
    expect(p[0]).toBeCloseTo(95);
    p = walkTo(L, p, [0, 1], 80);
    expect(p[1]).toBeCloseTo(85);
    expect(L.contains(p)).toBe(true);
  });
  it('slides along a wall when walking into it at an angle', () => {
    const p = walkTo(L, [20, 5], [1, -1], 20);
    expect(p[0]).toBeGreaterThan(35);
    expect(p[1]).toBeGreaterThanOrEqual(0);
    expect(p[1]).toBeLessThan(1);
    expect(L.contains(p)).toBe(true);
  });
  it('stays put walking straight into a wall', () => {
    const p = walkTo(L, [20, 5], [0, -1], 20);
    expect(p[0]).toBeCloseTo(20);
    expect(L.contains(p)).toBe(true);
    expect(p[1]).toBeLessThan(1);
  });
  it('crosses a bridge between two roads', () => {
    const net = new RoadNetwork([rect(0, 0, 50, 10), rect(50, 0, 80, 10), rect(80, 0, 130, 10)]);
    expect(walkTo(net, [5, 5], [2, 0], 60)[0]).toBeCloseTo(125);
  });
  it('splits a long move so it cannot jump a gap', () => {
    const net = new RoadNetwork([rect(0, 0, 10, 10), rect(20, 0, 30, 10)]);
    const p = net.move([5, 5], [25, 5]);
    expect(p[0]).toBeLessThanOrEqual(10);
  });
  it('walks on along a slanted road from where it was dropped on its edge', () => {
    // A road running at 30° (an exact edge is no help: dropping lands on the edge itself).
    const c = Math.cos(Math.PI / 6), sn = Math.sin(Math.PI / 6);
    const at = (u: number, v: number): Point2 => [u * c - v * sn, u * sn + v * c];
    const net = new RoadNetwork([[[[at(0, 0), at(200, 0), at(200, 12), at(0, 12)]]]]);
    const start = net.nearest(at(50, -30));
    const end = walkTo(net, start, [c * 0.5, sn * 0.5], 100);
    expect(Math.hypot(end[0] - start[0], end[1] - start[1])).toBeGreaterThan(45);
  });
  it('measures the room ahead', () => {
    // yaw −π/2 faces +x (forward is (−sin yaw, −cos yaw)).
    expect(L.room([5, 5], -Math.PI / 2, 200)).toBeGreaterThan(89);
    expect(L.room([5, 5], Math.PI / 2, 200)).toBeLessThan(5.1);
  });
  it('finds the nearest road point from off the network', () => {
    const p = L.nearest([50, 40]);
    expect(L.contains(p)).toBe(true);
    expect(Math.abs(p[1] - 10)).toBeLessThan(0.3);
  });
});

describe('roadFootprints', () => {
  it('takes only road kinds', () => {
    const node = (id: string, kind: string, children: RegionNode[] = []): RegionNode =>
      ({ id, kind, stage: 's', geometry: { footprint: rect(0, 0, 1, 1), height: { low: 0, high: null } }, attrs: {}, children }) as RegionNode;
    const tree = node('site', 'site', [node('a', 'arterial'), node('b', 'bridge'), node('c', 'collector'), node('l', 'local'), node('k', 'block'), node('o', 'lot')]);
    expect(roadFootprints(tree)).toHaveLength(4);
  });
});
