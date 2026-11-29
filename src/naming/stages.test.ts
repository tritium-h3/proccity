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
