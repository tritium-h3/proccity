import { describe, expect, it } from 'vitest';
import { chainRoutes } from './routes.js';

const r = (id: string, ...points: [number, number][]) => ({ id, points });

describe('chainRoutes', () => {
  it('joins pieces meeting end to end in line', () => {
    const routes = chainRoutes([r('a', [0, 0], [100, 0]), r('b', [100, 0], [200, 5])]);
    expect(routes).toHaveLength(1);
    expect(routes[0].ids).toEqual(['a', 'b']);
    expect(routes[0].points[0]).toEqual([0, 0]);
    expect(routes[0].points.at(-1)).toEqual([200, 5]);
  });
  it('carries straight on through a junction, leaving the branch its own route', () => {
    const routes = chainRoutes([r('a', [0, 0], [100, 0]), r('b', [100, 0], [200, 0]), r('c', [100, 0], [100, 100])]);
    expect(routes.map(x => [...x.ids].sort().join())).toEqual(expect.arrayContaining(['a,b', 'c']));
    expect(routes).toHaveLength(2);
  });
  it('does not chain a sharp turn', () => {
    expect(chainRoutes([r('a', [0, 0], [100, 0]), r('b', [100, 0], [100, 100])])).toHaveLength(2);
  });
  it('puts every road in exactly one route, reversed pieces included', () => {
    const routes = chainRoutes([r('a', [0, 0], [100, 0]), r('b', [200, 0], [100, 0]), r('c', [200, 0], [300, 0]), r('d', [0, 500], [0, 600])]);
    const all = routes.flatMap(x => x.ids).sort();
    expect(all).toEqual(['a', 'b', 'c', 'd']);
    const abc = routes.find(x => x.ids.includes('a'))!;
    expect(abc.ids).toHaveLength(3);
    expect(abc.points.length).toBeGreaterThanOrEqual(4);
  });
});
