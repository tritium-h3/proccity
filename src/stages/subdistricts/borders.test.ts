import { describe, expect, it } from 'vitest';
import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { footOn } from '../../grammar/line.js';
import { area } from '../../grammar/polygon.js';
import { stretchesBeside } from '../arterials/beside.js';
import { layBorders, type Bordering } from './borders.js';

const box = (x0: number, z0: number, x1: number, z1: number): MultiPolygon => [[[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]]];
const sub = (id: string, fp: MultiPolygon, over: Partial<Bordering> = {}): Bordering => ({ id, parent: 'p', fp, developed: true, dense: true, ...over });
const none = () => false;
const total = (r: ReturnType<typeof layBorders>) => [...r.rest, ...r.streets.flatMap(s => [...s.land.values()])].reduce((t, fp) => t + area(fp), 0);

describe('streets along sub-districts’ borders', () => {
  it('lays one street, one piece, between two in one superblock', () => {
    const r = layBorders([sub('a', box(0, 0, 500, 400)), sub('b', box(500, 0, 1000, 400))], 18, none);
    expect(r.streets).toHaveLength(1);
    const [street] = r.streets;
    expect(street.line.every(p => Math.abs(p[0] - 500) < 0.01)).toBe(true);
    expect([...street.land.keys()]).toEqual(['p']);
    expect(street.land.get('p')).toHaveLength(1);
    expect(area(street.land.get('p')!)).toBeCloseTo(18 * 400, 0);
    expect(total(r)).toBeCloseTo(1000 * 400, 0);
  });

  it('gives each superblock the half on its side', () => {
    const [street] = layBorders([sub('a', box(0, 0, 500, 400)), sub('b', box(500, 0, 1000, 400), { parent: 'q' })], 18, none).streets;
    expect([...street.land].map(([p, fp]) => [p, Math.round(area(fp))])).toEqual([['p', 9 * 400], ['q', 9 * 400]]);
  });

  it('runs a whole street on a dense side of undeveloped land, and none on a sparse one', () => {
    const open = sub('u', box(500, 0, 1000, 400), { developed: false });
    const dense = layBorders([sub('a', box(0, 0, 500, 400)), open], 18, none);
    expect(dense.streets.map(s => [s.edge, s.line.every(p => Math.abs(p[0] - 491) < 0.01)])).toEqual([[true, true]]);
    expect(area(dense.rest[0])).toBeCloseTo(482 * 400, 0);
    expect(area(dense.rest[1])).toBeCloseTo(500 * 400, 0);
    expect(layBorders([sub('a', box(0, 0, 500, 400), { dense: false }), open], 18, none).streets).toEqual([]);
  });

  it('lays none along an arterial, and shares the land where streets meet', () => {
    expect(layBorders([sub('a', box(0, 0, 500, 400)), sub('b', box(500, 0, 1000, 400))], 18, p => Math.abs(p[0] - 500) < 1).streets).toEqual([]);
    const r = layBorders([sub('a', box(0, 0, 500, 400)), sub('b', box(500, 0, 1000, 400)), sub('c', box(0, 400, 1000, 800))], 18, none);
    expect(r.streets).toHaveLength(3);
    expect(total(r)).toBeCloseTo(1000 * 800, 0);
  });

  it('leaves nothing of a sliver no wider than its street', () => {
    const r = layBorders([sub('a', box(0, 0, 500, 400)), sub('b', box(500, 0, 508, 400))], 18, none);
    expect(r.rest[1]).toEqual([]);
    expect(total(r)).toBeCloseTo(508 * 400, 0);
  });
  it('lays no whole street where only part of an edge is on open land', () => {
    // b's long side faces a for half its length, and Undeveloped c for the rest
    const r = layBorders([sub('a', box(0, 0, 500, 400)), sub('b', box(500, 0, 1000, 800)), { ...sub('c', box(0, 400, 500, 800)), developed: false }], 18, none);
    const lines = r.streets.map(st => ({ edge: st.edge, z: st.line.map(p => p[1]).sort((x, y) => x - y) }));
    expect(lines.find(l => !l.edge)!.z).toEqual([0, 400]);
    expect(lines.filter(l => l.edge).every(l => l.z[0] >= 380)).toBe(true);
  });

  it('lays none for a hairline along a neighbor’s edge', () => {
    const b: MultiPolygon = [[[[500, 0], [1000, 0], [1000, 400], [500, 400], [500, 0.001], [0, 0.001], [0, 0]]]];
    const r = layBorders([sub('a', box(0, 0.001, 500, 400)), { ...sub('b', b) }, { ...sub('c', box(0, -400, 1000, 0)), developed: false }], 18, none);
    const along = r.streets.filter(st => st.edge && st.line.every(p => Math.abs(p[1]) < 20));
    expect(along.map(st => st.along).sort()).toEqual([[0], [1]]);
    expect(along.find(st => st.along[0] === 1)!.line.every(p => p[0] >= 480)).toBe(true);
  });

  it('lays one street where a hairline of its own lies along a sub-district’s edge', () => {
    const apart: MultiPolygon = [...box(0, 0, 499.9, 400), [[[499.9, 0], [500, 0], [499.9, 400]]]];
    const spike: MultiPolygon = [[[[0, 0], [499.9, 0], [499.9, 399.9], [499.95, 0], [500, 0], [499.9, 400], [0, 400]]]];
    for (const a of [apart, spike]) expect(layBorders([sub('a', a), sub('b', box(500, 0, 1000, 400), { parent: 'q' })], 18, none).streets).toHaveLength(1);
  });

  it('leaves a border to an arterial that runs beside it, and turns to meet one it comes up to', () => {
    const subs = [sub('a', box(0, 0, 500, 1000)), sub('b', box(500, 0, 1000, 1000))];
    expect(layBorders(subs, 18, none, { lines: [[[525, 0], [525, 1000]]], half: 12.5 }).streets).toEqual([]);
    const slant: Point2[] = [[700, 0], [500, 1000]], met = layBorders(subs, 18, none, { lines: [slant], half: 12.5 }).streets;
    expect(met).toHaveLength(1);
    const { line } = met[0];
    expect(Math.min(...[line[0], line.at(-1)!].map(p => footOn(slant, p).d))).toBeLessThan(1);
    expect(stretchesBeside(line, [slant], 36, 18)).toEqual([]);
  });

  it('turns a street that comes up to an arterial at a slant, on whoever’s land that is, and leaves one that’s square enough', () => {
    // the arterial crosses under a border at 30°, along the far edge of both
    const road = (deg: number): Point2[] => [[500 - 900, 1000 + 900 / Math.tan((deg * Math.PI) / 180)], [500 + 900, 1000 - 900 / Math.tan((deg * Math.PI) / 180)]];
    const met = (deg: number) => {
      const [p, q] = road(deg), at = (x: number) => p[1] + ((x - p[0]) / (q[0] - p[0])) * (q[1] - p[1]), gap = 12.5 / Math.sin((deg * Math.PI) / 180);
      const under = (x0: number, x1: number, parent: string): Bordering => sub(parent + x0, [[[[x0, -2000], [x1, -2000], [x1, at(x1) - gap], [x0, at(x0) - gap]]]], { parent });
      const subs = [under(0, 500, 'p'), under(500, 1000, 'q')], r = layBorders(subs, 18, x => Math.abs(footOn([p, q], x).d - 12.5) < 1, { lines: [[p, q]], half: 12.5 });
      expect(r.streets).toHaveLength(1);
      expect(total(r)).toBeCloseTo(subs.reduce((t, x) => t + area(x.fp), 0), 0);
      const l = r.streets[0].line, line = footOn([p, q], l[0]).d < 1 ? [...l].reverse() : l, a = line.at(-2)!, b = line.at(-1)!;
      expect(footOn([p, q], b).d).toBeLessThan(1);
      const u = [b[0] - a[0], b[1] - a[1]], v = [q[0] - p[0], q[1] - p[1]];
      return (Math.acos(Math.abs(u[0] * v[0] + u[1] * v[1]) / Math.hypot(u[0], u[1]) / Math.hypot(v[0], v[1])) * 180) / Math.PI;
    };
    expect(met(30)).toBeCloseTo(60, 0);
    expect(met(55)).toBeCloseTo(55, 0);
  });

  it('lays no stub from an arterial to nowhere', () => {
    const at = (p: Point2) => Math.abs(p[1]) < 1, arterials = { lines: [[[-500, -12.5], [1500, -12.5]] as Point2[]], half: 12.5 };
    expect(layBorders([sub('a', box(0, 0, 500, 50)), sub('b', box(500, 0, 1000, 50))], 18, at, arterials).streets).toEqual([]);
    expect(layBorders([sub('a', box(0, 0, 500, 200)), sub('b', box(500, 0, 1000, 200))], 18, at, arterials).streets).toHaveLength(1);
  });
});
