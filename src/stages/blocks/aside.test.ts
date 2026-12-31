import { describe, expect, it } from 'vitest';
import { createRng } from '../../pipeline/seeds.js';
import type { DistrictType } from '../districts/rules.js';
import type { Wanted } from './services.js';
import { setAside, SHARES, type Plot } from './aside.js';
import type { Special } from './rules.js';

/** a grid of blocks of about 1 ha, a collector along every fifth row */
const plots = (more: (i: number, j: number) => Partial<Plot> = () => ({})): Plot[] => Array.from({ length: 100 }, (_, k) => {
  const i = k % 10, j = Math.floor(k / 10);
  return { id: `b${k}`, area: 1e4 * (0.7 + 0.06 * ((k * 7) % 11)), at: [i * 110, j * 110], along: { A: 0, C: j % 5 ? 0 : 100, L: 300 }, water: 0, open: 0, awkward: 0, grade: 0, ...more(i, j) };
});
const shareOf = (made: Map<string, { zone: Special }>, all: Plot[], z: Special) => all.filter(p => made.get(p.id)?.zone === z).reduce((t, p) => t + p.area, 0) / all.reduce((t, p) => t + p.area, 0);
const mean = (type: DistrictType, step: number, z: Special) => { const all = plots(); let t = 0; for (let s = 0; s < 40; s++) t += shareOf(setAside(type, step, all, createRng(s)), all, z); return t / 40; };

describe('what a sub-district sets aside', () => {
  it('comes to its type’s shares, on average', () => {
    for (const [type, step] of [['rural', 1], ['suburban', 5], ['town-core', 6], ['town-business', 6], ['urban', 8], ['financial', 9]] as const) for (const [z, [, dense]] of Object.entries(SHARES[type]) as [Special, [number, number]][]) {
      const got = mean(type, step, z), thin = SHARES[type][z]![0];
      expect(got, `${type} ${z}`).toBeGreaterThan(Math.min(thin, dense) - 0.02);
      expect(got, `${type} ${z}`).toBeLessThan(Math.max(thin, dense) + 0.02);
    }
  });
  it('is the same each time', () => expect(setAside('urban', 7, plots(), createRng(4))).toEqual(setAside('urban', 7, plots(), createRng(4))));
  it('leaves banks open, in any district', () => {
    for (const type of ['suburban', 'financial', 'rural'] as const) {
      const made = setAside(type, 5, plots(i => (i === 0 ? { water: 0.25 } : {})), createRng(1));
      for (let j = 0; j < 10; j++) expect(made.get(`b${j * 10}`)?.zone, type).toBe('OS');
    }
  });
  it('puts each service it’s handed on a block near where it’s wanted, utilities on a larger road', () => {
    const all = plots(), services: Wanted[] = [{ use: 'school', at: [330, 330] }, { use: 'substation', at: [700, 660] }], made = setAside('town-business', 6, all, createRng(1), { services });
    for (const { use, at } of services) {
      const mine = all.filter(p => made.get(p.id)?.use === use);
      expect(mine.length, use).toBe(1);
      expect(Math.hypot(mine[0].at[0] - at[0], mine[0].at[1] - at[1]), use).toBeLessThan(300);
    }
    expect(all.find(p => made.get(p.id)?.use === 'substation')!.along.C).toBeGreaterThan(0);
  });
  const parksOf = (all: Plot[], parkWalk: number, s = 2) => { const made = setAside('urban', 6, all, createRng(s), { parkWalk }); return all.filter(p => made.get(p.id)?.zone === 'PK'); };
  const walk = (all: Plot[], parks: Plot[]) => all.reduce((t, p) => t + p.area * Math.min(...parks.map(q => Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1]))), 0) / all.reduce((t, p) => t + p.area, 0);
  it('has parks enough for the walk asked for, and no more', () => {
    const all = plots();
    for (const m of [100, 140, 200, 300]) { const w = walk(all, parksOf(all, m)); expect(w, `${m}`).toBeLessThanOrEqual(m); expect(w, `${m}`).toBeGreaterThan(0.75 * m); }
    expect(parksOf(all, 100).length).toBeGreaterThan(parksOf(all, 200).length);
  });
  it('stops short of making most of it a park', () => { const all = plots(); expect(parksOf(all, 40).length).toBeLessThan(45); });
  it('counts a shore as somewhere to walk', () => expect(parksOf(plots(i => (i === 0 ? { water: 0.3 } : {})), 200).length).toBeLessThan(parksOf(plots(), 200).length));
  it('seldom puts one park beside another', () => {
    const all = plots(); let parks = 0, beside = 0;
    for (let s = 0; s < 20; s++) { const mine = parksOf(all, 120, s); parks += mine.length; beside += mine.filter(p => mine.some(q => q !== p && Math.hypot(p.at[0] - q.at[0], p.at[1] - q.at[1]) < 120)).length; }
    expect(beside / parks).toBeLessThan(0.15);
  });
  it('rather takes awkward blocks for parks', () => {
    const all = plots((i, j) => ({ awkward: (i * 3 + j) % 10 === 0 ? 1 : 0 })), of = (l: Plot[]) => l.filter(p => p.awkward).length / l.length;
    let got = 0;
    for (let s = 0; s < 20; s++) got += of(parksOf(all, 140, s)) / 20;
    expect(got).toBeGreaterThan(2 * of(all));
  });
  it('makes the piece left uncut a park, whatever else it would be, and needs fewer others near it', () => {
    const all = plots((i, j) => (i === 5 && j === 5 ? { area: 6.5e4, water: 0.3 } : {})), made = setAside('urban', 6, all, createRng(2), { parkWalk: 140, largePark: 6e4 });
    expect(made.get('b55')).toEqual({ zone: 'PK', use: 'park' });
    expect([...made.values()].filter(a => a.use === 'park').length).toBe(1);
    expect([setAside('urban', 6, plots(), createRng(2), { parkWalk: 140, largePark: 6e4 }).values()].flatMap(v => [...v]).some(a => a.use === 'park')).toBe(false);
  });
  it('puts no park beside one across its border, and counts it as somewhere to walk', () => {
    const all = plots(), greens: [number, number][] = [[-110, 0], [-110, 330], [-110, 660], [-110, 990]], parks = (g?: [number, number][]) => { const made = setAside('urban', 6, all, createRng(2), { parkWalk: 140, greens: g }); return all.filter(p => made.get(p.id)?.zone === 'PK'); };
    expect(parks(greens).length).toBeLessThan(parks().length);
    expect(parks(greens).some(p => greens.some(g => Math.hypot(p.at[0] - g[0], p.at[1] - g[1]) < 120))).toBe(false);
  });
  it('is all of the countryside, and all open land where a user leaves a district undeveloped', () => {
    expect([...new Set(setAside('countryside', 0, plots(), createRng(1)).values())].map(a => a.zone).sort()).toEqual(expect.arrayContaining(['AG', 'OS']));
    expect(setAside('countryside', 0, plots(), createRng(1)).size).toBe(100);
    const left = setAside('urban', 0, plots(), createRng(1));
    expect([left.size, ...new Set([...left.values()].map(a => a.zone))]).toEqual([100, 'OS']);
  });
});
