import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { walk } from '../doc/tree.js';
import type { RegionNode } from '../doc/types.js';
import { generate } from '../pipeline/generate.js';
import { STAGES } from '../stages/index.js';
import { defaultsFor } from '../stages/settings.js';

const through = (stageId: string, site: { stems?: string[]; familiarity?: number } = {}) => {
  const base = createCityDoc({ name: 'n', seed: 1, now: 'n', id: 'o', stages: STAGES.map(st => ({ id: st.id, defaults: defaultsFor(st.settings) })) });
  return generate({ doc: { ...base, site: { ...base.site, ...site }, generatedThrough: STAGES.findIndex(s => s.id === stageId) }, fromStage: 0, stages: STAGES }).tree;
};
const nodes = (t: RegionNode, f: (n: RegionNode) => boolean) => { const out: RegionNode[] = []; walk(t, n => { if (f(n)) out.push(n); }); return out; };

describe('terrain and district names (seed 1, 10 km)', () => {
  const tree = through('districts');
  it('names every terrain region but the sea, without duplicates', () => {
    const regions = nodes(tree, n => n.stage === 'terrain' && n.kind !== 'sea');
    expect(regions.length).toBeGreaterThan(5);
    for (const r of regions) expect(typeof r.attrs.regionName, r.id).toBe('string');
    const names = regions.map(r => String(r.attrs.regionName).toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    expect(nodes(tree, n => n.kind === 'sea').every(s => s.attrs.regionName === undefined)).toBe(true);
  });
  it('names every district, without duplicates', () => {
    const ds = nodes(tree, n => n.kind === 'district');
    for (const d of ds) expect(typeof d.attrs.districtName, d.id).toBe('string');
    const names = ds.map(d => String(d.attrs.districtName).toLowerCase());
    expect(new Set(names).size).toBe(names.length);
  });
  it('lets some names borrow from what they touch or lie in', () => {
    const ds = nodes(tree, n => n.kind === 'district');
    const byId = new Map(nodes(tree, () => true).map(n => [n.id, n]));
    const borrowed = ds.filter(d => d.attrs.nameStem && byId.get(d.id.slice(0, d.id.lastIndexOf('/')))?.attrs.nameStem === d.attrs.nameStem);
    expect(borrowed.length).toBeGreaterThan(0);
  });
  it('moves nothing: other stems, same regions and districts', () => {
    const other = through('districts', { stems: ['Union', 'Heron'], familiarity: 0.9 });
    const shape = (t: RegionNode) => nodes(t, () => true).map(n => `${n.id}:${JSON.stringify(n.geometry.footprint)}`);
    expect(shape(other)).toEqual(shape(tree));
    expect(nodes(other, n => n.kind === 'district').map(d => d.attrs.districtName)).not.toEqual(nodes(tree, n => n.kind === 'district').map(d => d.attrs.districtName));
  });
});

describe('arterial names (seed 1, 10 km)', () => {
  const tree = through('arterials');
  it('names every arterial strip after its route, one name per route, no duplicates', () => {
    const roads = tree.data?.roads ?? [];
    expect(roads.length).toBeGreaterThan(3);
    const byRoute = new Map<string, Set<string>>();
    for (const r of roads) {
      expect(typeof r.name, r.id).toBe('string');
      byRoute.set(r.route!, (byRoute.get(r.route!) ?? new Set()).add(r.name!));
    }
    for (const names of byRoute.values()) expect(names.size).toBe(1);
    const names = [...byRoute.values()].map(s => [...s][0].toLowerCase());
    expect(new Set(names).size).toBe(names.length);
    for (const n of nodes(tree, x => x.kind === 'arterial')) expect(typeof n.attrs.roadName, n.id).toBe('string');
  });
});

describe('street names (seed 1, 10 km)', () => {
  const tree = through('blocks');
  it('names every collector and local strip, one name per route, never repeating an arterial', () => {
    for (const n of nodes(tree, x => x.kind === 'collector' || x.kind === 'local')) expect(typeof n.attrs.roadName, n.id).toBe('string');
    const byRoute = new Map<string, Set<string>>();
    for (const st of tree.data?.streets ?? []) byRoute.set(st.route ?? st.id, (byRoute.get(st.route ?? st.id) ?? new Set()).add(st.name!));
    for (const names of byRoute.values()) expect(names.size).toBe(1);
    const arterial = new Set((tree.data?.roads ?? []).map(r => r.route + '|' + r.name));
    const all = [...[...byRoute.values()].map(s => [...s][0]), ...[...new Set([...arterial].map(x => x.split('|')[1]))]].map(x => x.toLowerCase());
    expect(new Set(all).size).toBe(all.length);
  });
  it('keeps one name for a route across sub-districts', () => {
    const subOf = (n: RegionNode) => n.id.split('/').slice(0, -1).join('/');
    const strips = nodes(tree, x => x.kind === 'collector' || x.kind === 'local');
    const multi = new Map<string, Set<string>>();
    for (const s of strips) multi.set(String(s.attrs.route), (multi.get(String(s.attrs.route)) ?? new Set()).add(subOf(s)));
    const crossing = [...multi.entries()].filter(([, subs]) => subs.size > 1).map(([r]) => r);
    expect(crossing.length).toBeGreaterThan(0);
    for (const r of crossing) expect(new Set(strips.filter(s => s.attrs.route === r).map(s => s.attrs.roadName)).size).toBe(1);
  });
});

describe('addresses (seed 1, 10 km)', () => {
  const tree = through('lots');
  const lots = nodes(tree, x => x.kind === 'lot');
  const names = new Set([...(tree.data?.roads ?? []), ...(tree.data?.streets ?? [])].map(r => r.name));
  it('gives every lot an address on a recorded road', () => {
    const missing = lots.filter(l => typeof l.attrs.address !== 'string');
    expect(missing.length / lots.length).toBeLessThan(0.005);
    for (const l of lots.filter(x => typeof x.attrs.address === 'string').slice(0, 2000)) {
      const m = /^(\d+) (.+)$/.exec(String(l.attrs.address));
      expect(m, String(l.attrs.address)).not.toBeNull();
      expect(names.has(m![2]), String(l.attrs.address)).toBe(true);
    }
  });
  it('addresses lots fronting an arterial on the arterial', () => {
    const arterialNames = new Set((tree.data?.roads ?? []).map(r => r.name));
    const onA = lots.filter(l => l.attrs.front === 'A');
    expect(onA.length).toBeGreaterThan(0);
    for (const l of onA) expect(arterialNames.has(String(l.attrs.address).replace(/^\d+ /, '')), String(l.attrs.address)).toBe(true);
  });
  it('never repeats an address', () => {
    const all = lots.map(l => l.attrs.address).filter(Boolean);
    expect(new Set(all).size).toBe(all.length);
  });
});
