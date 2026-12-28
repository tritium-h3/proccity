import { describe, expect, it } from 'vitest';
import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { rect } from '../../grammar/polygon.js';
import type { Section } from '../../stages/streets/section.js';
import { deckOf } from './deck.js';
import { GroundIndex, type DrawnGround } from './drape.js';
import { HIGH, raise, raisedAt, type CurbPlan } from './raised.js';

/** Tilted ground, folded along x = 0. */
const lie = (x: number, z: number) => 5 + 0.1 * z + 0.05 * Math.abs(x);
const ground: DrawnGround = (() => {
  const pts: Point2[] = [[-60, -60], [0, -60], [60, -60], [-60, 60], [0, 60], [60, 60]];
  return { pos: pts.flatMap(([x, z]) => [x, lie(x, z), z]), tris: [0, 3, 1, 1, 3, 4, 1, 4, 2, 2, 4, 5], normals: pts.flatMap(() => [0, 1, 0]), weights: pts.flatMap(() => [1, 0, 0, 0]) };
})();
const index = new GroundIndex(ground), box = { minX: -40, minZ: -40, maxX: 40, maxZ: 40 };
/** a street along x: 12 m of land, an 8 m roadway */
const plan = (more: Partial<CurbPlan> = {}): CurbPlan => ({ land: rect(-60, -6, 60, 6), roadway: rect(-60, -4, 60, 4), cuts: [], medians: [], ...more });

describe('GroundIndex', () => {
  it('cuts a shape along the ground’s triangles and stands each piece on it', () => {
    const cut = index.cut([[-10, -10], [10, -10], [0, 12]]);
    expect(cut.length).toBeGreaterThan(1);
    let a = 0;
    for (const c of cut) { for (const s of c) expect(s.y).toBeCloseTo(lie(...s.p)); for (let i = 1; i + 1 < c.length; i++) a += Math.abs((c[i].p[0] - c[0].p[0]) * (c[i + 1].p[1] - c[0].p[1]) - (c[i].p[1] - c[0].p[1]) * (c[i + 1].p[0] - c[0].p[0])) / 2; }
    expect(a).toBeCloseTo(220);
    expect(index.at([7, 3])).toBeCloseTo(lie(7, 3));
    expect(index.at([700, 3])).toBeNull();
  });
});

describe('raised sidewalks', () => {
  it('stand a curb high at the roadway, fall to the ground at the lots, and follow the ground', () => {
    const r = raise(plan(), box, index), up: number[] = [];
    for (let i = 0; i < r.top.pos.length; i += 3) {
      const [x, y, z] = r.top.pos.slice(i, i + 3), h = y - lie(x, z), want = Math.abs(z) < 4.01 ? HIGH : Math.abs(z) > 5.99 ? 0.012 : HIGH - (HIGH - 0.012) * (Math.abs(z) - 4) / 2;
      expect(h).toBeCloseTo(want, 2);
      up.push(h);
    }
    expect(up.length).toBeGreaterThan(20);
    expect(raisedAt(r, [3, 5])).toBeCloseTo((HIGH + 0.012) / 2, 2);
    expect(raisedAt(r, [3, 0])).toBe(0);
  });
  it('face up, and curbs face the roadway', () => {
    const r = raise(plan(), box, index);
    for (let i = 0; i < r.top.pos.length; i += 9) { const p = r.top.pos.slice(i, i + 9); expect((p[5] - p[2]) * (p[6] - p[0]) - (p[3] - p[0]) * (p[8] - p[2])).toBeGreaterThan(0); }
    let length = 0;
    for (let i = 0; i < r.face.pos.length; i += 18) { const z = r.face.pos[i + 2]; expect(Math.abs(z)).toBeCloseTo(4, 2); expect(r.face.normals[i + 2] * z).toBeLessThan(0); length += Math.abs(r.face.pos[i] - r.face.pos[i + 3]) || Math.abs(r.face.pos[i] - r.face.pos[i + 6]); }
    expect(length).toBeCloseTo(160, 0);
  });
  it('drop to the roadway at a curb cut, on its own side', () => {
    const line: Point2[] = [[-60, 0], [60, 0]]; // right of it is (0, -1)
    const r = raise(plan({ cuts: [{ line, side: 1, from: 58, to: 62, deep: 1, ground: (a, b) => rect(-60 + a, -5, -60 + b, -4) }] }), box, index);
    expect(raisedAt(r, [0, -4.001])).toBeLessThan(0.02);
    expect(raisedAt(r, [0, -5])).toBeCloseTo(HIGH / 2, 2);
    expect(raisedAt(r, [0, 4.001])).toBeCloseTo(HIGH, 2);
    expect(raisedAt(r, [5, -4.001])).toBeCloseTo(HIGH, 2);
    expect(raisedAt(r, [2.25, -4.001])).toBeCloseTo(HIGH / 2, 1);
  });
  it('leave no sliver standing where the roadway’s pieces don’t quite touch', () => {
    const r = raise(plan({ roadway: [...rect(-60, -4, 60, 0), ...rect(-60, 0.002, 60, 4)] }), box, index);
    for (let i = 0; i < r.face.pos.length; i += 3) expect(Math.abs(r.face.pos[i + 2])).toBeCloseTo(4, 2);
  });
  it('meet their neighbors’ across a chunk’s edge', () => {
    const a = raise(plan(), { ...box, maxX: 7 }, index), b = raise(plan(), { ...box, minX: 7 }, index);
    for (const z of [4.1, 4.9, 5.7, -5.2]) expect(raisedAt(a, [6.999, z])).toBeCloseTo(raisedAt(b, [7.001, z]), 3);
  });
  it('raise a median flat, with a curb all round', () => {
    const r = raise(plan({ medians: rect(-20, -1, 20, 1) }), box, index);
    expect(raisedAt(r, [0, 0.5])).toBeCloseTo(HIGH);
  });
});

describe('a bridge', () => {
  const x: Section = { left: -9, right: 9, curbed: true, parts: [{ kind: 'sidewalk', from: -12.5, to: -9 }, { kind: 'parking', from: -9, to: -6.4 }, { kind: 'lane', from: -6.4, to: 0 }, { kind: 'lane', from: 0, to: 6.4 }, { kind: 'parking', from: 6.4, to: 9 }, { kind: 'sidewalk', from: 9, to: 12.5 }] };
  // its ends slant: the left edge reaches from 0 to 100, the right from 6 to 106
  const line: Point2[] = [[3, 0], [103, 0]], fp: MultiPolygon = [[[[0, 12.5], [6, -12.5], [106, -12.5], [100, 12.5]]]];
  const bank = (px: number, pz: number) => (px < 50 ? 4 : 7) + 0.02 * pz;
  const d = deckOf(fp, line, x, bank, [85, 85, 90, 255]);
  it('meets both banks, with its sidewalks raised and its middle arched', () => {
    expect(d.topAt(3, 0)!).toBeCloseTo(4, 1);
    expect(d.topAt(103, 0)!).toBeCloseTo(7, 1);
    expect(d.topAt(53, 0)!).toBeCloseTo(7.5, 1);
    expect(d.topAt(53, 10.5)! - d.topAt(53, 5)!).toBeGreaterThan(0.1);
    expect(d.topAt(53, 14)).toBeNull();
  });
  it('keeps to its footprint', () => {
    for (let i = 0; i < d.pos.length; i += 3) { const [px, , pz] = d.pos.slice(i, i + 3), s = (12.5 - pz) / 25 * 6; expect(Math.abs(pz)).toBeLessThan(12.51); expect(px).toBeGreaterThan(s - 0.3); expect(px).toBeLessThan(100 + s + 0.3); }
    expect(d.pos.some(Number.isNaN)).toBe(false);
  });
});
