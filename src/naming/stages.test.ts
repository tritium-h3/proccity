import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { walk } from '../doc/tree.js';
import type { RegionNode } from '../doc/types.js';
import { generate } from '../pipeline/generate.js';
import { STAGES } from '../stages/index.js';
import { together } from '../stages/blocks/together.js';

const through = (stageId: string, site: { stems?: string[]; familiarity?: number } = {}, seed = 1) => {
  const base = createCityDoc({ name: 'n', seed, now: 'n', id: 'o', stages: STAGES });
  return generate({ doc: { ...base, site: { ...base.site, ...site }, generatedThrough: STAGES.findIndex(s => s.id === stageId) }, fromStage: 0, stages: STAGES }).tree;
};
const nodes = (t: RegionNode, f: (n: RegionNode) => boolean) => { const out: RegionNode[] = []; walk(t, n => { if (f(n)) out.push(n); }); return out; };


type Line = { name?: string; points: [number, number][] };
/** Pairs of differently named lines whose ends face each other in line (within 3 m sideways) across
 *  a gap up to `gap` (a crossed road), running straight on (under 30°), with no third end within 20 m
 *  of either (there, another street may rightly take the name on). */
function brokenRuns(lines: Line[], gap: number): string[] {
  const ends = lines.flatMap(l => {
    const p = l.points, dir = (a: [number, number], b: [number, number]) => { const L = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [(a[0] - b[0]) / L, (a[1] - b[1]) / L]; };
    const far = (i: number, st: number) => { let j = i + st; while (j + st >= 0 && j + st < p.length && Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]) < 40) j += st; return p[j]; };
    return [{ l, p: p[0], out: dir(p[0], far(0, 1)) }, { l, p: p[p.length - 1], out: dir(p[p.length - 1], far(p.length - 1, -1)) }];
  });
  const near = (f: typeof ends[0], e: typeof ends[0]) => Math.hypot(f.p[0] - e.p[0], f.p[1] - e.p[1]) <= 20;
  const out: string[] = [];
  for (const a of ends) for (const b of ends) {
    if (a.l.name === b.l.name || a.l.name! > b.l.name!) continue;
    const dx = b.p[0] - a.p[0], dz = b.p[1] - a.p[1], d = Math.hypot(dx, dz);
    if (d > gap || d < 3 || Math.abs(a.out[0] * dz - a.out[1] * dx) > 3 || a.out[0] * dx + a.out[1] * dz <= 0) continue;
    if (-(a.out[0] * b.out[0] + a.out[1] * b.out[1]) > Math.cos(Math.PI / 6) && !ends.some(f => f !== a && f !== b && (near(f, a) || near(f, b)))) out.push(`${a.l.name} / ${b.l.name}`);
  }
  return out;
}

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
  it('carries a name on through corners and straight joins (the owner: through turns too)', () => {
    const roads = tree.data!.roads! as Line[];
    // Two pieces meeting alone are one road whatever the angle: no lone meeting changes name.
    const lone = roads.flatMap(a => roads.filter(b => b.name !== a.name && [a.points[0], a.points.at(-1)!].some(p => [b.points[0], b.points.at(-1)!].some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3)
      && roads.filter(c => [c.points[0], c.points.at(-1)!].some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 3)).length === 2)));
    expect(lone).toEqual([]);
  });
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
  it('carries a name on where streets line up across a junction (the owner: names stopped at crossroads)', () => {
    // Across a road up to an arterial's width plus a local road's (25 + 12 m at the defaults).
    expect(brokenRuns(tree.data!.streets! as Line[], 37)).toEqual([]);
  });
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

describe('place names (seed 5, 10 km)', () => {
  const tree = through('lots', {}, 5);
  const named = nodes(tree, x => x.kind === 'lot' && typeof x.attrs.placeName === 'string');
  it('names every park, school and wood its sub-districts set aside, and no farmland', () => {
    const aside = new Set(nodes(tree, x => x.kind === 'block' && !!x.data?.aside && x.data.aside.zone !== 'AG' && x.data.aside.zone === x.attrs['block.zone']).map(b => b.id)), lots = nodes(tree, x => x.kind === 'lot' && aside.has(x.id.split('/').slice(0, -1).join('/')));
    expect(lots.length).toBeGreaterThan(500);
    expect(lots.filter(l => typeof l.attrs.placeName !== 'string').map(l => l.attrs['lot.use'])).toEqual([]);
    expect(named.some(l => ['field', 'pasture', 'orchard', 'farmhouse'].includes(String(l.attrs['lot.use'])))).toBe(false);
  });
  it('gives no two places one name, but for open land across a street', () => {
    const bySub = new Map<string, RegionNode[]>();
    for (const b of nodes(tree, x => x.kind === 'block' && x.data?.aside?.zone === 'OS')) { const k = b.id.split('/').slice(0, -1).join('/'); bySub.set(k, [...(bySub.get(k) ?? []), b]); }
    const place = new Map([...bySub.values()].flatMap(bs => [...together(bs.map(b => ({ id: b.id, fp: b.geometry.footprint })))]));
    const where = new Map<string, Set<string>>();
    for (const l of named) { const k = String(l.attrs.placeName); where.set(k, (where.get(k) ?? new Set()).add(['woods', 'meadow', 'shore'].includes(String(l.attrs['lot.use'])) ? place.get(l.id.split('/').slice(0, -1).join('/')) ?? l.id : l.id)); }
    expect([...where].filter(([, s]) => s.size > 1).map(([k]) => k)).toEqual([]);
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
