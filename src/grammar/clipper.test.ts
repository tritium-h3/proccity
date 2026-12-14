import { describe, it, expect } from 'vitest';
import type { MultiPolygon } from '../doc/types.js';
import { difference, intersect, union } from './clipper.js';
import { area } from './polygon.js';

describe('ring nesting', () => {
  it('keeps a cut-out a hole of the right outer (corners on edges without vertices)', () => {
    // A long river with vertices only at its ends, minus a crossing whose corners sit exactly on
    // its banks: the PolyTree once placed the cut-out ring beside the river, not under it.
    const river: MultiPolygon = [[[[0, 0], [4000, 0], [4000, 150], [0, 150]]]];
    const bridge: MultiPolygon = [[[[1990, 0], [2015, 0], [2015, 150], [1990, 150]]]];
    const water = difference(river, bridge);
    expect(area(water)).toBeCloseTo(area(river) - area(bridge), 3);
    expect(area(intersect(water, bridge))).toBeLessThan(1e-6);
  });

  it('nests islands inside holes as their own outers', () => {
    const outer: MultiPolygon = [[[[0, 0], [100, 0], [100, 100], [0, 100]], [[20, 20], [20, 80], [80, 80], [80, 20]]]];
    const island: MultiPolygon = [[[[40, 40], [60, 40], [60, 60], [40, 60]]]];
    const u = union(outer, island);
    expect(area(u)).toBeCloseTo(10000 - 3600 + 400, 6);
    expect(u).toHaveLength(2);
  });
});

describe('a hole holding an island', () => {
  // Found in a campus lot: parking round two buildings and in the gap between them came back as an
  // outer with one hole (both buildings and the gap) and the gap's strip as an island inside it. The
  // hole went to the island (the smallest outer around its probe), so its polygon was negative.
  it('puts the hole under the outer it lies in, not the island inside it', () => {
    const lot: MultiPolygon = [[[[-2239.426, -1255.413], [-2292.233, -1140.348], [-2338.995, -1152.744], [-2301.306, -1271.815]]]];
    const buildings: MultiPolygon[] = [[[[[-2282.692, -1214.778], [-2268.068, -1210.902], [-2272.936, -1192.536], [-2287.561, -1196.413]]]], [[[[-2308.916, -1221.729], [-2294.292, -1217.853], [-2299.16, -1199.487], [-2313.784, -1203.363]]]]];
    const parking: MultiPolygon = [[[[-2242.601, -1248.495], [-2260.744, -1208.961], [-2316.521, -1223.745], [-2303.572, -1264.657]]], [[[-2268.068, -1210.902], [-2260.744, -1208.961], [-2268.787, -1191.436], [-2272.936, -1192.536]]], [[[-2294.292, -1217.853], [-2282.692, -1214.778], [-2287.561, -1196.413], [-2299.16, -1199.487]]], [[[-2308.916, -1221.729], [-2313.784, -1203.363], [-2322.261, -1205.61], [-2316.521, -1223.745]]], [[[-2268.787, -1191.436], [-2292.233, -1140.348], [-2338.995, -1152.744], [-2322.261, -1205.61]]]];
    let left = lot;
    for (const b of buildings) left = difference(left, intersect(b, left));
    const own = intersect(union(parking, []), left);
    expect(area(own)).toBeCloseTo(area(parking), 0);
    for (const p of own) expect(area([p]), JSON.stringify(p)).toBeGreaterThan(0);
  });
});
