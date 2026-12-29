import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import type { Point2 } from '../../doc/types.js';
import { generate } from '../../pipeline/generate.js';
import { STAGES } from '../index.js';
import { lengthOf, stretchesBeside, without } from './beside.js';
import { project } from './loops.js';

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
      expect(project(road, end).d).toBeLessThan(1e-6);
      expect(stretchesBeside(part, [road], 60, 50)).toEqual([]);
    }
  });
  it('leaves nothing of a road that lies along it all the way', () => {
    expect(without([[500, 10], [900, 15]], [0, 400], [road], 150, turn)).toEqual([]);
  });
});

// Cities that had some: spokes, a join and a tee, along borders and off them.
it.each([12, 25, 55, 58, 67, 85, 246, 250])('city %i has no arterials beside each other, and no dead ends', seed => {
  const { tree } = generate({ doc: { ...createCityDoc({ name: 'x', seed, now: 'n', id: 'x', stages: STAGES }), generatedThrough: STAGES.findIndex(s => s.id === 'arterials') }, fromStage: 0, stages: STAGES });
  const roads = tree.data!.roads!, stats = tree.data!.stats!;
  const found = roads.flatMap(r => stretchesBeside(r.points, roads.filter(o => o !== r).map(o => o.points), 62.5, 50).map(([a, b]) => `${r.id} ${Math.round(a)}–${Math.round(b)} of ${Math.round(lengthOf(r.points))}`));
  expect(found).toEqual([]);
  expect(stats).toMatchObject({ deadEnds: 0, beside: 0 });
  expect(Number(stats.shared)).toBeGreaterThan(0);
}, 60_000);
