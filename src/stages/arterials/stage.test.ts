import { ARTERIALS_NAMES } from './stage.js';
import { TERRAIN_NAMES } from '../terrain/stage.js';
import { DISTRICTS_NAMES } from '../districts/stage.js';
import { byName, settingsFrom } from '../settings.js';
import { describe, it, expect } from 'vitest';
import { createCityDoc, createSite } from '../../doc/create.js';
import { groundHeightAt } from '../../doc/ground.js';
import { ancestry, attachChildren, leaves } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode, Settings } from '../../doc/types.js';
import { footOn, pointAt } from '../../grammar/line.js';
import { intersect, offsetPolygons, offsetPolyline, union } from '../../grammar/clipper.js';
import { checkPartition } from '../../grammar/partition.js';
import { area, bounds, containsPoint } from '../../grammar/polygon.js';
import { generate } from '../../pipeline/generate.js';
import { createRng } from '../../pipeline/seeds.js';
import { STAGES } from '../index.js';
import { districts } from '../districts/stage.js';
import { defaultsFor, resolveAttr } from '../settings.js';
import { terrain } from '../terrain/stage.js';
import { districtsIn, loopsOf } from './loops.js';
import { tightBends } from './smooth.js';
import { slivers } from './space.js';
import { arterials } from './stage.js';
import { LARGE_SCALE, SMALL_SCALE } from '../testing.js';

// Share of road length allowed inside Countryside land at 30 km. With gateways, a link the tree
// needs across the wilds is a road through a whole Countryside district: seed 2, whose
// developed land comes in islands, has 18% (seed 1 about 6%).
const WILD_SHARE = 0.2;

const cache = new Map<string, RegionNode>();
function upToDistricts(terrainOver: Partial<Settings>, seed: number): RegionNode {
  const key = JSON.stringify([terrainOver, seed]);
  if (!cache.has(key)) {
    const site = createSite(2000);
    const ts = { ...defaultsFor(terrain.settings), ...SMALL_SCALE.terrain, ...byName(terrainOver, TERRAIN_NAMES) } as Settings;
    let tree = attachChildren(site, terrain.run({ tree: site, leaves: leaves(site), settings: ts, rng: createRng(seed), attr: (n, k) => resolveAttr(ancestry(site, n.id), k, ts), overridesForStage: [] }).children);
    const ds = { ...defaultsFor(districts.settings), ...SMALL_SCALE.districts } as Settings;
    tree = attachChildren(tree, districts.run({ tree, leaves: leaves(tree), settings: ds, rng: createRng(seed * 7 + 1), attr: () => undefined, overridesForStage: [] }).children);
    cache.set(key, tree);
  }
  return cache.get(key)!;
}

function run(over: Partial<Settings> = {}, seed = 1, terrainOver: Partial<Settings> = {}) {
  const tree = upToDistricts(terrainOver, seed);
  const settings = { ...defaultsFor(arterials.settings), ...SMALL_SCALE.arterials, ...byName(over, ARTERIALS_NAMES) } as Settings;
  const out = arterials.run({ tree, leaves: leaves(tree), settings, rng: createRng(seed * 13 + 5), attr: () => undefined, overridesForStage: [] });
  const site = out.data!.get('site')!;
  return { tree, out, roads: site.roads!, stats: site.stats!, settings: settingsFrom(settings, ARTERIALS_NAMES) };
}

const perimeter = (mp: MultiPolygon) => mp.flat().reduce((s, ring) => s + ring.reduce((t, p, i) => t + Math.hypot(p[0] - ring[(i + 1) % ring.length][0], p[1] - ring[(i + 1) % ring.length][1]), 0), 0);
function partition(parent: RegionNode, kids: RegionNode[]) {
  const tol = Math.max(0.01, 0.001 * kids.reduce((s, k) => s + perimeter(k.geometry.footprint), 0));
  return checkPartition(parent.geometry, kids.map(k => k.geometry), Math.max(1e-6, tol / area(parent.geometry.footprint))).problems;
}
const districtsOf = (tree: RegionNode) => tree.children.flatMap(r => r.children.filter(c => c.kind === 'district'));
const band = (points: Point2[], width: number) => offsetPolyline(points, width / 2, 'round');
function samples(points: Point2[], step = 10): Point2[] {
  const out: Point2[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  if (points.length) out.push(points[points.length - 1]);
  return out;
}
function meanGrade(tree: RegionNode, pts: Point2[]) {
  let rise = 0, run = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    rise += Math.abs(groundHeightAt(tree, ...pts[i + 1]) - groundHeightAt(tree, ...pts[i]));
    run += d;
  }
  return run ? rise / run : 0;
}

describe('arterials stage', () => {
  it('partitions every district and the river', () => {
    for (const seed of [1, 2]) {
      const { tree, out } = run({}, seed);
      for (const d of districtsOf(tree)) {
        const kids = out.children.get(d.id) ?? [];
        expect(kids.length, d.id).toBeGreaterThan(0);
        expect(partition(d, kids), `seed ${seed} ${d.id}`).toEqual([]);
        for (const k of kids) expect(['arterial', 'superblock']).toContain(k.kind);
      }
      const river = tree.children.find(c => c.kind === 'river')!;
      const rk = out.children.get(river.id) ?? [];
      if (rk.length) expect(partition(river, rk), `seed ${seed} river`).toEqual([]);
    }
  });

  it('builds one connected network that reaches every district it can', () => {
    for (const seed of [1, 2, 3]) {
      const { tree, roads, stats, settings } = run({}, seed);
      const bands = roads.map(r => band(r.points, Number(settings.roadWidth)));
      const parent = roads.map((_, i) => i);
      const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
      for (let i = 0; i < roads.length; i++) for (let j = i + 1; j < roads.length; j++) if (area(intersect(bands[i], bands[j])) > 1) parent[find(i)] = find(j);
      expect(new Set(roads.map((_, i) => find(i))).size, `seed ${seed}`).toBe(1);
      const all = union(bands.flat(), []);
      const untouched = districtsOf(tree).filter(d => d.attrs['district.type'] !== 'countryside' && area(intersect(d.geometry.footprint, all)) <= 1).length;
      // Districts with only one possible link go unlinked (counted as leaves): a road into one
      // would be a dead end.
      expect(untouched, `seed ${seed}`).toBeLessThanOrEqual(stats.unreachable + stats.leaves);
    }
  });

  it('leaves the site through the requested exits, over land', () => {
    const { tree, roads, stats } = run({ exits: 3 });
    const b = bounds(tree.geometry.footprint);
    const exits = roads.filter(r => r.exit);
    // At least the requested number; a district with no other second link may take another.
    expect(stats.exits).toBeGreaterThanOrEqual(3);
    expect(exits.length).toBeGreaterThanOrEqual(3);
    for (const e of exits) {
      const [x, z] = e.points[0];
      expect(Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z)).toBeLessThan(1);
    }
  });

  it('keeps off the sea and ponds, and bridges the river', () => {
    for (const seed of [1, 2]) {
      const { tree, out, roads } = run({}, seed);
      const deep = offsetPolygons(tree.children.filter(c => c.kind === 'sea' || c.kind === 'pond').flatMap(c => c.geometry.footprint), -5);
      for (const r of roads) for (const p of samples(r.points)) expect(containsPoint(deep, p), `seed ${seed} ${r.id} at ${p}`).toBe(false);
      const river = tree.children.find(c => c.kind === 'river')!;
      const crosses = roads.some(r => samples(r.points).some(p => containsPoint(river.geometry.footprint, p)));
      if (crosses) expect((out.children.get(river.id) ?? []).some(k => k.kind === 'bridge')).toBe(true);
    }
  });

  it('reports every tight curve and sliver it leaves', () => {
    for (const seed of [1, 2]) {
      const { tree, roads, stats, settings } = run({}, seed);
      expect(roads.reduce((s, r) => s + tightBends(r.points, Number(settings.curveRadius)), 0)).toBeLessThanOrEqual(stats.tightCurves);
      const all = union(roads.flatMap(r => band(r.points, Number(settings.roadWidth))), []);
      let count = 0;
      for (const d of districtsOf(tree)) {
        if (slivers(d.geometry.footprint, [], Number(settings.usableWidth)).length) continue; // thin already
        if (area(intersect(d.geometry.footprint, all)) <= 1) continue;
        count += slivers(d.geometry.footprint, all, Number(settings.usableWidth)).length;
      }
      expect(count, `seed ${seed}`).toBeLessThanOrEqual(stats.slivers);
    }
  });

  it('follows the terrain', () => {
    // On steep land, that is: at a gentle grade the straight way is as good.
    const all = [2, 5, 6, 7, 8, 9].map(seed => run({}, seed, { relief: 250, hilliness: 0.8 }));
    // Weighted by length: tees and joins are short links that take the nearest road, so they
    // can't wind, and a per-road mean counted a 300 m tee like a 3 km through road. (Tees that
    // wound further to reach their own district's roads closed small rings.)
    const len = (ps: Point2[]) => ps.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - ps[i][0], q[1] - ps[i][1]), 0);
    const climbed = (of: (r: (typeof all)[number]['roads'][number]) => Point2[]) => all.reduce((t, { tree, roads }) => t + roads.reduce((s, r) => s + len(r.points) * meanGrade(tree, samples(of(r))), 0) / roads.reduce((s, r) => s + len(r.points), 0), 0);
    const along = climbed(r => r.points), straight = climbed(r => [r.points[0], r.points[r.points.length - 1]]);
    expect(along).toBeLessThan(0.92 * straight);
  }, 120_000);

  it('climbs less steeply with a lower max grade', () => {
    const over12 = (r: ReturnType<typeof run>) => r.roads.reduce((s, road) => {
      const pts = samples(road.points);
      let m = 0;
      for (let i = 0; i + 1 < pts.length; i++) {
        const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        if (d > 0 && Math.abs(groundHeightAt(r.tree, ...pts[i + 1]) - groundHeightAt(r.tree, ...pts[i])) / d > 0.12) m += d;
      }
      return s + m;
    }, 0);
    const steep = { relief: 300, hilliness: 0.8 };
    // (over several cities: in one, a road may go another way altogether)
    const all = (maxGrade: number) => [1, 2, 3, 4, 5, 6, 7, 8].reduce((t, seed) => t + over12(run({ maxGrade }, seed, steep)), 0);
    expect(all(4)).toBeLessThan(0.9 * all(12));
  }, 120_000);

  it('leaves the site square-on and keeps off the site edge', () => {
    let exits = 0, square = 0; // (one has a pond right ahead)
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { tree, roads } = run({}, seed);
      const b = bounds(tree.geometry.footprint);
      const edgeDist = (p: Point2) => Math.min(p[0] - b.minX, b.maxX - p[0], p[1] - b.minZ, b.maxZ - p[1]);
      for (const e of roads.filter(r => r.exit)) {
        const [a, c] = [e.points[0], samples(e.points).find(p => Math.hypot(p[0] - e.points[0][0], p[1] - e.points[0][1]) >= 30)!];
        const inward = edgeDist(c) - edgeDist(a);
        exits++; if (inward / Math.hypot(c[0] - a[0], c[1] - a[1]) > Math.cos(10 * Math.PI / 180)) square++;
      }
      let near = 0, total = 0;
      for (const r of roads.filter(rr => !rr.exit)) for (const p of samples(r.points)) { total++; if (edgeDist(p) < 15) near++; }
      expect(near / total, `seed ${seed}`).toBeLessThan(0.02);
    }
    expect(square).toBeGreaterThanOrEqual(exits - 1);
    expect(exits).toBeGreaterThan(12);
  });

  it('only makes bridges where roads cross the river', () => {
    for (const seed of [1, 4]) {
      const { tree, out, roads } = run({}, seed);
      const river = tree.children.find(c => c.kind === 'river')!;
      const bridges = (out.children.get(river.id) ?? []).filter(k => k.kind === 'bridge');
      let crossings = 0;
      for (const r of roads) {
        let was = false;
        for (const p of samples(r.points, 2)) { const wet = containsPoint(river.geometry.footprint, p); if (wet && !was) crossings++; was = wet; }
      }
      expect(bridges.length, `seed ${seed}`).toBeLessThanOrEqual(crossings);
      for (const br of bridges) expect(area(br.geometry.footprint), `seed ${seed} ${br.id}`).toBeGreaterThan(100);
    }
  });

  it('handles a 30 km site at the new defaults in reasonable time', () => {
    const site = createSite(30000);
    const ts = { ...defaultsFor(terrain.settings), ...LARGE_SCALE.terrain } as Settings;
    let tree = attachChildren(site, terrain.run({ tree: site, leaves: leaves(site), settings: ts, rng: createRng(3), attr: (n, k) => resolveAttr(ancestry(site, n.id), k, ts), overridesForStage: [] }).children);
    tree = attachChildren(tree, districts.run({ tree, leaves: leaves(tree), settings: { ...defaultsFor(districts.settings), ...LARGE_SCALE.districts } as Settings, rng: createRng(22), attr: () => undefined, overridesForStage: [] }).children);
    const out = arterials.run({ tree, leaves: leaves(tree), settings: { ...defaultsFor(arterials.settings), ...LARGE_SCALE.arterials } as Settings, rng: createRng(44), attr: () => undefined, overridesForStage: [] });
    const st = out.data!.get('site')!.stats!;
    expect(st.ms, JSON.stringify(st)).toBeLessThan(3000);
    for (const d of districtsOf(tree)) expect(partition(d, out.children.get(d.id) ?? []), d.id).toEqual([]);
  }, 120_000);

  it('crosses the river from one bank to the other, near enough square', () => {
    // (seed 30 had a bridge along the inside of a bend, back to the bank it left; seed 56 a road straightened over one)
    for (const seed of [30, 56]) {
      const { tree } = generate({ doc: { ...createCityDoc({ name: 'b', seed, now: 'n', id: 'b', stages: STAGES }), generatedThrough: STAGES.findIndex(x => x.id === 'arterials') }, fromStage: 0, stages: STAGES });
      const river = tree.children.find(n => n.kind === 'river')!.geometry.footprint, width = (2 * area(river)) / river.flat().reduce((t, r) => t + r.reduce((x, p, i) => x + Math.hypot(p[0] - r[(i + 1) % r.length][0], p[1] - r[(i + 1) % r.length][1]), 0), 0);
      for (const r of tree.data!.roads!) {
        let wet = 0, most = 0;
        for (let i = 1; i < r.points.length; i++) {
          const [a, b] = [r.points[i - 1], r.points[i]], k = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5);
          for (let j = 0; j < k; j++) { wet = containsPoint(river, [a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]) ? wet + Math.hypot(b[0] - a[0], b[1] - a[1]) / k : 0; most = Math.max(most, wet); }
        }
        expect(most, `${seed} ${r.id}`).toBeLessThan(2 * width);
      }
    }
  });

  it('at 30 km, bridges every river crossing and partitions the river', () => {
    for (const seed of [1, 2, 3]) {
      const site = createSite(30000);
      const ts = { ...defaultsFor(terrain.settings), ...LARGE_SCALE.terrain } as Settings;
      let tree = attachChildren(site, terrain.run({ tree: site, leaves: leaves(site), settings: ts, rng: createRng(seed), attr: (n, k) => resolveAttr(ancestry(site, n.id), k, ts), overridesForStage: [] }).children);
      tree = attachChildren(tree, districts.run({ tree, leaves: leaves(tree), settings: { ...defaultsFor(districts.settings), ...LARGE_SCALE.districts } as Settings, rng: createRng(seed * 7 + 1), attr: () => undefined, overridesForStage: [] }).children);
      const as = { ...defaultsFor(arterials.settings), ...LARGE_SCALE.arterials } as Settings;
      const out = arterials.run({ tree, leaves: leaves(tree), settings: as, rng: createRng(seed * 13 + 5), attr: () => undefined, overridesForStage: [] });
      const river = tree.children.find(c => c.kind === 'river')!;
      const kids = out.children.get(river.id) ?? [];
      if (kids.length) expect(partition(river, kids), `seed ${seed}`).toEqual([]);
      // Every stretch of road over the river is on a bridge (its own, or a road it shares a
      // crossing with).
      const decks = offsetPolygons(kids.filter(k => k.kind === 'bridge').flatMap(k => k.geometry.footprint), 1);
      for (const r of out.data!.get('site')!.roads!) {
        const wet = samples(r.points, 5).filter(p => containsPoint(river.geometry.footprint, p));
        const dry = wet.filter(p => !containsPoint(decks, p));
        expect(dry.length, `seed ${seed} ${r.id}: ${dry.length * 5} m over the river off any bridge`).toBeLessThanOrEqual(2);
      }
    }
  }, 120_000);

  describe('at 30 km, where roads end and run', () => {
    const cities = new Map<number, ReturnType<typeof city30>>();
    function city30(seed: number) {
      const site = createSite(30000);
      const ts = { ...defaultsFor(terrain.settings), ...LARGE_SCALE.terrain } as Settings;
      let tree = attachChildren(site, terrain.run({ tree: site, leaves: leaves(site), settings: ts, rng: createRng(seed), attr: (n, k) => resolveAttr(ancestry(site, n.id), k, ts), overridesForStage: [] }).children);
      tree = attachChildren(tree, districts.run({ tree, leaves: leaves(tree), settings: { ...defaultsFor(districts.settings), ...LARGE_SCALE.districts } as Settings, rng: createRng(seed * 7 + 1), attr: () => undefined, overridesForStage: [] }).children);
      const settings = { ...defaultsFor(arterials.settings), ...LARGE_SCALE.arterials } as Settings;
      const out = arterials.run({ tree, leaves: leaves(tree), settings, rng: createRng(seed * 13 + 5), attr: () => undefined, overridesForStage: [] });
      return { tree, out, roads: out.data!.get('site')!.roads!, settings };
    }
    const get = (seed: number) => { if (!cities.has(seed)) cities.set(seed, city30(seed)); return cities.get(seed)!; };
    type Seg = [number, number, number, number];
    const segsOf = (mp: MultiPolygon): Seg[] => mp.flatMap(p => p.flatMap(r => r.map((a, i) => { const b = r[(i + 1) % r.length]; return [a[0], a[1], b[0], b[1]] as Seg; })));
    const lineSegs = (pts: Point2[]): Seg[] => pts.slice(1).map((b, i) => [pts[i][0], pts[i][1], b[0], b[1]] as Seg);
    function nearest(p: Point2, ss: Seg[]) {
      let d = Infinity, seg: Seg | null = null;
      for (const s of ss) {
        const [ax, az, bx, bz] = s, dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz;
        const t = L ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / L)) : 0;
        const e = Math.hypot(p[0] - ax - t * dx, p[1] - az - t * dz);
        if (e < d) { d = e; seg = s; }
      }
      return { d, seg };
    }
    const inner = (s: Seg) => !([s[0], s[2]].every(x => Math.abs(Math.abs(x) - 15000) < 1) || [s[1], s[3]].every(z => Math.abs(Math.abs(z) - 15000) < 1));
    const waterSegs = (tree: RegionNode) => tree.children.filter(r => ['sea', 'river', 'pond'].includes(r.kind)).flatMap(r => segsOf(r.geometry.footprint)).filter(inner);
    /** Non-exit road ends that meet no other road. */
    function deadEnds(roads: { points: Point2[]; exit: boolean }[]) {
      const out: { road: number; at: Point2 }[] = [];
      roads.forEach((r, i) => {
        for (const [k, at] of [[0, r.points[0]], [1, r.points[r.points.length - 1]]] as [number, Point2][]) {
          if (r.exit && k === 0) continue;
          if (!roads.some((o, j) => j !== i && nearest(at, lineSegs(o.points)).d < 30)) out.push({ road: i, at });
        }
      });
      return out;
    }

    it('ends no road at the water or in Countryside land', () => {
      for (const seed of [1, 2, 3]) {
        const { tree, roads, settings } = get(seed);
        const ws = waterSegs(tree);
        const wild = districtsOf(tree).filter(d => d.attrs['district.type'] === 'countryside');
        for (const e of deadEnds(roads)) {
          // The stage aims for the Usable width plus a cell; a district along a shore may have
          // no cell that clear, so the bar is half the Usable width (ends used to touch water).
          expect(nearest(e.at, ws).d, `seed ${seed} road ${e.road} ends at ${e.at.map(Math.round)}`).toBeGreaterThanOrEqual(Number(settings.usableWidth) / 2);
          expect(wild.some(d => containsPoint(d.geometry.footprint, e.at)), `seed ${seed} road ${e.road} ends in Countryside land`).toBe(false);
        }
      }
    }, 120_000);

    it('keeps a dead end only when it reaches a district no other road does, or carries a road', () => {
      for (const seed of [1, 2, 3]) {
        const { tree, roads, settings } = get(seed);
        const developed = districtsOf(tree).filter(d => d.attrs['district.type'] !== 'countryside');
        const bands = roads.map(r => band(r.points, Number(settings.roadWidth)));
        const reaches = (i: number, d: RegionNode) => area(intersect(d.geometry.footprint, bands[i])) > 1;
        for (const i of new Set(deadEnds(roads).map(e => e.road))) {
          const own = developed.filter(d => reaches(i, d) && !roads.some((_, j) => j !== i && reaches(j, d)));
          // Or another road joins the network through it (a road ends within a grid cell of it).
          const carries = roads.some((o, j) => j !== i && [o.points[0], o.points[o.points.length - 1]].some(p => nearest(p, lineSegs(roads[i].points)).d < 100));
          expect(own.length > 0 || carries, `seed ${seed} road ${i}`).toBe(true);
        }
      }
    }, 120_000);

    it('runs on district borders rather than just beside them', () => {
      for (const seed of [1, 2, 3]) {
        const { tree, roads } = get(seed);
        const ws = waterSegs(tree);
        const borders = districtsOf(tree).flatMap(d => segsOf(d.geometry.footprint)).filter(s => inner(s) && nearest([(s[0] + s[2]) / 2, (s[1] + s[3]) / 2], ws).d > 1);
        let on = 0, beside = 0;
        for (const r of roads) for (const [ax, az, bx, bz] of lineSegs(r.points)) {
          const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / 25)), h = Math.atan2(bz - az, bx - ax);
          for (let k = 0; k < n; k++) {
            const { d, seg } = nearest([ax + (bx - ax) * (k + 0.5) / n, az + (bz - az) * (k + 0.5) / n], borders);
            if (d < 15) on += L / n;
            else if (d < 150 && seg && Math.abs(Math.cos(h - Math.atan2(seg[3] - seg[1], seg[2] - seg[0]))) > 0.85) beside += L / n;
          }
        }
        expect(beside, `seed ${seed}: ${Math.round(beside)} m beside a border, ${Math.round(on)} m on one`).toBeLessThan(on);
      }
    }, 120_000);

    it('makes no hairpins', () => {
      for (const seed of [1, 2, 3]) {
        const { roads, settings } = get(seed);
        const within = 2 * Number(settings.curveRadius);
        for (const r of roads) {
          const p = r.points;
          for (let m = 0; m + 2 < p.length; m++) {
            let turn = 0, dist = 0, h = Math.atan2(p[m + 1][1] - p[m][1], p[m + 1][0] - p[m][0]);
            for (let q = m + 1; q + 1 < p.length && dist < within; q++) {
              const nh = Math.atan2(p[q + 1][1] - p[q][1], p[q + 1][0] - p[q][0]);
              let d = nh - h; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
              turn += d; h = nh; dist += Math.hypot(p[q + 1][0] - p[q][0], p[q + 1][1] - p[q][1]);
              // A 90° corner on the Curve radius spans about 1.6 radii, so a hairpin is anything
              // turning over 120° within two.
              expect(Math.abs(turn), `seed ${seed} ${r.id} turns ${Math.round(turn * 180 / Math.PI)}° in ${Math.round(dist)} m at ${p[m + 1].map(Math.round)}`).toBeLessThanOrEqual((2 * Math.PI) / 3);
            }
          }
        }
      }
    }, 120_000);

    it('leaves no dead end near the site edge, and none just past a bridge', () => {
      for (const seed of [1, 2, 3]) {
        const { tree, roads, settings } = get(seed);
        const river = tree.children.find(c => c.kind === 'river');
        for (const e of deadEnds(roads)) {
          const edge = 15000 - Math.max(Math.abs(e.at[0]), Math.abs(e.at[1]));
          expect(edge, `seed ${seed} road ${e.road} ends ${Math.round(edge)} m from the edge`).toBeGreaterThanOrEqual(Number(settings.spacing) / 2);
          if (!river) continue;
          // Walk 1 km back along the road from its end: no river.
          const pts = roads[e.road].points[0] === e.at ? roads[e.road].points : [...roads[e.road].points].reverse();
          let run = 0;
          for (const p of samples(pts, 10)) {
            if (run > 1000) break;
            expect(containsPoint(river.geometry.footprint, p), `seed ${seed} road ${e.road} ends ${Math.round(run)} m past the river`).toBe(false);
            run += 10;
          }
        }
      }
    }, 120_000);

    it('has no dead ends: every road end meets another road or the site edge', () => {
      for (const seed of [1, 2, 3]) {
        const { roads, out } = get(seed);
        const st = out.data!.get('site')!.stats!;
        expect(st.deadEnds, `seed ${seed}`).toBe(0);
        const loose = deadEnds(roads).filter(e => 15000 - Math.max(Math.abs(e.at[0]), Math.abs(e.at[1])) > 1);
        expect(loose.map(e => `${roads[e.road].id} at ${e.at.map(Math.round)}`), `seed ${seed}`).toEqual([]);
      }
    }, 120_000);

    it('never lays two roads on top of each other, nor a road back over itself', () => {
      const W = 25;
      const along = (pts: Point2[], step: number) => {
        const out: { p: Point2; s: number }[] = [];
        let run = 0;
        for (const [ax, az, bx, bz] of lineSegs(pts)) {
          const L = Math.hypot(bx - ax, bz - az), m = Math.max(1, Math.ceil(L / step));
          for (let k = 0; k < m; k++) out.push({ p: [ax + (bx - ax) * k / m, az + (bz - az) * k / m], s: run + L * k / m });
          run += L;
        }
        return out;
      };
      for (const seed of [1, 2, 3, 4, 5, 7]) {
        const { roads } = get(seed);
        for (const r of roads) {
          const sm = along(r.points, 10);
          const back = sm.find(a => sm.some(b => b.s - a.s > 6 * W && Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]) < W));
          expect(back?.p.map(Math.round), `seed ${seed} ${r.id} comes back over itself`).toBeUndefined();
        }
        for (const A of roads) for (const B of roads) {
          if (A === B) continue;
          const ends = [A.points[0], A.points[A.points.length - 1], B.points[0], B.points[B.points.length - 1]];
          const segs = lineSegs(B.points);
          const on = along(A.points, 10).filter(({ p }) => !ends.some(e => Math.hypot(e[0] - p[0], e[1] - p[1]) < 4 * W) && nearest(p, segs).d < W / 2);
          expect(on.length * 10, `seed ${seed} ${A.id} on ${B.id} from ${on[0]?.p.map(Math.round)}`).toBeLessThanOrEqual(100);
        }
      }
    }, 300_000);

    it('makes loops only through at least 3 districts (owner\'s city, and seeds through the pipeline)', () => {
      // The owner (2026-11-24): loops should go through several districts, at least 3, "rather
      // than size"; no rings around a single district border. Their city had four small rings
      // (tees and joins closing them), and these seeds had 1–11 loops of one or two districts
      // each. A loop that can't be opened without a dead end (one closed by a bridge) stays and is
      // counted in the stats: few in any city (0.6 to 0.9 on average at 30 km, over 28).
      const owner: Record<string, Settings> = {
        terrain: byName({ relief: 600, hilliness: 0.5, shore: 'none', river: true, riverWidth: 150, flatWidth: 2, ponds: 2, pondSize: 900, cellSize: 1800, irregularity: 0.5, regionSize: 4500 }, TERRAIN_NAMES),
        districts: byName({ districtSize: 1800, settlements: 4, growth: 0.5 }, DISTRICTS_NAMES),
        arterials: byName({ spacing: 2000, redundancy: 0.3, borderRoads: 0.3, exits: 3, roadWidth: 25, junctionAngle: 60, curveRadius: 150, maxGrade: 8, usableWidth: 300 }, ARTERIALS_NAMES),
      };
      const cities = [
        { name: 'owner', seed: 2490576178, settings: owner, terrainOffset: 2 },
        // Seeds 4 and 5 had dead ends: a through road's square approach was impossible (its aim
        // point in a pond; the gateway by the site edge), and a border road was skipped as covered
        // when the neighbor's stopped 300 m short of the gateway.
        // Seed 6 had a road swinging round in a C to come into its gateway square.
        ...[1, 2, 3, 4, 5, 6].map(seed => ({ name: `seed ${seed}`, seed, settings: { terrain: LARGE_SCALE.terrain, districts: LARGE_SCALE.districts, arterials: LARGE_SCALE.arterials } as Record<string, Settings>, terrainOffset: 0 })),
      ];
      const ringed: number[] = [];
      for (const c of cities) {
        const base = createCityDoc({ name: c.name, seed: c.seed, now: 'n', id: 'o', size: 30000, stages: STAGES, parameters: Object.assign({}, ...STAGES.map(st => c.settings[st.id])) });
        const doc = { ...base, generatedThrough: STAGES.findIndex(s => s.id === 'arterials'), stages: base.stages.map(st => (st.id === 'terrain' ? { ...st, seedOffset: c.terrainOffset } : st)) };
        const { tree } = generate({ doc, fromStage: 0, stages: STAGES });
        const footprints = districtsOf(tree).map(d => d.geometry.footprint);
        const local = loopsOf(tree.data!.roads!.map(r => r.points), 25).filter(h => districtsIn(h, footprints, 300).length < 3);
        const stats = tree.data!.stats!;
        expect(local.length, `${c.name}: loops under 3 districts at ${local.map(h => h[0].map(Math.round))}`).toBeLessThanOrEqual(3);
        ringed.push(local.length);
        expect(stats.localLoops, c.name).toBe(local.length);
        expect(stats.deadEnds, c.name).toBe(0);
        // No two through roads sharing an end run side by side (within two Usable widths, past the
        // last 500 m where they converge) for more than two Usable widths. The owner doesn't want
        // parallel arterials; seed 3 had a pair beside each other for 1.7 km.
        const through = tree.data!.roads!.filter(r => r.how === 'through');
        // No through road more than 3× the straight line between its ends (seed 6's C was 3.2×;
        // a bank-to-bank road between bridges facing the same way still needs a U, about 2.2×).
        for (const r of through) {
          const P = r.points, gap = Math.hypot(P[0][0] - P[P.length - 1][0], P[0][1] - P[P.length - 1][1]);
          const L = P.slice(1).reduce((t, q, v) => t + Math.hypot(q[0] - P[v][0], q[1] - P[v][1]), 0);
          expect(L, `${c.name}: ${r.id} from ${P[0].map(Math.round)}`).toBeLessThanOrEqual(Math.max(3 * gap, 1000));
        }
        for (let a = 0; a < through.length; a++) for (let b = a + 1; b < through.length; b++) {
          const A = through[a].points, B = through[b].points;
          const shared = [A[0], A[A.length - 1]].find(p => [B[0], B[B.length - 1]].some(q => Math.hypot(p[0] - q[0], p[1] - q[1]) < 50));
          if (!shared) continue;
          const ours = Math.hypot(A[0][0] - shared[0], A[0][1] - shared[1]) < 50 ? A : [...A].reverse();
          const L = ours.slice(1).reduce((t, q, v) => t + Math.hypot(q[0] - ours[v][0], q[1] - ours[v][1]), 0);
          let run = 0, best = 0;
          for (let d = 500; d < L; d += 25) { if (footOn(B, pointAt(ours, d)).d < 600) { run += 25; best = Math.max(best, run); } else run = 0; }
          expect(best, `${c.name}: ${through[a].id} beside ${through[b].id} from ${shared.map(Math.round)}`).toBeLessThanOrEqual(600);
        }
      }
      expect(ringed.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(1.5 * cities.length);
    }, 300_000);

    it('lays no hairpins and no dead ends (the owner\'s second city)', () => {
      // A route curled round over a few grid steps, each under the 120° limit; simplified as laid,
      // it was one 134° hairpin into its gateway. No vertex of a laid road turns past 120°.
      const owner: Record<string, Settings> = {
        terrain: byName({ relief: 600, hilliness: 0.5, shore: 'none', river: true, riverWidth: 150, flatWidth: 2, ponds: 2, pondSize: 900, cellSize: 1800, irregularity: 0.5, regionSize: 4500 }, TERRAIN_NAMES),
        districts: byName({ districtSize: 1800, settlements: 4, growth: 0.5 }, DISTRICTS_NAMES),
        arterials: byName({ spacing: 2000, redundancy: 0.3, borderRoads: 0.3, exits: 3, roadWidth: 25, junctionAngle: 60, curveRadius: 150, maxGrade: 8, usableWidth: 300 }, ARTERIALS_NAMES),
      };
      const base = createCityDoc({ name: 'owner 2', seed: 1420934303, now: 'n', id: 'o', size: 30000, stages: STAGES, parameters: Object.assign({}, ...STAGES.map(st => owner[st.id])) });
      const offsets: Record<string, number> = { terrain: 1, districts: 3 };
      const doc = {
        ...base, generatedThrough: STAGES.findIndex(s => s.id === 'arterials'),
        stages: base.stages.map(st => ({ ...st, seedOffset: offsets[st.id] ?? 0 })),
        overrides: [
          { id: 'a', stage: 'districts', kind: 'district', anchor: [-5846.024, 1925.729] as Point2, settings: { type: 'town-business' }, createdAt: 'a' },
          { id: 'b', stage: 'districts', kind: 'district', anchor: [-10028.498, 634.521] as Point2, settings: { type: 'town-business' }, createdAt: 'b' },
        ],
      };
      const { tree } = generate({ doc, fromStage: 0, stages: STAGES });
      // Its border road ended at a gateway in open country: the neighbor's road from there was
      // skipped as covered, bar a tiny duplicate across the corner road 13 rounded.
      expect(tree.data!.stats!.deadEnds).toBe(0);
      for (const r of tree.data!.roads!) {
        const P = r.points;
        for (let v = 1; v + 1 < P.length; v++) {
          const ux = P[v][0] - P[v - 1][0], uz = P[v][1] - P[v - 1][1], wx = P[v + 1][0] - P[v][0], wz = P[v + 1][1] - P[v][1];
          const cos = (ux * wx + uz * wz) / (Math.hypot(ux, uz) * Math.hypot(wx, wz));
          expect(cos, `${r.id} (${r.how}) at ${P[v].map(Math.round)}`).toBeGreaterThanOrEqual(-0.5);
        }
      }
    }, 120_000);

    it('leaves no dead ends at the 10 km defaults', () => {
      // Roads trimming would strand a district by (a spoke's stub past the tee that met it, a border
      // road stopping partway) carry on to the nearest road instead (a small loop: the owner prefers it to a dead end).
      for (const seed of [5, 11]) {
        const base = createCityDoc({ name: `seed ${seed}`, seed, now: 'n', id: 'o', stages: STAGES });
        const { tree } = generate({ doc: { ...base, generatedThrough: STAGES.findIndex(s => s.id === 'arterials') }, fromStage: 0, stages: STAGES });
        const stats = tree.data!.stats!;
        expect(stats.deadEnds, `seed ${seed}`).toBe(0);
        expect(stats.extended, `seed ${seed}`).toBeGreaterThan(0);
      }
    }, 120_000);

    it('keeps out of Countryside land where it can', () => {
      for (const seed of [1, 2, 3]) {
        const { tree, roads } = get(seed);
        const wild = districtsOf(tree).filter(d => d.attrs['district.type'] === 'countryside');
        let total = 0, inWild = 0;
        for (const r of roads) for (const [ax, az, bx, bz] of lineSegs(r.points)) {
          const L = Math.hypot(bx - ax, bz - az);
          total += L;
          // (through it: along its border there's something else on the other side)
          const at = (side: number): Point2 => [(ax + bx) / 2 + (side * (bz - az)) / L, (az + bz) / 2 - (side * (bx - ax)) / L];
          if ([1, -1].every(side => wild.some(d => containsPoint(d.geometry.footprint, at(side))))) inWild += L;
        }
        expect(inWild / total, `seed ${seed}`).toBeLessThan(WILD_SHARE);
      }
    }, 120_000);
  });

  it('joins neighboring gateways along the border only as often as Border roads asks', () => {
    for (const seed of [1, 2, 3]) expect(run({ borderRoads: 0 }, seed).stats.borderRoads, `seed ${seed}`).toBe(0);
    const some = [1, 2, 3].reduce((n, seed) => n + run({ borderRoads: 1 }, seed).stats.borderRoads, 0);
    expect(some).toBeGreaterThan(0);
  });

  it('adds loops with Redundancy (at 30 km: at 2 km, gateways on 250 m districts are too crowded for loops)', () => {
    const site = createSite(30000);
    const ts = { ...defaultsFor(terrain.settings), ...LARGE_SCALE.terrain } as Settings;
    let tree = attachChildren(site, terrain.run({ tree: site, leaves: leaves(site), settings: ts, rng: createRng(1), attr: (n, k) => resolveAttr(ancestry(site, n.id), k, ts), overridesForStage: [] }).children);
    tree = attachChildren(tree, districts.run({ tree, leaves: leaves(tree), settings: { ...defaultsFor(districts.settings), ...LARGE_SCALE.districts } as Settings, rng: createRng(8), attr: () => undefined, overridesForStage: [] }).children);
    const loops = (redundancy: number) => arterials.run({ tree, leaves: leaves(tree), settings: { ...defaultsFor(arterials.settings), ...LARGE_SCALE.arterials, 'site.redundancy': redundancy } as Settings, rng: createRng(18), attr: () => undefined, overridesForStage: [] }).data!.get('site')!.stats!.loops;
    expect(loops(1)).toBeGreaterThan(loops(0));
  }, 120_000);

  it('is deterministic and quick', () => {
    const a = run({}, 2), b = run({}, 2);
    expect(a.roads).toEqual(b.roads);
    expect(a.stats.ms).toBeLessThan(1500);
  });

  it('survives extremes with partitions intact', () => {
    const cases: [Partial<Settings>, Partial<Settings>][] = [
      [{}, { shore: 'none', river: false }], [{}, { relief: 400, hilliness: 1 }],
      [{ spacing: 300 }, {}], [{ spacing: 1500 }, {}], [{ redundancy: 0 }, {}], [{ redundancy: 1 }, {}],
      [{ exits: 8 }, {}], [{ junctionAngle: 90 }, {}], [{ curveRadius: 200 }, {}], [{ maxGrade: 2 }, {}], [{ usableWidth: 150 }, {}],
    ];
    for (const [over, terr] of cases) {
      const { tree, out } = run(over, 2, terr);
      for (const d of districtsOf(tree)) expect(partition(d, out.children.get(d.id) ?? []), JSON.stringify([over, terr, d.id])).toEqual([]);
    }
  }, 300_000);

  it('makes nothing without districts', () => {
    const site = createSite(2000);
    const out = arterials.run({ tree: site, leaves: leaves(site), settings: { ...defaultsFor(arterials.settings), ...LARGE_SCALE.arterials } as Settings, rng: createRng(1), attr: () => undefined, overridesForStage: [] });
    expect([...out.children.values()].flat()).toEqual([]);
  });
});
