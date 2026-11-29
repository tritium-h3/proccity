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
  it('judges direction over the last stretch, not a short final kink', () => {
    // b's last 2 m bend 40° (a stub's corner); over 40 m it runs straight on from a.
    expect(chainRoutes([r('a', [0, 0], [100, 0]), r('b', [200, 0], [102, 0], [100.5, 1.3]), ])).toHaveLength(1);
  });
  it('turns a lone corner when asked: two ends meeting with no other road there are one road', () => {
    const corner = [r('a', [0, 0], [100, 0]), r('b', [100, 0], [100, 100])];
    expect(chainRoutes(corner, { corners: true })).toHaveLength(1);
    // Not where another road passes through the corner.
    expect(chainRoutes([...corner, r('c', [100, -100], [100, -1], [100, 0.5], [100, 50])], { corners: true }).find(x => x.ids.includes('a'))!.ids).toEqual(['a']);
  });
  it('carries on across a crossed road: in-line ends a road width apart', () => {
    const routes = chainRoutes([r('a', [0, 0], [100, 0]), r('b', [125, 1], [225, 1]), r('x', [112, -100], [112, 100])], { maxGap: 30 });
    expect(routes.find(x => x.ids.includes('a'))!.ids.sort()).toEqual(['a', 'b']);
    // A small jog across the road still carries on when allowed.
    expect(chainRoutes([r('a', [0, 0], [100, 0]), r('b', [125, 9], [225, 9])], { maxGap: 30, lateral: 12 })).toHaveLength(1);
    // Offset sideways, or past the gap, they stay apart.
    expect(chainRoutes([r('a', [0, 0], [100, 0]), r('b', [125, 15], [225, 15])], { maxGap: 30 })).toHaveLength(2);
    expect(chainRoutes([r('a', [0, 0], [100, 0]), r('b', [140, 0], [240, 0])], { maxGap: 30 })).toHaveLength(2);
  });
  it('joins pieces already known to be one route first', () => {
    // b and c both line up with a; c is a's own carried-on piece.
    const routes = chainRoutes([r('a', [0, 0], [100, 0]), r('b', [100, 0], [200, 0]), r('c', [100, 0], [200, 20])], { group: id => (id === 'b' ? undefined : 'g') });
    expect(routes.find(x => x.ids.includes('a'))!.ids.sort()).toEqual(['a', 'c']);
  });
});
