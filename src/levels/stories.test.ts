import { describe, expect, it } from 'vitest';
import { blockStream } from '../stages/layout/rows.js';
import { derive, nodes, Refusal } from './derive.js';
import { sampleFootprint } from './footprint.js';
import { DECK, heightNeeds, STORY, usesOf, withStories, type Use } from './stories.js';
import { appearance } from './building.js';
import { ZONE_CODES } from './layout.js';
import type { Decisions, Context, Declaration, Declared, Given } from './types.js';

const fp = sampleFootprint(20, 16);
const context: Context = { sides: fp.map((_, i) => ({ facing: i ? 'neighbor' as const : 'street-L' as const, distance: 5 })), entrances: [] };
const user = (value: Declared): Declaration[] => [{ value, by: 'user', id: 'u', depth: 5 }];
const tower = (zone: string, height: number, said: Record<string, Declared> = {}, seed = 1) => {
  const given: Given = { 'block.zone': zone, 'building.role': 'main', 'building.style': 'concrete', ...Object.fromEntries(Object.entries(said).map(([k, v]) => [k, user(v)])) };
  const { tree } = derive('building', { footprint: fp, context, height, plinth: 0.4, given, rng: blockStream(seed, zone) });
  const all = [...nodes(tree)], stories = all.filter(n => n.rule === 'story'), size = (r: string) => { const n = all.find(x => x.rule === r); return n ? n.shape.high - n.shape.low : 0; };
  const count = (u: Use) => stories.filter(n => n.attrs['stack.use'] === u).length;
  return { counts: [count('shop'), count('office'), count('home')], stories: stories.map(n => ({ use: n.attrs['stack.use'] as Use, h: n.shape.high - n.shape.low })), roof: size('roof'), air: size('airspace'), parapet: Number(all.find(n => n.rule === 'roof')!.attrs['roof.parapet']) };
};

describe('a flat-roofed building’s height', () => {
  const zones = ['HC', 'HCR', 'HCO', 'HO', 'MR', 'MCR', 'MC', 'UCO', 'UCOR', 'UCR', 'LO'];

  it('is exactly its stories, its roof and its airspace, every story in its range', () => {
    for (const zone of zones) for (let seed = 1; seed <= 25; seed++) {
      const height = 5 + ((seed * 7.5) % 90), t = tower(zone, height, {}, seed);
      expect(t.stories.reduce((a, s) => a + s.h, 0) + t.roof + t.air).toBeCloseTo(height, 4);
      for (const s of t.stories) { expect(s.h).toBeGreaterThanOrEqual(STORY[s.use][0] - 1e-6); expect(s.h).toBeLessThanOrEqual(STORY[s.use][1] + 1e-6); }
      const uses = usesOf(zone), order = t.stories.map(s => uses.indexOf(s.use));
      expect([...order].sort((a, b) => a - b)).toEqual(order);
    }
  });

  it('is filled when nothing else is declared, wherever stories can add up to it', () => {
    // (from four stories up, whatever the use, some number of them reaches any height)
    for (const zone of zones) for (let seed = 1; seed <= 25; seed++) {
      const t = tower(zone, 22 + seed * 4.5, {}, seed);
      expect(t.air, `${zone} ${seed}`).toBeLessThan(0.02);
      expect(t.roof - DECK - t.parapet, `${zone} ${seed}`).toBeLessThan(0.11);
      usesOf(zone).forEach(u => expect(t.stories.some(s => s.use === u), `${zone} ${u}`).toBe(true));
    }
  });

  it('holds the stories declared, and leaves airspace over them', () => {
    const t = tower('MR', 20, { 'stack.home-stories': 3 });
    expect(t.counts).toEqual([0, 0, 3]);
    expect(t.air).toBeCloseTo(20 - 3 * 3.2 - 1.5, 4);
  });

  it('fills the rest with the other uses', () => {
    for (let seed = 1; seed <= 10; seed++) {
      const t = tower('UCOR', 40, { 'stack.home-stories': 3 }, seed);
      expect(t.counts[2]).toBe(3);
      expect(t.air).toBeLessThan(0.02);
    }
  });

  it('can do without a use its zone allows, but not without any story', () => {
    const t = tower('HCO', 15, { 'stack.office-stories': 0 });
    expect(t.counts[1]).toBe(0);
    expect(t.counts[0]).toBeGreaterThan(2);
    expect(() => tower('MR', 15, { 'stack.home-stories': 0 })).toThrow(Refusal);
  });

  it('keeps to a range declared for a count, and refuses more than fit', () => {
    for (let seed = 1; seed <= 10; seed++) expect(tower('HCR', 14, { 'stack.shop-stories': { min: 0, max: 1 } }, seed).counts[0]).toBe(1);
    expect(() => tower('HCR', 12, { 'stack.home-stories': 6 })).toThrow(Refusal);
  });

  it('takes a story height and a parapet declared', () => {
    const t = tower('MR', 16, { 'stack.home-height': 3, 'roof.parapet': 0.5 });
    expect(t.stories.every(s => Math.abs(s.h - 3) < 1e-6)).toBe(true);
    expect(t.parapet).toBe(0.5);
  });
});

describe('a building from afar', () => {
  const given: Given = { 'block.zone': 'UCOR', 'building.role': 'main', 'building.style': 'glass' };
  const { decisions, tree } = derive('building', { footprint: fp, context, height: 60, plinth: 0, given, rng: blockStream(3, 'x') }), all = { ...given, ...decisions } as Decisions;
  it('is as high as it’s built', () => {
    const roof = [...nodes(tree)].find(n => n.rule === 'roof')!;
    expect(appearance(all).top).toBeCloseTo(roof.shape.low + DECK + Number(decisions['roof.parapet']), 4);
    expect(appearance({ ...all, 'stack.office-stories': 0 }).top).toBeGreaterThan(0);
  });
  it('is as high as planned where a story count isn’t stored', () => {
    const { 'stack.home-stories': _, ...before } = all;
    expect(appearance(before).top).toBeUndefined();
  });
});

describe('the height stories need', () => {
  const c = { min: 4, max: 150, step: 0.5, usual: [8, 13] as [number, number] };
  const of = (zone: string, said: Record<string, Declared>) => withStories(c, heightNeeds(zone, n => said[n]));
  it('is the usual one with nothing declared', () => { expect(of('HCR', {})).toMatchObject({ usual: c.usual, max: c.max }); });
  it('always holds one story and its roof, whatever the zone', () => {
    for (const zone of ZONE_CODES) {
      const low = withStories({ min: 4, max: 8, step: 0.5, fallback: 5, usual: [4, 8] }, heightNeeds(zone, () => undefined)) as typeof c;
      expect(low.usual[0]).toBe(low.min);
      expect(low.min).toBe(usesOf(zone).every(u => u === 'shop') ? 5 : usesOf(zone).includes('home') ? 4 : 4.5);
      expect(() => tower(zone, low.min, {})).not.toThrow();
    }
  });
  it('follows the stories past the usual, and leaves no airspace', () => {
    const r = of('HCR', { 'stack.shop-stories': 1, 'stack.home-stories': 6 }) as typeof c;
    expect(r.min).toBeGreaterThanOrEqual(4 + 6 * 2.8 + 0.6);
    for (const h of r.usual) expect(tower('HCR', h, { 'stack.shop-stories': 1, 'stack.home-stories': 6 }).air).toBeLessThan(0.02);
  });
  it('comes down to a few stories', () => {
    const r = of('MR', { 'stack.home-stories': 1 }) as typeof c;
    expect(r.usual[1]).toBeLessThanOrEqual(4.7);
  });
});

describe('a house’s height', () => {
  const plot = sampleFootprint(12, 9), around: Context = { sides: plot.map((_, i) => ({ facing: i ? 'neighbor' as const : 'street-L' as const, distance: 5 })), entrances: [] };
  const house = (height: number, said: Record<string, Declared> = {}, seed = 1) => {
    const given: Given = { 'block.zone': 'LR', 'building.role': 'main', ...Object.fromEntries(Object.entries(said).map(([k, v]) => [k, user(v)])) };
    const { tree } = derive('building', { footprint: plot, context: around, height, plinth: 0, given, rng: blockStream(seed, 'h') }), all = [...nodes(tree)];
    const size = (r: string) => all.filter(x => x.rule === r).reduce((t, n) => t + n.shape.high - n.shape.low, 0), at = (name: string) => all.flatMap(n => n.decided).find(d => d.name === name)?.value;
    return { stories: all.filter(n => n.rule === 'story').length, walls: size('story'), roof: size('roof'), air: size('airspace'), style: at('building.style') };
  };

  it('is its stories, its roof and its airspace', () => {
    for (let seed = 1; seed <= 40; seed++) { const height = 5.5 + (seed % 14), t = house(height, {}, seed); expect(t.walls + t.roof + t.air).toBeCloseTo(height, 4); }
  });
  it('draws a style that may have the stories declared', () => {
    const styles = new Set<unknown>();
    for (let seed = 1; seed <= 30; seed++) { const t = house(14, { 'body.stories': 3 }, seed); expect(t.stories).toBe(3); styles.add(t.style); }
    expect([...styles].sort()).toEqual(['colonial', 'second-empire']);
  });
  it('leaves airspace over few stories in a tall one', () => {
    expect(house(16, { 'body.stories': 1, 'building.style': 'southwestern' }).air).toBeGreaterThan(5);
  });
});
