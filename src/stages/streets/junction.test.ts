// The owner's rules for what each junction gets, and the shape of its corners.
import { describe, expect, it } from 'vitest';
import type { Point2, RegionNode } from '../../doc/types.js';
import { allows, CATALOG } from '../catalog.js';
import { crossed, JUNCTION_DECISIONS, junctionCandidates, meetingOf, reachOf, settleJunction, shapeOf } from './junction.js';
import { connect, type Road } from './network.js';
import { footOn } from '../../grammar/line.js';
import { section, type Category } from './section.js';
import { settle } from './settle.js';

const WIDTH = { A: 25, C: 18, L: 12 };
function road(id: string, category: Category, line: Point2[], type = 'town-core'): [string, Road] {
  const b = { category, width: WIDTH[category], type, routeType: type, sidewalks: type !== 'rural' }, { decisions } = settle(b, {}, 1, id, id);
  return [id, { id, category, width: b.width, s: { ...b, roads: [id], decisions }, x: section(category, b.width, decisions), home: { id, attrs: {} } as RegionNode, land: [], street: [id], line, ext: line, length: 0, before: 0, after: 0, meets: [false, false] }];
}
/** A road running east, and side roads cut at its edge. */
const cross = (host: Category, side: Category, type?: string, sides = 2, slant = 0) => {
  const e = WIDTH[host] / 2, up: Point2[] = [[slant * e, e], [slant * 200, 200]], down: Point2[] = [[-slant * e, -e], [-slant * 200, -200]];
  return connect(new Map([road('h', host, [[-200, 0], [200, 0]], type), road('n', side, up, type), ...(sides > 1 ? [road('s', side, down, type)] : [])]));
};
const only = (n: ReturnType<typeof cross>) => { expect(n.junctions.length).toBe(1); const j = n.junctions[0], { decisions } = settleJunction(j, {}, 1); return { j, d: decisions, walks: j.arms.filter(a => crossed(a, decisions)).map(a => a.road.category).sort().join('') }; };

describe('junctions', () => {
  it('are found where roads were cut by another, whichever side of it', () => {
    expect(only(cross('C', 'L')).j.arms.length).toBe(4);
    expect(only(cross('C', 'L', undefined, 1)).j.arms.length).toBe(3);
  });
  it('have lights where collectors and arterials meet each other, and every arm crossed', () => {
    for (const [a, b] of [['A', 'A'], ['A', 'C'], ['C', 'C']] as const) {
      const { d, walks } = only(cross(a, b));
      expect(d['junction.control']).toBe('signals');
      expect(walks.length).toBe(4);
    }
  });
  it('have no lights or signs where a local road meets a larger one, and never cross an arterial there', () => {
    const c = only(cross('C', 'L')), a = only(cross('A', 'L'));
    expect([c.d['junction.control'], c.walks]).toEqual(['none', 'CCLL']);
    expect([a.d['junction.control'], a.walks]).toEqual(['none', 'LL']);
  });
  it('have stop signs and no crosswalks where local roads meet', () => {
    const { d, walks } = only(cross('L', 'L'));
    expect([d['junction.control'], walks]).toEqual(['stop', '']);
  });
  it('have crosswalks only where there are sidewalks', () => {
    expect(only(cross('C', 'C', 'rural')).walks).toBe('');
    expect(only(cross('C', 'C', 'rural')).d['junction.control']).toBe('signals');
  });
  it('lose the crosswalks over collectors without a light when a user says so, and those alone', () => {
    const { j } = only(cross('C', 'L')), { decisions } = settleJunction(j, { 'junction.collector-crosswalks': [{ value: false, by: 'user', id: 'u', at: '1' }] }, 1);
    expect(j.arms.filter(a => crossed(a, decisions)).map(a => a.road.category)).toEqual(['L', 'L']);
  });
  it('round every corner within the road’s land, whatever the angle', () => {
    for (const slant of [-1.4, -0.6, 0, 0.3, 1, 1.6]) for (const [a, b] of [['A', 'C'], ['C', 'L'], ['L', 'L']] as const) {
      const { j, d } = only(cross(a, b, undefined, 2, slant)), { corners, mouths } = shapeOf(j, d);
      expect(corners.length).toBe(4);
      for (const c of corners) {
        for (const e of c.ends) expect(Math.hypot(e[0] - c.center[0], e[1] - c.center[1])).toBeCloseTo(c.radius);
        // the curve's middle is nearer one of the roads than its land's edge
        const L = Math.hypot(c.tip[0] - c.center[0], c.tip[1] - c.center[1]), m: Point2 = [c.center[0] + ((c.tip[0] - c.center[0]) / L) * c.radius, c.center[1] + ((c.tip[1] - c.center[1]) / L) * c.radius];
        expect(j.arms.some(x => footOn(x.road.ext, m).d < x.road.width / 2)).toBe(true);
      }
      for (const m of mouths) {
        expect(m.corner).toBeGreaterThan(0);
        if (m.walk) expect(m.walk[0]).toBeGreaterThan(m.corner);
        if (m.stop) expect(m.stop[0]).toBeGreaterThan(m.walk?.[1] ?? m.corner);
        expect(m.clear).toBeGreaterThanOrEqual(m.stop?.[1] ?? m.walk?.[1] ?? m.corner);
      }
    }
  });
  it('end on each side of a street on their own, and leave the side nothing meets alone', () => {
    const { j, d } = only(cross('C', 'L', undefined, 1, 1)), m = shapeOf(j, d).mouths;
    const h = m.filter(x => x.arm.road.id === 'h'), n = m.find(x => x.arm.road.id === 'n')!;
    for (const x of h) expect([Math.min(...x.sides), Math.max(...x.sides)]).toEqual([0, x.corner]);
    expect(h[0].sides.indexOf(0)).toBe(h[1].sides.indexOf(0)); // the same side of the road, both ways along it
    expect(Math.max(...n.sides)).toBeCloseTo(n.corner);
    expect(Math.min(...n.sides)).toBeLessThan(n.corner - 1);
  });
  it('know which side of an arm is which, however its road was drawn', () => {
    const { j } = only(cross('C', 'L'));
    for (const a of j.arms) { const l = reachOf(a, true), r = reachOf(a, false); expect(l.road + r.road).toBeCloseTo(a.road.x.right - a.road.x.left); }
    const h = j.arms.filter(a => a.road.id === 'h');
    expect(reachOf(h[0], true).road).toBeCloseTo(reachOf(h[1], false).road);
  });
  it('aren’t made by a street running on into another', () => {
    expect(connect(new Map([road('a', 'C', [[0, 0], [100, 0]]), road('b', 'C', [[100, 0], [100, 100]])]))).toMatchObject({ junctions: [], bends: [{ arms: [{}, {}] }] });
  });
  it('offer nothing wider than the catalog', () => {
    for (const m of ['big', 'mixed', 'local'] as const) for (const e of JUNCTION_DECISIONS) { const c = junctionCandidates(m, e.key); expect('values' in c ? c.values.every(v => allows(CATALOG.get(e.key)!, v.value)) : allows(CATALOG.get(e.key)!, c.min) && allows(CATALOG.get(e.key)!, c.max)).toBe(true); }
    expect(meetingOf({ arms: [] })).toBe('local');
  });
});
