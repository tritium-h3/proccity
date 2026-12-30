import { describe, expect, it } from 'vitest';
import { group, withPlans } from './compound.js';
import { derive, nodes, type DerivationNode } from './derive.js';
import { drawRoof, type Slopes } from './roofs.js';
import { LEVELS } from './library.js';
import { partsIn } from './parts.js';
import { carriedOn } from './wings.js';
import { sideAxes, splitHeight } from './shape.js';
import { ModelBuilder } from './mesh.js';
import { closedAndOutward, drawsWithin, firstHit, looksDifferent, tiling, tJunctions } from './testing.js';
import type { Decision, Entrance, Level, Model, P2, Shape, Side, WingPlan } from './types.js';

/** A box in footprint order: side 0 at +z (the front), running towards +x. */
const box = (x0: number, x1: number, z0: number, z1: number): Shape => ({
  poly: [[x0, z1], [x1, z1], [x1, z0], [x0, z0]], low: 0, high: 3,
  sides: [0, 1, 2, 3].map((i): Side => ({ facing: i ? 'neighbor' : 'street-L', distance: 5, entrances: [] })),
});
const door = (left: number, main = true): Omit<Entrance, 'side'> => ({ left, right: left + 1, low: 0, high: 2.1, kind: 'pedestrian', main });
/** A bar across the back, 0 to `length`, and a stem to the street from `x`, with a door in it. */
function plan(length: number, depth: number, x: number, width: number, out: number): Shape {
  const bar = box(0, length, 0, depth), stem = box(x, x + width, depth, depth + out);
  stem.sides[0].entrances = [door(width / 2 - 0.5)];
  bar.sides[2].entrances = [door(length - (x + width) - 0.4, false)];
  return group([bar, stem]);
}
/** Ls and Ts, with stems narrower than the bar is deep (the bar runs through) and wider (the stem does). */
const PLANS: Record<string, Shape> = {
  'an L': plan(13, 8, 0, 6, 5), 'an L on the right': plan(13, 8, 7, 6, 3), 'a T': plan(14, 8, 4, 6, 4),
  'an L with a wide stem': plan(13, 6.5, 0, 9, 4), 'a T with a wide stem': plan(16, 7, 3.5, 9, 4), 'a T as wide as it is deep': plan(15, 8, 3, 8, 5),
};
const build = (shape: Shape, given: Record<string, Decision> = {}, plinth = 0, height = 9, seed = 0) =>
  derive('building', { footprint: [], context: { sides: [], entrances: [] }, shape, plinth, height, given: { 'block.zone': 'LR', ...given }, ...(seed ? { rng: stream(seed) } : {}) });
const stream = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
const FORMS: [string, Record<string, Decision>][] = [
  ['gable', { 'building.style': 'craftsman', 'roof.form': 'gable' }], ['hip', { 'building.style': 'craftsman', 'roof.form': 'hip' }], ['mansard', { 'building.style': 'second-empire' }],
  ['low hip', { 'building.style': 'southwestern', 'roof.form': 'hip' }], ['steep gable', { 'building.style': 'colonial', 'roof.form': 'gable' }],
];
// (a mansard doesn't fit over a wing whose walls stand in for a long flight of steps)
const CASES = Object.entries(PLANS).flatMap(([name, shape]) => FORMS.flatMap(([form, given]) => (form === 'mansard' ? [0, 0.3] : [0, 0.7, 2]).map(plinth => ({ name: `${name}, ${form}, on ${plinth} m`, shape, given, plinth }))));
const down = (m: Model, x: number, z: number) => { const h = firstHit(m, [x, 50, z], [0, -1, 0]); return h ? 50 - h[0] : null; };
const all = (tree: DerivationNode, rule: string) => [...nodes(tree)].filter(n => n.rule === rule);
const sloped = (n: DerivationNode): Slopes => { let x = n; while (x.rule !== 'body') x = x.parent!; const v = (k: string) => Number(x.attrs[`roof.${k}`]); return { form: String(x.attrs['roof.form']), pitch: v('pitch'), lower: v('lower-pitch'), rise: v('break'), upper: v('upper-pitch') }; };

describe('houses with wings', () => {
  it('build in every form, on level and falling ground: closed, tiled, each piece within its own space', () => {
    for (const { name, shape, given, plinth } of CASES) {
      const { raw, tree } = build(shape, given, plinth);
      expect(all(tree, 'wing').length, name).toBeGreaterThan(1);
      expect(closedAndOutward(raw), name).toBeNull();
      expect(tiling(tree), name).toBeNull();
      expect(drawsWithin(tree, raw), name).toBeNull();
    }
  });

  it('look the same compacted', () => {
    for (const { name, shape, given, plinth } of CASES.filter((_, i) => i % 7 === 0)) {
      const { raw, model } = build(shape, given, plinth);
      expect(looksDifferent(raw, model), name).toBeLessThan(0.002);
      expect(tJunctions(model), name).toBeLessThanOrEqual(tJunctions(raw));
    }
  });

  it('have a roof that is the higher of the wings\' own at every point, with no way through', () => {
    for (const { name, shape, given, plinth } of CASES.filter(c => !c.plinth || c.plinth === 2)) {
      const { raw, tree } = build(shape, given, plinth), wings = all(tree, 'wing'), slopes = sloped(all(tree, 'story')[0]);
      const roofs = new Map<WingPlan, Model>(), draw = (w: WingPlan) => { if (!roofs.has(w)) { const m = new ModelBuilder(); drawRoof(m, w, slopes, 0, 0); roofs.set(w, m.build()); } return roofs.get(w)!; };
      const main = all(tree, 'roofing')[0].attrs['roof.wing'] as WingPlan, joins = all(tree, 'join').filter(n => n.parent!.rule === 'roof');
      const rnd = stream(9);
      for (let i = 0; i < 60; i++) {
        const j = joins[i % joins.length], w = j.attrs['join.wing'] as WingPlan, s = wings[0].shape;
        // a point in the main wing's half that this one runs into (it's carried on out the other side), between the ends of its roof
        const side = s.sides.findIndex((x, k) => x.joins && sideAxes(s.poly, k).n.reduce((t, n, d) => t + n * (centerOf(w.poly)[d] - centerOf(s.poly)[d]), 0) < 0), { a, d, n, L } = sideAxes(s.poly, side);
        const deep = sideAxes(s.poly, (side + 1) % 4).L, ends = [1, 3].map(e => main.line[(side + e) % 4] - main.over[(side + e) % 4]), u = ends[1] + rnd() * (L - ends[0] - ends[1]), v = rnd() * deep * 0.48, x = a[0] + d[0] * u - n[0] * v, z = a[1] + d[1] * u - n[1] * v;
        const want = Math.max(...[main, w].map(p => down(draw(p), x, z) ?? -1)), got = down(raw, x, z) ?? -1;
        // (the cap on a gable's ridge, 5 cm, stops at the valley)
        if (want > 0) expect(Math.abs(got - want), `${name} at ${x.toFixed(2)}, ${z.toFixed(2)}`).toBeLessThan(slopes.form === 'gable' ? 0.05 : 0.002);
      }
    }
  });

  it('run their walls and foundations unbroken to the main wing\'s', () => {
    for (const { name, shape, given, plinth } of CASES) {
      const { raw, tree } = build(shape, given, plinth);
      const [main, ...rest] = all(tree, 'wing'), ys = [...new Set(all(tree, 'story').map(s => s.shape.low + 0.35)), ...(plinth ? [-plinth / 2] : [])];
      const back = (s: Shape, side: number, y: number) => ([main, ...rest].find(w => w.shape === s)!.attrs['wing.setback'] as number[])[side] + (y > 0 ? 0.06 : 0);
      for (const w of rest) expect(gapIn(raw, main.shape, w.shape, back, ys), name).toBeNull();
    }
  });

  it('may have lower wings, in every form, whose roofs stop under the main one\'s eaves', () => {
    for (const [name, shape] of Object.entries(PLANS)) for (const [form, given] of FORMS) {
      const at = `${name}, ${form}`, { raw, tree } = build(shape, { ...given, 'body.stories': 2, 'wing.stories': 1 }, 0.3, 10), [main, ...rest] = all(tree, 'wing');
      expect(all(tree, 'story'), at).toHaveLength(2 + rest.length);
      const eaves = 2 * Number(all(tree, 'body')[0].attrs['body.story-height']);
      for (const w of rest) {
        expect(w.attrs['wing.stories'], at).toBe(1);
        for (let t = 0; t < raw.positions.length; t += 3) if (inside(w.shape.poly, raw.positions[t], raw.positions[t + 2])) expect(raw.positions[t + 1], at).toBeLessThanOrEqual(eaves + 1e-3);
        const back = (s: Shape, side: number, y: number) => ([main, ...rest].find(x => x.shape === s)!.attrs['wing.setback'] as number[])[side] + (y > 0 ? 0.06 : 0);
        expect(gapIn(raw, main.shape, w.shape, back, [0.35, -0.15]), at).toBeNull();
      }
      // its roof is carried on to the main wall: no window of an upper story stands in it
      for (const j of all(tree, 'join')) expect(j.children, at).toHaveLength(0);
      expect(closedAndOutward(raw), at).toBeNull();
      expect(tiling(tree), at).toBeNull();
      expect(drawsWithin(tree, raw), at).toBeNull();
    }
  });

  it('draws lower wings for some, alike on both sides of a T, and never higher ones', () => {
    let lower = 0, several = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const { tree } = build(Object.values(PLANS)[seed % 6], {}, 0, 8 + (seed % 4), seed), [main, ...rest] = all(tree, 'wing');
      const n = Number(main.attrs['wing.stories']), own = new Set(rest.map(w => Number(w.attrs['wing.stories'])));
      if (n < 2 || !rest.length) continue;
      several++;
      expect(own.size).toBe(1);
      expect(Math.max(...own)).toBeLessThanOrEqual(n);
      if (Math.min(...own) < n) lower++;
    }
    expect(several).toBeGreaterThan(80);
    expect(lower / several).toBeGreaterThan(0.08);
    expect(lower / several).toBeLessThan(0.4);
  });

  it('takes a user\'s stories and colors on one wing, and refuses a roof there unlike the others', () => {
    const on = (piece: string, name: string, value: Decision) => derive('building', { footprint: [], context: { sides: [], entrances: [] }, shape: PLANS['a T with a wide stem'], plinth: 0, height: 10,
      given: { 'block.zone': 'LR', 'building.style': 'craftsman', 'body.stories': 2, 'roof.form': 'gable', [name]: [{ value, by: 'user', piece }] } });
    const one = on('wing:left', 'wing.stories', 1), got = Object.fromEntries(partsIn(one.tree).map(p => [p.path, p.node.attrs['wing.stories']]));
    expect(one.missing).toEqual([]);
    expect(got).toMatchObject({ 'wing:main': 2, 'wing:left': 1, 'wing:right': 2 });
    expect(tiling(one.tree)).toBeNull();
    expect(() => on('wing:left', 'wing.stories', 3)).toThrow(/eaves/);
    expect(() => on('wing:left/roof', 'roof.pitch', 26)).toThrow(/roof.pitch/);
    // a wing of its own color keeps it to the main wall
    const painted = on('wing:right', 'wall.color', 'brown');
    expect(all(painted.tree, 'join').some(n => (n.attrs['join.wing'] as WingPlan).colors?.wall === 'brown')).toBe(true);
  });

  it('names wings for the way they stand out, and a house of one has no such step', () => {
    const names = (s: Shape) => partsIn(build(s).tree).map(p => p.label);
    expect(names(PLANS['a T'])).toEqual(expect.arrayContaining(['main wing', 'front wing']));
    expect(names(PLANS['an L with a wide stem'])).toEqual(expect.arrayContaining(['main wing', 'right wing']));
    expect(names(box(0, 12, 0, 8)).some(n => n.includes('wing'))).toBe(false);
    expect(names(box(0, 12, 0, 8))).toEqual(expect.arrayContaining(['floor 1', 'roof']));
  });
});

const inside = (poly: P2[], x: number, z: number) => poly.every((_, i) => { const { a, n } = sideAxes(poly, i); return (x - a[0]) * n[0] + (z - a[1]) * n[1] < -1e-3; });
const centerOf = (ps: P2[]): P2 => [ps.reduce((t, p) => t + p[0], 0) / ps.length, ps.reduce((t, p) => t + p[1], 0) / ps.length];

/** Where a part that runs into another has a side wall that isn't at its line all the way from its own corner to the other's face,
 *  seen square on from outside, at each height. `back`: how far in the walls' faces are, a side at a time. */
function gapIn(m: Model, main: Shape, part: Shape, back: (s: Shape, side: number, y: number) => number, ys: number[]): string | null {
  const seam = part.sides.findIndex(x => x.facing === 'inside'), out = sideAxes(part.poly, seam).n;
  const across = main.poly.findIndex((_, i) => sideAxes(main.poly, i).n.every((x, k) => Math.abs(x + out[k]) < 1e-9));
  for (const i of [(seam + 1) % 4, (seam + 3) % 4]) {
    const { a, d, n, L } = sideAxes(part.poly, i), first = i === (seam + 1) % 4, end = (i + (first ? 1 : 3)) % 4;
    for (const y of ys) {
      const line = back(part, i, y), near = -back(main, across, y) + 0.01, far = L - back(part, end, y) - 0.01;
      for (let k = 0; k <= 40; k++) {
        const u = near + ((far - near) * k) / 40, at = first ? u : L - u;
        const hit = firstHit(m, [a[0] + d[0] * at + n[0] * 0.001, y, a[1] + d[1] * at + n[1] * 0.001], [-n[0], 0, -n[1]]);
        // (trim and doors stand out from a wall, and steps from a foundation)
        if (!hit || hit[0] > line + 0.002 || (y > 0 && hit[0] < line - 0.061)) return `side ${i} at ${at.toFixed(2)}, ${y.toFixed(2)} up: ${hit?.[0].toFixed(3)} from the outline, not ${line.toFixed(3)}`;
      }
    }
  }
  return null;
}

describe('where a part of a building stands against another', () => {
  it('an apartment building\'s walls have no slit at the seam', () => {
    for (const [name, shape] of Object.entries(PLANS)) {
      const { raw, tree } = build(shape, { 'block.zone': 'MR' }, 0, 9), [bar, stem] = shape.parts!, ys = all(tree, 'story').map(s => s.shape.low + 0.35);
      expect(gapIn(raw, bar, stem, () => 0.06, ys), name).toBeNull();
      expect(closedAndOutward(raw), name).toBeNull();
    }
  });

  it('nor would walls that stood 1.5 m back, with room for a balcony', () => {
    const DEEP = 1.5, deep: Record<string, Level> = { ...LEVELS, massing(s, k) {
      k.decide('wall.color', { values: [{ value: 'white' }] });
      const met = withPlans(s, p => ({ poly: carriedOn(p), line: p.sides.map(() => DEEP), over: p.sides.map(() => 0), ridge: 'along', top: s.high, high: s.high }));
      splitHeight(met, [3, '1r']).forEach(st => k.add('story', st, { 'story.depth': [DEEP, DEEP, DEEP, DEEP] }));
    } };
    for (const [name, shape] of Object.entries(PLANS)) {
      const { raw, tree } = derive('massing', { footprint: [], context: { sides: [], entrances: [] }, shape, plinth: 0, height: 6 }, deep), [bar, stem] = shape.parts!;
      expect(gapIn(raw, bar, stem, () => DEEP, [0.35, 3.35]), name).toBeNull();
      expect(tiling(tree), name).toBeNull();
      expect(drawsWithin(tree, raw), name).toBeNull();
      expect(closedAndOutward(raw), name).toBeNull();
    }
  });
});
