import { describe, expect, it } from 'vitest';
import { axesOf, distanceFor, framing, glide, orbited, seen, subjectOf, wellFramed, type Lens, type Pose, type Scenery, type Solid } from './frame.js';
import type { Vec3 } from './maths.js';

const lens: Lens = { up: Math.tan(Math.PI / 8), side: Math.tan(Math.PI / 8) * 1.6 };
const flat: Scenery = { solids: [], ground: () => 0 };
const box = (x: number, z: number, w: number, high: number, low = 0): Solid => ({ ring: [[x - w, z - w], [x + w, z - w], [x + w, z + w], [x - w, z + w]], low, high });
const corners = (s: Solid): Vec3[] => s.ring.flatMap(([x, z]): Vec3[] => [[x, s.low, z], [x, s.high, z]]);
const house = subjectOf(corners(box(100, 50, 8, 9)));
/** where a point is in the view, 1 at its edges */
const inView = ({ at, yaw, pitch }: Pose, p: Vec3) => {
  const a = axesOf(yaw, pitch), v = p.map((x, k) => x - at[k]), on = (d: Vec3) => v[0] * d[0] + v[1] * d[1] + v[2] * d[2];
  return { x: on(a.right) / (on(a.ahead) * lens.side), y: on(a.up) / (on(a.ahead) * lens.up), z: on(a.ahead) };
};

describe('framing', () => {
  it('has all of a piece in view, from the heading there is', () => {
    for (const yaw of [0, 1, -2.5]) for (const s of [house, subjectOf([[0, 0, 0], [3000, 40, 0], [0, 0, 2000]]), subjectOf(corners(box(0, 0, 15, 180)))]) {
      const to = framing(s, lens, yaw, flat);
      expect(to.yaw).toBe(yaw);
      for (const p of s.points) { const v = inView(to, p); expect(v.z).toBeGreaterThan(0); expect(Math.max(Math.abs(v.x), Math.abs(v.y))).toBeLessThan(0.61); }
      expect(wellFramed(s, to, lens, flat)).toBe(true);
    }
  });
  it('goes round what stands in the way, no further than it must', () => {
    const tower = box(100, 90, 15, 120), from = framing(house, lens, 0, flat), among: Scenery = { ...flat, solids: [tower] };
    expect(seen(house, from.at, among)).toBeLessThan(0.3);
    const to = framing(house, lens, 0, among);
    expect(seen(house, to.at, among)).toBeGreaterThan(0.8);
    expect(Math.abs(to.yaw)).toBeGreaterThan(0);
    expect(Math.abs(to.yaw)).toBeLessThan(1.7);
  });
  it('looks down where towers stand all round', () => {
    const all = [0, 1, 2, 3, 4, 5, 6, 7].map(k => box(100 + 40 * Math.cos((k * Math.PI) / 4), 50 + 40 * Math.sin((k * Math.PI) / 4), 14, 60));
    expect(framing(house, lens, 0, { ...flat, solids: all }).pitch).toBeLessThan(-0.6);
  });
  it('never stands in a hillside', () => {
    const hill = (x: number, z: number) => Math.max(0, (z - 60) * 2), to = framing(house, lens, 0, { solids: [], ground: hill });
    expect(to.at[1]).toBeGreaterThan(hill(to.at[0], to.at[2]) + 1.9);
  });
  it('sees a wall from in front', () => {
    const wall = subjectOf([[0, 0, 0], [10, 0, 0], [0, 3, 0], [10, 3, 0]], Math.PI), to = framing(wall, lens, 0, flat);
    expect(to.yaw).toBe(Math.PI);
    expect(to.at[2]).toBeLessThan(0);
    expect(wellFramed(wall, { ...to, at: [5, to.at[1], -to.at[2]], yaw: 0 }, lens, flat)).toBe(false);
  });
});

describe('staying put', () => {
  it('moves for what is off to the side, tiny or hidden', () => {
    const at = framing(house, lens, 0, flat), a = axesOf(at.yaw, at.pitch), d = distanceFor(house, lens, 0, at.pitch);
    expect(wellFramed(house, { ...at, yaw: 0.6 }, lens, flat)).toBe(false);
    expect(wellFramed(house, { ...at, at: at.at.map((x, k) => x - a.ahead[k] * 3 * d) as Vec3 }, lens, flat)).toBe(false);
    expect(wellFramed(house, at, lens, { ...flat, solids: [box(100, 75, 12, 60)] })).toBe(false);
  });
});

it('orbiting keeps the point it turns about where it is in the view', () => {
  const from: Pose = { at: [10, 40, 60], yaw: 0.3, pitch: -0.5 }, pivot: Vec3 = [0, 5, 0], to = orbited(from, pivot, 1.4, -0.9), a = inView(from, pivot), b = inView(to, pivot);
  for (const k of ['x', 'y', 'z'] as const) expect(b[k]).toBeCloseTo(a[k], 9);
});

describe('gliding', () => {
  const a: Pose = { at: [0, 50, 80], yaw: 3, pitch: -0.5 }, b: Pose = { at: [4000, 30, 10], yaw: -3, pitch: -0.7 };
  const on = (p: Pose, d: number) => { const { ahead } = axesOf(p.yaw, p.pitch); return { on: p.at.map((x, k) => x + ahead[k] * d) as Vec3, d }; };
  const way = glide(a, b, on(a, 95), on(b, 45));
  it('starts and ends where it should, the short way round', () => {
    way.at(0).at.forEach((x, k) => expect(x).toBeCloseTo(a.at[k], 6));
    expect(way.at(1)).toBe(b);
    way.at(0.999999).at.forEach((x, k) => expect(x).toBeCloseTo(b.at[k], 2));
    expect(Math.abs(way.at(0.5).yaw)).toBeGreaterThan(3);
  });
  it('rises on a long way, and takes a little longer', () => {
    expect(way.at(0.5).at[1]).toBeGreaterThan(500);
    expect(way.ms).toBeGreaterThan(1000);
    const near = glide(a, a, on(a, 95), on(a, 95));
    expect(near.ms).toBe(600);
    expect(near.at(0.5).at[1]).toBeCloseTo(50, 6);
  });
});
