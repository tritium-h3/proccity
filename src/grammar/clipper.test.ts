import { describe, it, expect } from 'vitest';
import type { MultiPolygon } from '../doc/types.js';
import { difference, intersect, remaining, union } from './clipper.js';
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

describe('what remains', () => {
  it('leaves nothing once all of it is taken, where the library left land in both', () => {
    // A lot's ground round its building, and the plaza that covers all of it (seed 1's, 2026-12-28).
    const left: MultiPolygon = [[[[397.213,1618.716],[257.527,1665.089],[240.921,1615.069],[381.6,1568.367]],[[323.342,1631.658],[326.805,1642.09],[327.943,1641.711],[324.481,1631.28]],[[289.463,1614.983],[297.812,1640.133],[350.011,1622.804],[341.661,1597.654]],[[313.417,1601.762],[307.723,1603.653],[309.298,1608.398],[314.992,1606.507],[315.562,1606.318],[316.131,1606.129],[314.556,1601.384]]]];
    const plaza: MultiPolygon = [[[[397.213,1618.716],[353.474,1633.236],[327.944,1641.712],[324.481,1631.28],[350.011,1622.804],[340.086,1592.909],[341.661,1597.654],[316.131,1606.129],[314.556,1601.384],[287.887,1610.237],[307.723,1603.653],[309.298,1608.398],[289.463,1614.983],[301.275,1650.565],[257.527,1665.089],[240.921,1615.069],[255.476,1610.237],[310.771,1591.88],[336.869,1583.217],[381.6,1568.367]]],[[[326.805,1642.09],[301.275,1650.565],[297.812,1640.133],[323.342,1631.658]]]];
    expect(area(plaza)).toBeCloseTo(area(left), 0);
    expect(area(remaining(left, plaza))).toBeLessThan(1);
  });
});
