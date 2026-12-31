import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import type { Point2 } from '../../doc/types.js';
import { footOn, lengthOf } from '../../grammar/line.js';
import { generate } from '../../pipeline/generate.js';
import { STAGES } from '../index.js';
import { ontoBorders, stretchesBeside, without } from './beside.js';

const road: Point2[] = [[0, 0], [2000, 0]], turn = { angle: Math.PI / 3, radius: 150 };

describe('roads beside another', () => {
  it('finds the stretch that lies along it, and none where they only cross or carry on', () => {
    const [[from, to], ...more] = stretchesBeside([[0, 800], [600, 20], [1400, 20], [2000, 800]], [road], 60, 50);
    expect(more).toEqual([]);
    expect(from).toBeGreaterThan(930);
    expect(to - from).toBeGreaterThan(780);
    expect(stretchesBeside([[1000, -500], [1000, 500]], [road], 60, 50)).toEqual([]);
    expect(stretchesBeside([[2000, 0], [3000, 0]], [road], 60, 50)).toEqual([]);
  });
  it('leaves what comes before and after, each meeting it at an angle', () => {
    const line: Point2[] = [[0, 800], [600, 20], [1400, 20], [2000, 800]], [stretch] = stretchesBeside(line, [road], 60, 50), parts = without(line, stretch, [road], 150, turn)!;
    expect(parts).toHaveLength(2);
    expect(parts[0][0]).toEqual([0, 800]);
    expect(parts[1].at(-1)).toEqual([2000, 800]);
    for (const [part, end] of [[parts[0], parts[0].at(-1)!], [parts[1], parts[1][0]]] as const) {
      expect(footOn(road, end).d).toBeLessThan(1e-6);
      expect(stretchesBeside(part, [road], 60, 50)).toEqual([]);
    }
  });
  it('goes straight across, or gives it all up, where it never gets clear', () => {
    const off: Point2[] = [[500, 60], [900, 0]], bow: Point2[] = [[500, 0], [700, 40], [900, 0]];
    expect(without(off, [120, 404], [road], 62.5, turn)).toBeNull();
    const [across, ...more] = without(off, [120, 404], [road], 62.5, turn, true)!;
    expect(more).toEqual([]);
    expect(across).toHaveLength(2);
    expect(footOn(road, across[1]).d).toBeLessThan(1e-6);
    expect(without(bow, [100, 300], [road], 62.5, turn, true)).toEqual([]);
  });
  it('leaves nothing of a road that lies along it all the way', () => {
    expect(without([[500, 10], [900, 15]], [0, 400], [road], 150, turn)).toEqual([]);
  });
});

describe('ontoBorders', () => {
  it('lays a road on a border it follows a little way off, keeping its ends', () => {
    const border: Point2[] = [[0, 0], [2000, 0]], moved = ontoBorders([[100, 400], [300, 20], [1700, 30], [1900, 400]], [border], 60, 50);
    expect([moved[0], moved.at(-1)]).toEqual([[100, 400], [1900, 400]]);
    const [on, off] = moved.filter(p => p[1] === 0).map(p => p[0]);
    expect(on).toBeLessThan(500);
    expect(off).toBeGreaterThan(1500);
  });
  it('leaves one that only crosses it', () => {
    const line: Point2[] = [[500, -400], [600, 400]];
    expect(ontoBorders(line, [[[0, 0], [2000, 0]]], 60, 50)).toBe(line);
  });
});

// Cities that had some: spokes, a join and a tee, along borders and off them.
it.each([12, 25, 55, 58, 67, 85, 246, 250])('city %i has no arterials beside each other, and no dead ends', seed => {
  const { tree } = generate({ doc: { ...createCityDoc({ name: 'x', seed, now: 'n', id: 'x', stages: STAGES }), generatedThrough: STAGES.findIndex(s => s.id === 'arterials') }, fromStage: 0, stages: STAGES });
  const roads = tree.data!.roads!, stats = tree.data!.stats!;
  const found = roads.flatMap(r => stretchesBeside(r.points, roads.filter(o => o !== r).map(o => o.points), 62.5, 50).map(([a, b]) => `${r.id} ${Math.round(a)}–${Math.round(b)} of ${Math.round(lengthOf(r.points))}`));
  expect(found).toEqual([]);
  expect(stats).toMatchObject({ deadEnds: 0, beside: 0 });
}, 60_000);
