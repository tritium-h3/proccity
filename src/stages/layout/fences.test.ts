import { describe, expect, it } from 'vitest';
import { walk } from '../../doc/tree.js';
import type { Point2, RegionNode } from '../../doc/types.js';
import { containsPoint } from '../../grammar/polygon.js';
import { baysOf, bentTo, lineOf } from '../../levels/barrier.js';
import { derive, nodes } from '../../levels/derive.js';
import type { Context, Facing, Footprint, Given } from '../../levels/types.js';
import { smallCity } from '../../pipeline/anyEdit.js';
import { sharedFences, standingOn } from './fences.js';
import type { Laid } from './stage.js';

/** A 20 × 40 m lot of a house, fenced, its front on the street; `turned`, the one behind it, back to back. */
function lot(given: Given, x = 0, turned = false, back: Facing = 'neighbor'): Laid {
  const footprint: Footprint = turned ? [[x + 20, 80], [x + 20, 40], [x, 40], [x, 80]] : [[x, 0], [x, 40], [x + 20, 40], [x + 20, 0]];
  const context: Context = { sides: (['neighbor', back, 'neighbor', 'street-L'] as const).map(facing => ({ facing, distance: 0 })), entrances: [] };
  const r = derive('lot', { footprint, context, height: 200, plinth: 0, draw: false, given: { 'block.zone': 'LR', ...given } });
  return { buildings: [], ground: {}, origin: [0, 0], decisions: r.decisions, tree: r.tree, barriers: [...nodes(r.tree)].filter(n => n.rule === 'barrier').map(n => n.shape) };
}
const fenced = (height: number, more: Given = {}): Given => ({ 'layout.fence': 'back', 'barrier.height': height, ...more });
const long = (l: { L: number }[]) => l.reduce((t, x) => t + x.L, 0);

describe('fences', () => {
  it('stand on the lot’s lines, a side’s from beside the building’s front, and meet at the corners', () => {
    const l = lot({ 'layout.fence': 'back-and-sides', 'layout.setback': 8 }), lines = l.barriers.map(lineOf);
    expect(lines.map(x => x.L).sort((a, b) => a - b).map(x => Math.round(x * 10) / 10)).toEqual([20, 32, 32]);
    const ends = lines.flatMap(({ a, d, L }) => [a, [a[0] + d[0] * L, a[1] + d[1] * L]]).map(p => p.map(v => Math.round(v * 100) / 100 + 0).join());
    for (const corner of ['0,40', '20,40']) expect(ends.filter(e => e === corner)).toHaveLength(2);
  });

  it('let a path out of the back through', () => {
    const l = lot(fenced(1.5, { 'layout.rear-path': true }), 0, false, 'open');
    expect(l.barriers).toHaveLength(2);
    expect(long(l.barriers.map(lineOf))).toBeCloseTo(20 - 1.2, 3);
  });

  it('are one between two lots: the taller', () => {
    const low = lot(fenced(1)), high = lot(fenced(2), 0, true);
    expect(sharedFences([low, high]).map(f => f.length)).toEqual([0, 1]);
    expect(sharedFences([high, low]).map(f => f.length)).toEqual([1, 0]);
    // (nobody's behind, or they have none)
    expect(sharedFences([low, null]).map(f => f.length)).toEqual([1, 0]);
    expect(sharedFences([low, lot({ 'layout.fence': 'none' }, 0, true)]).map(f => f.length)).toEqual([1, 0]);
  });

  it('keep the stretch a neighbor’s doesn’t stand along', () => {
    const [a, b] = sharedFences([lot(fenced(1)), lot(fenced(2), 5, true)]);
    expect(long(b.map(lineOf))).toBeCloseTo(20, 3);
    expect(a).toHaveLength(1);
    expect(lineOf(a[0]).L).toBeCloseTo(5, 3);
  });

  it('follow the ground, upright', () => {
    const strip: Point2[] = [[0, 0], [0, 24], [0.6, 24], [0.6, 0]].map(([x, z]) => [x, z] as Point2), s = standingOn(strip, 2.2), { a, d, L } = lineOf(s), n = baysOf(L);
    const at = (z: number) => 3 + z * z * 0.01, ground = Array.from({ length: n + 1 }, (_, k) => at(a[1] + (d[1] * L * k) / n));
    const { raw } = derive('barrier', { footprint: [], context: { sides: [], entrances: [] }, shape: s, height: 2.2, plinth: 0, decisions: { 'barrier.kind': 'board', 'barrier.height': 1.8, 'barrier.wood': 'gray' } });
    const p = bentTo(raw.positions, s, ground);
    for (let k = 0; k < p.length; k += 3) expect(Math.abs(p[k + 1] - raw.positions[k + 1] - at(p[k + 2]))).toBeLessThan(0.03);
  });

  it('stand once along every line of a city, each on its own lot’s strip', () => {
    let strips = 0, meters = 0, twice = 0, off = 0;
    walk(smallCity(2).tree, block => {
      if (block.kind !== 'block') return;
      const all: { lot: string; x: ReturnType<typeof lineOf> }[] = [];
      const each = (l: RegionNode) => { for (const c of l.children) for (const s of c.data?.barrier?.strips ?? []) {
        const x = lineOf(standingOn(s, 2.2)), m: Point2 = [x.a[0] + x.d[0] * x.L / 2 - x.n[0] * 0.3, x.a[1] + x.d[1] * x.L / 2 - x.n[1] * 0.3];
        strips++;
        if (x.L > 3 && !containsPoint(c.geometry.footprint, m)) off++;
        all.push({ lot: l.id, x });
      } };
      block.children.forEach(each);
      for (const { lot: id, x } of all) for (let u = 0.5; u < x.L; u++) {
        const q: Point2 = [x.a[0] + x.d[0] * u, x.a[1] + x.d[1] * u];
        meters++;
        if (all.some(({ lot: other, x: y }) => { const w = (q[0] - y.a[0]) * y.d[0] + (q[1] - y.a[1]) * y.d[1]; return other !== id && w > 0 && w < y.L && Math.abs((q[0] - y.a[0]) * y.d[1] - (q[1] - y.a[1]) * y.d[0]) < 1 && Math.abs(y.d[0] * x.d[0] + y.d[1] * x.d[1]) > 0.95; })) twice++;
      }
    });
    expect(strips).toBeGreaterThan(50);
    // (a lot's edge may bow a little from the straight line its layout makes of it)
    expect(off / strips).toBeLessThan(0.03);
    expect(twice / meters).toBeLessThan(0.01);
  }, 60_000);
});
