import { describe, it, expect } from 'vitest';
import { createCityDoc, createSite } from '../../doc/create.js';
import { groundHeightAt } from '../../doc/ground.js';
import { leaves } from '../../doc/tree.js';
import type { Point2, Settings } from '../../doc/types.js';
import { intersect, offsetPolygons, union } from '../../grammar/clipper.js';
import { area, bounds, containsPoint } from '../../grammar/polygon.js';
import { generate } from '../../pipeline/generate.js';
import { createRng } from '../../pipeline/seeds.js';
import { defaultsFor } from '../settings.js';
import { STAGES } from '../index.js';
import { sharp } from './checks.js';
import { tightBends } from './smooth.js';
import { slivers } from './space.js';
import { arterials } from './stage.js';
import { LARGE_SCALE } from '../testing.js';
import { run, partition, districtsOf, band, samples, meanGrade } from './testing.js';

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


  it('joins neighboring gateways along the border only as often as Border roads asks', () => {
    for (const seed of [1, 2, 3]) expect(run({ borderRoads: 0 }, seed).stats.borderRoads, `seed ${seed}`).toBe(0);
    const some = [1, 2, 3].reduce((n, seed) => n + run({ borderRoads: 1 }, seed).stats.borderRoads, 0);
    expect(some).toBeGreaterThan(0);
  });

  it('is deterministic and quick', () => {
    const a = run({}, 2), b = run({}, 2);
    expect(a.roads).toEqual(b.roads);
    // (the better of the two: other work on the machine slows either)
    expect(Math.min(a.stats.ms, b.stats.ms)).toBeLessThan(2000);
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

describe('a road meeting one behind the way it came (found at 30 km)', () => {
  it('never doubles back, however short its route', () => {
    // (seed 28: a through road went past its gateway's road by 8 m, and back)
    const { tree } = generate({ doc: { ...createCityDoc({ name: 'b', seed: 28, now: 'n', id: 'b', stages: STAGES }), generatedThrough: STAGES.findIndex(x => x.id === 'arterials') }, fromStage: 0, stages: STAGES });
    for (const r of tree.data!.roads!) expect(sharp(r.points), `${r.id} (${r.how})`).toBe(false);
  });
});
