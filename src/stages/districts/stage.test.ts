import { cityKernel } from '../kernel.js';
import { DISTRICTS_NAMES } from './stage.js';
import { TERRAIN_NAMES } from '../terrain/stage.js';
import { byName } from '../settings.js';
import { describe, it, expect } from 'vitest';
import { createSite } from '../../doc/create.js';
import { ancestry, attachChildren, leaves } from '../../doc/tree.js';
import type { Override, Point2, RegionNode, Settings } from '../../doc/types.js';
import { checkPartition } from '../../grammar/partition.js';
import { area, containsPoint } from '../../grammar/polygon.js';
import { createRng } from '../../pipeline/seeds.js';
import { defaultsFor, resolveAttr } from '../settings.js';
import { terrain } from '../terrain/stage.js';
import { allowedOn, RANGE, TYPES, type DistrictType, type TerrainKind } from './rules.js';
import { districts } from './stage.js';
import { LARGE_SCALE, SMALL_SCALE } from '../testing.js';

const LAND = new Set(['flat', 'slope', 'hills']);
// Clipper rounds each place a cut crosses a region edge to the millimeter, kinking outlines by
// up to about a millimeter over their length: 0.2–0.3 m² on a 26 ha region cut a dozen ways,
// over the default 1e-6. So allow 1 mm per meter of the districts' outlines (and 0.01 m² for
// folds already in terrain outlines, which terrain's site-wide check allows).
const perimeter = (n: RegionNode) => n.geometry.footprint.flat().reduce((s, ring) => s + ring.reduce((t, p, i) => t + Math.hypot(p[0] - ring[(i + 1) % ring.length][0], p[1] - ring[(i + 1) % ring.length][1]), 0), 0);
const partition = (r: RegionNode, kids: RegionNode[]) => {
  const tol = Math.max(0.01, 0.001 * kids.reduce((s, k) => s + perimeter(k), 0));
  return checkPartition(r.geometry, kids.map(k => k.geometry), Math.max(1e-6, tol / area(r.geometry.footprint))).problems;
};
const terrainCache = new Map<string, RegionNode>();

function withTerrain(over: Partial<Settings>, seed: number): RegionNode {
  const key = JSON.stringify([over, seed]);
  if (!terrainCache.has(key)) {
    const site = createSite(2000);
    const settings = { ...defaultsFor(terrain.settings), ...SMALL_SCALE.terrain, ...byName(over, TERRAIN_NAMES) } as Settings;
    const out = terrain.run({ tree: site, leaves: leaves(site), settings, rng: createRng(seed), attr: (n, k) => resolveAttr(ancestry(site, n.id), k, settings), overridesForStage: [] });
    terrainCache.set(key, attachChildren(site, out.children));
  }
  return terrainCache.get(key)!;
}

function run(over: Partial<Settings> = {}, seed = 1, terrainOver: Partial<Settings> = {}, overrides: Override[] = []) {
  const tree = withTerrain(terrainOver, seed);
  const settings = { ...defaultsFor(districts.settings), ...SMALL_SCALE.districts, ...byName(over, DISTRICTS_NAMES) } as Settings;
  const out = districts.run({ tree, leaves: leaves(tree), settings, rng: createRng(seed * 7 + 1), attr: (n, k) => resolveAttr(ancestry(tree, n.id), k, settings), overridesForStage: overrides });
  const regions = tree.children;
  const all = [...out.children.values()].flat();
  return { tree, regions, out, all, settings };
}

const typeOf = (d: RegionNode) => d.attrs['district.type'] as DistrictType;
const at = (all: RegionNode[], p: Point2) => all.find(d => containsPoint(d.geometry.footprint, p))!;
const set = (anchor: Point2, type: string, id = 'o1'): Override => ({ id, stage: 'districts', kind: 'district', anchor, settings: { 'district.type': type }, createdAt: '2026-12-31T00:00:00.000Z' });
/** a point well inside a cell */
const inside = (c: { footprint: RegionNode['geometry']['footprint'] }): Point2 => { const ring = c.footprint[0][0]; return [ring.reduce((s, p) => s + p[0], 0) / ring.length, ring.reduce((s, p) => s + p[1], 0) / ring.length]; };

describe('districts stage', () => {
  it('divides every land region and leaves water alone', () => {
    const { regions, out } = run();
    for (const r of regions) {
      const kids = out.children.get(r.id) ?? [];
      if (!LAND.has(r.kind)) { expect(kids, r.id).toEqual([]); continue; }
      expect(kids.length, r.id).toBeGreaterThan(0);
      expect(partition(r, kids), r.id).toEqual([]);
      if (r.kind === 'hills') expect(kids).toHaveLength(1);
      for (const k of kids) expect(k.id.startsWith(`${r.id}/district:`)).toBe(true);
    }
  });

  it('has every type, each where the terrain allows it, its cells within its density', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { all, out } = run({}, seed);
      expect(out.data!.get('site')!.stats!.missing, `seed ${seed}`).toBe(0);
      expect(new Set(all.map(typeOf)), `seed ${seed}`).toEqual(new Set(TYPES));
      for (const d of all) {
        expect(allowedOn(typeOf(d), d.attrs.terrain as TerrainKind), `seed ${seed} ${d.id}`).toBe(true);
        expect(d.data!.cells!.length).toBeGreaterThan(0);
        for (const c of d.data!.cells!) expect(RANGE[typeOf(d)], `seed ${seed} ${d.id}`).toContain(c.step);
      }
    }
  });

  it('has one downtown, small', () => {
    for (const seed of [1, 2, 3]) {
      const { all } = run({}, seed), core = all.filter(d => typeOf(d) === 'financial'), land = all.reduce((s, d) => s + area(d.geometry.footprint), 0);
      expect(core.map(d => d.attrs.anchor), `seed ${seed}`).toEqual(['main']);
      expect(area(core[0].geometry.footprint) / land, `seed ${seed}`).toBeLessThan(0.045);
    }
  });

  it('has no city tier at growth 0', () => {
    const types = run({ growth: 0 }).all.map(d => d.attrs['district.type']);
    for (const t of ['low-urban', 'urban', 'financial']) expect(types).not.toContain(t);
  });

  it('is deterministic and varies by seed', () => {
    const types = (seed: number) => run({}, seed).all.map(d => `${d.id}=${d.attrs['district.type']}`);
    expect(types(1)).toEqual(types(1));
    expect(types(1)).not.toEqual(types(2));
  });

  it('takes a type set on a cell as a seed, and leaves the far side of the city alone', () => {
    const { all } = run(), cells = all.flatMap(d => d.data!.cells!.map(c => ({ d, p: inside(c), c }))).filter(({ c, p }) => containsPoint(c.footprint, p));
    const pick = cells.find(({ d }) => typeOf(d) === 'suburban' && d.attrs.terrain === 'flat')!;
    const after = run({}, 1, {}, [set(pick.p, 'financial')]).all;
    expect(typeOf(at(after, pick.p))).toBe('financial');
    const moved = cells.filter(({ d, p }) => typeOf(at(after, p)) !== typeOf(d));
    expect(moved.length).toBeLessThan(0.4 * cells.length);
    const far = Math.max(...cells.map(({ p }) => Math.hypot(p[0] - pick.p[0], p[1] - pick.p[1])));
    expect(moved.filter(({ p }) => Math.hypot(p[0] - pick.p[0], p[1] - pick.p[1]) > 0.75 * far).length).toBeLessThanOrEqual(2);
  });

  it('takes two seeds in what was one district', () => {
    const { all } = run(), d = all.find(x => x.data!.cells!.length > 2 && x.attrs.terrain === 'flat')!, [a, , b] = d.data!.cells!.map(inside);
    const after = run({}, 1, {}, [set(a, 'rural', 'o1'), set(b, 'urban', 'o2')]).all;
    expect([typeOf(at(after, a)), typeOf(at(after, b))]).toEqual(['rural', 'urban']);
  });

  it('refuses dense types on slopes, and says so', () => {
    const { all } = run(), slope = all.find(d => d.attrs.terrain === 'slope')!, p = inside(slope.data!.cells![0]), tree = withTerrain({}, 1);
    const kernel = cityKernel({ tree, overrides: [set(p, 'financial', 'o2')], seed: 0 });
    const settings = { ...defaultsFor(districts.settings), ...SMALL_SCALE.districts } as Settings;
    const out = [...districts.run({ tree, leaves: leaves(tree), settings, rng: createRng(8), attr: (n, k) => resolveAttr(ancestry(tree, n.id), k, settings), overridesForStage: [], kernel }).children.values()].flat();
    expect(typeOf(at(out, p))).not.toBe('financial');
    expect(kernel.report()).toMatchObject([{ override: 'o2', own: true, missed: 1, held: 0 }]);
    expect(typeOf(at(run({}, 1, {}, [set(p, 'suburban', 'o3')]).all, p))).toBe('suburban');
  });

  it('survives extremes with the partition intact', () => {
    const cases: [Partial<Settings>, Partial<Settings>][] = [
      [{}, { relief: 400, hilliness: 1 }], [{ districtSize: 2 }, {}], [{ districtSize: 30 }, {}],
      [{ settlements: 8 }, {}], [{ settlements: 1 }, {}], [{ growth: 1 }, {}],
    ];
    for (const [over, terr] of cases) {
      const { regions, out, all } = run(over, 2, terr);
      for (const r of regions.filter(rr => LAND.has(rr.kind))) {
        expect(partition(r, out.children.get(r.id) ?? []), JSON.stringify([over, terr])).toEqual([]);
      }
      expect(all.length).toBeGreaterThan(0);
    }
  }, 120_000);

  it('keeps the same structure at 30 km', () => {
    for (const seed of [1, 2]) {
      const site = createSite(30000);
      const ts = { ...defaultsFor(terrain.settings), ...LARGE_SCALE.terrain } as Settings;
      const tree = attachChildren(site, terrain.run({ tree: site, leaves: leaves(site), settings: ts, rng: createRng(seed), attr: (n, k) => resolveAttr(ancestry(site, n.id), k, ts), overridesForStage: [] }).children);
      const ds = { ...defaultsFor(districts.settings), ...LARGE_SCALE.districts } as Settings;
      const all = [...districts.run({ tree, leaves: leaves(tree), settings: ds, rng: createRng(seed * 7 + 1), attr: () => undefined, overridesForStage: [] }).children.values()].flat();
      const small = run({}, seed).all;
      expect(Math.abs(all.length - small.length), `seed ${seed}: ${all.length} vs ${small.length}`).toBeLessThanOrEqual(0.25 * small.length);
      expect(all.filter(d => d.attrs.anchor === 'main').map(d => d.attrs['district.type'])).toEqual(['financial']);
    }
  }, 120_000);

  it('makes nothing without terrain', () => {
    const site = createSite(2000);
    const settings = { ...defaultsFor(districts.settings), ...SMALL_SCALE.districts } as Settings;
    const out = districts.run({ tree: site, leaves: leaves(site), settings, rng: createRng(1), attr: () => undefined, overridesForStage: [] });
    expect([...out.children.values()].flat()).toEqual([]);
  });
});
