import { TERRAIN_NAMES } from './stage.js';
import { byName, settingsFrom } from '../settings.js';
import { describe, it, expect } from 'vitest';
import { createCityDoc, createSite } from '../../doc/create.js';
import { heightOnSurface, triangleArea } from '../../doc/ground.js';
import { ancestry, leaves } from '../../doc/tree.js';
import type { CityDoc, Override, RegionNode, Settings } from '../../doc/types.js';
import { intersect, offsetPolygons } from '../../grammar/clipper.js';
import { checkPartition } from '../../grammar/partition.js';
import { area, containsPoint } from '../../grammar/polygon.js';
import { generate } from '../../pipeline/generate.js';
import { createRng } from '../../pipeline/seeds.js';
import { defaultsFor, resolveAttr } from '../settings.js';
import { riverSurfaceAt } from './elevation.js';
import { interiorPoint } from './cells.js';
import { terrain } from './stage.js';
import { cpuMs, LARGE_SCALE, SMALL_SCALE } from '../testing.js';

function run(over: Partial<Settings> = {}, seed = 1, size = 2000, overrides: Override[] = []) {
  const site = createSite(size);
  // Tests here were written at the 2 km scale; scaled sizes pass their own settings.
  const settings = { ...defaultsFor(terrain.settings), ...SMALL_SCALE.terrain, ...byName(over, TERRAIN_NAMES) } as Settings;
  const t = performance.now();
  const out = terrain.run({
    tree: site, leaves: leaves(site), settings, rng: createRng(seed),
    attr: (n, k) => resolveAttr(ancestry(site, n.id), k, settings), overridesForStage: overrides,
  });
  return { site, children: out.children.get('site') ?? [], stats: out.data!.get('site')!.stats!, ms: performance.now() - t, out };
}
/** Settings by the names of this stage's fields. */
const byField = (all: Settings) => settingsFrom(all, TERRAIN_NAMES) as Partial<Settings>;
const WATER = new Set(['sea', 'river', 'pond']);
const touching = (a: RegionNode, b: RegionNode) => area(intersect(offsetPolygons(a.geometry.footprint, 0.5), b.geometry.footprint)) > 0.5;

/** Elevation of a footprint vertex in a land region's ground. */
function boundaryElevations(n: RegionNode): Map<string, number> {
  const m = new Map<string, number>();
  for (const p of n.data!.ground!.points) m.set(`${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`, p[2]);
  return m;
}

describe('terrain v2 stage', () => {
  const def = run();

  it('partitions the site', () => {
    expect(checkPartition(def.site.geometry, def.children.map(c => c.geometry)).problems).toEqual([]);
  });

  it('produces the default kinds', () => {
    const kinds = new Set(def.children.map(c => c.kind));
    for (const k of ['sea', 'river', 'flat', 'slope']) expect(kinds).toContain(k);
  });

  for (const shore of ['none', 'north', 'east', 'south', 'west']) {
    for (const seed of [1, 2, 3, 4]) {
      it(`keeps water no higher than the land beside it (shore ${shore}, seed ${seed})`, () => {
        const r = run({ shore, ponds: 4 }, seed);
        const river = r.children.find(c => c.kind === 'river');
        const land = r.children.filter(c => !WATER.has(c.kind));
        for (const w of r.children.filter(c => WATER.has(c.kind))) {
          const surfaceAt = (x: number, z: number) => w.kind === 'river'
            ? riverSurfaceAt(river!.data!.course!, river!.data!.profile!, [x, z]) : (w.attrs.surface as number);
          const keys = new Set(w.geometry.footprint.flat(2).map(p => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`));
          for (const l of land.filter(l => touching(w, l))) {
            for (const [k, e] of boundaryElevations(l)) {
              if (!keys.has(k)) continue;
              const [x, z] = k.split(',').map(v => Number(v) / 100);
              expect(e).toBeGreaterThanOrEqual(surfaceAt(x, z) - 1e-6);
            }
          }
        }
      });
    }
  }

  it('keeps ponds away from the sea, the river and each other', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const r = run({ ponds: 6 }, seed);
      const ponds = r.children.filter(c => c.kind === 'pond');
      for (const p of ponds) {
        for (const o of r.children) {
          if (o === p || !['sea', 'river', 'pond'].includes(o.kind)) continue;
          expect(touching(p, o), `${p.id} touches ${o.id}`).toBe(false);
        }
      }
    }
  });

  it('gives each region a ground surface covering its footprint', () => {
    for (const c of def.children) {
      const a = area(c.geometry.footprint), t = triangleArea(c.data!.ground!);
      expect(Math.abs(t - a) / a, c.id).toBeLessThan(0.005);
    }
  });

  it('stays within the triangle budget', () => {
    const total = def.children.reduce((s, c) => s + c.data!.ground!.triangles.length, 0);
    console.log(`terrain v2: ${total} triangles, ${def.stats.cells} cells, ${def.ms.toFixed(0)} ms`);
    expect(total).toBeLessThan(10_000);
  });

  it('is deterministic', () => {
    expect(run({}, 9).out).toEqual(run({}, 9).out);
  });

  it('levels a river flat at an override, keeping its banks above the river', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const base = run({}, seed);
      const rf = base.children.find(c => c.kind === 'flat' && c.attrs.riverFlat);
      if (!rf) continue;
      const ring = rf.geometry.footprint[0][0];
      const anchor = rf.data!.ground!.points.find(p => !ring.some(q => q[0] === p[0] && q[1] === p[1])) ?? [ring[0][0], ring[0][1]];
      const r = run({}, seed, 2000, [{ id: 'o', stage: 'terrain', kind: 'flat', anchor: [anchor[0], anchor[1]], settings: { 'region.elevation': 80 }, createdAt: 't' }]);
      const f = r.children.find(c => c.kind === 'flat' && c.attrs.riverFlat && c.attrs['region.elevation'] === 80);
      expect(f, `seed ${seed}`).toBeDefined();
      const river = r.children.find(c => c.kind === 'river')!;
      const nearRiver = offsetPolygons(river.geometry.footprint, 2);
      // Interior points sit at the override. Edge points meet their neighbors: the bank band
      // just above the river, and a corner shared with a lower flat takes the lower level.
      const edge = new Set(f!.geometry.footprint.flat(2).map(q => `${Math.round(q[0] * 100)},${Math.round(q[1] * 100)}`));
      let interiorCount = 0;
      for (const p of f!.data!.ground!.points) {
        const onEdge = edge.has(`${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`);
        if (containsPoint(nearRiver, [p[0], p[1]])) expect(p[2]).toBeGreaterThanOrEqual(riverSurfaceAt(river.data!.course!, river.data!.profile!, [p[0], p[1]]) + 0.5 - 1e-6);
        else if (!onEdge) { expect(p[2]).toBeCloseTo(80, 6); interiorCount++; }
      }
      expect(interiorCount).toBeGreaterThan(0);
      return;
    }
    throw new Error('no river flat found in seeds 1–6');
  });

  describe('region size', () => {
    const LAND = new Set(['flat', 'slope', 'hills']);
    const largest = (r: ReturnType<typeof run>) => Math.max(...r.children.filter(c => LAND.has(c.kind)).map(c => area(c.geometry.footprint)));

    it('keeps land regions near the region size', () => {
      for (const seed of [1, 2, 3, 4]) expect(largest(run({}, seed)), `seed ${seed}`).toBeLessThanOrEqual(45e4);
    });

    it('leaves big regions whole at a large region size', () => {
      expect(largest(run({ regionSize: 100 }, 1))).toBeGreaterThan(largest(run({}, 1)));
    });

    it('leaves the ground of split flats where it was', () => {
      // River and coastal flats already step per cell, so a piece's average elevation can
      // differ from the whole flat's; what must not change is the ground, and a shelf's level.
      for (const seed of [1, 2, 3, 4]) {
        const whole = run({ regionSize: 100 }, seed).children.filter(c => c.kind === 'flat');
        for (const piece of run({}, seed).children.filter(c => c.kind === 'flat')) {
          const parent = whole.find(w => containsPoint(w.geometry.footprint, interiorPoint(piece.geometry.footprint[0])))!;
          expect(parent, `seed ${seed} ${piece.id}`).toBeDefined();
          if (!piece.attrs.coastal && !piece.attrs.riverFlat) expect(piece.attrs['region.elevation'], `seed ${seed} ${piece.id}`).toBe(parent.attrs['region.elevation']);
          for (const [x, z, y] of piece.data!.ground!.points) {
            const h = heightOnSurface(parent.data!.ground!, x, z);
            if (h !== null) expect(Math.abs(h - y), `seed ${seed} ${piece.id} at ${x},${z}`).toBeLessThanOrEqual(0.5);
          }
        }
      }
    });
    it('makes the pieces of a flat one override target, where the newest edit wins', () => {
      for (const seed of [1, 2, 3, 4]) {
        const flats = run({}, seed).children.filter(c => c.kind === 'flat');
        const a = flats.find(f => flats.some(g => g !== f && terrain.overrideScope!(g, ['region.elevation']) === terrain.overrideScope!(f, ['region.elevation'])));
        if (!a) continue;
        const b = flats.find(g => g !== a && terrain.overrideScope!(g, ['region.elevation']) === terrain.overrideScope!(a, ['region.elevation']))!;
        expect(terrain.overrideScope!(a, ['region.elevation'])).not.toBe(a.id);
        const min = Math.max(Number(a.attrs.minElevation), Number(b.attrs.minElevation));
        const at = (n: RegionNode) => interiorPoint(n.geometry.footprint[0]);
        const o = (n: RegionNode, elevation: number, t: string): Override => ({ id: t, stage: 'terrain', kind: 'flat', anchor: at(n), settings: { 'region.elevation': elevation }, createdAt: `2026-11-23T00:00:0${t}.000Z` });
        const kids = run({}, seed, 2000, [o(b, min + 30, '2'), o(a, min + 10, '1')]).children;
        for (const n of [a, b]) expect(kids.find(k => containsPoint(k.geometry.footprint, at(n)) && k.kind === 'flat')!.attrs['region.elevation']).toBe(min + 30);
        return;
      }
      throw new Error('no split flat in seeds 1–4');
    });
  });

  it('survives setting extremes with the partition intact', () => {
    const cases: [Partial<Settings>, number][] = [
      [{ cellSize: 250 }, 500], [{ cellSize: 60 }, 2000], [{ flatWidth: 0 }, 2000], [{ flatWidth: 5 }, 2000],
      [{ ponds: 6, shore: 'none', river: false }, 500], [{ relief: 20, hilliness: 0 }, 2000], [{ relief: 400, hilliness: 1 }, 2000],
      [{ regionSize: 5, cellSize: 250 }, 2000], [{ regionSize: 100 }, 2000],
    ];
    for (const [over, size] of cases) {
      const r = run(over, 2, size);
      expect(checkPartition(r.site.geometry, r.children.map(c => c.geometry)).problems, JSON.stringify(over)).toEqual([]);
    }
  }, 120_000);

  it('keeps the same structure at 30 km as at the old 2 km scale', () => {
    // The 30 km rescale grows the measurements, not the generation.
    const scaled = settingsFrom(LARGE_SCALE.terrain, TERRAIN_NAMES) as Partial<Settings>;
    for (const seed of [1, 2]) {
      const small = run({}, seed, SMALL_SCALE.site), big = run(scaled, seed, 30000);
      const kinds = (r: typeof small) => { const m: Record<string, number> = {}; for (const c of r.children) m[c.kind] = (m[c.kind] ?? 0) + 1; return m; };
      const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(2, 0.25 * b);
      expect(near(big.stats.cells, small.stats.cells), `seed ${seed} cells ${big.stats.cells} vs ${small.stats.cells}`).toBe(true);
      // The river's bed isn't counted: it's relatively longer and narrower at 30 km (150 m, not
      // 15 × 40), so it needs more bed points; the rest of the ground keeps its triangle count.
      const tris = (r: typeof small) => r.children.filter(c => c.kind !== 'river').reduce((t, c) => t + (c.data?.ground?.triangles.length ?? 0), 0);
      // (A little more: its climbs are fifteen times as high, so more edges are bent to follow them.)
      expect(tris(big) / tris(small), `seed ${seed} triangles ${tris(big)} vs ${tris(small)}`).toBeGreaterThan(0.75);
      expect(tris(big) / tris(small), `seed ${seed}`).toBeLessThan(1.5);
      // Kinds shift a little (the river is relatively narrower: 150 m, not 15 × 40), the total doesn't.
      const kb = kinds(big), ks = kinds(small);
      const land = (m: Record<string, number>) => (m.flat ?? 0) + (m.slope ?? 0) + (m.hills ?? 0);
      expect(near(land(kb), land(ks)), `seed ${seed} land regions ${land(kb)} vs ${land(ks)}`).toBe(true);
      for (const k of Object.keys(ks)) expect(Math.abs((kb[k] ?? 0) - ks[k]) <= Math.max(2, 0.5 * ks[k]), `seed ${seed} ${k}: ${kb[k]} vs ${ks[k]}`).toBe(true);
    }
  });

  it('keeps the riverbed under the water at 30 km', () => {
    // Bed points once scaled with the cell size (360 m apart on a 150 m river): triangles then
    // joined bank to bank across the river at bank height, showing as strips over the water.
    const fresh = { ...defaultsFor(terrain.settings), ...LARGE_SCALE.terrain };
    const scaled = settingsFrom(LARGE_SCALE.terrain, TERRAIN_NAMES) as Partial<Settings>;
    for (const seed of [1, 2, 3]) {
      const r = run(scaled, seed, 30000);
      const river = r.children.find(c => c.kind === 'river')!;
      const { course, profile, ground } = river.data!;
      const w = Number(fresh['site.river-width']);
      let bad = 0, total = 0;
      for (let k = 1; k < course!.length - 1; k++) {
        const [a, b] = [course![k - 1], course![k + 1]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len;
        for (const off of [-w / 4, 0, w / 4]) {
          const p: [number, number] = [course![k][0] + nx * off, course![k][1] + nz * off];
          if (!containsPoint(river.geometry.footprint, p)) continue;
          const bed = heightOnSurface(ground!, p[0], p[1]);
          if (bed === null) continue;
          total++;
          if (bed > riverSurfaceAt(course!, profile!, p) - 0.25) bad++;
        }
      }
      expect(total).toBeGreaterThan(50);
      // A flat far above the river right on its bank still makes a cliff into it (seed 2,
      // separate issue); everywhere else the bed is under water.
      expect(bad, `seed ${seed}: ${bad} of ${total} bed points at or above the water`).toBeLessThanOrEqual(0.01 * total);
    }
  }, 60_000);

  it('handles a 5000 m site (timing logged)', () => {
    const r = run({}, 3, 5000);
    console.log(`terrain v2 5000 m: ${r.stats.cells} cells, ${r.ms.toFixed(0)} ms`);
    expect(r.children.length).toBeGreaterThan(0);
  }, 120_000);

  it('generates the default site fast enough', () => {
    // the best of three: the first run in a file is cold
    const best = Math.min(...[0, 1, 2].map(() => cpuMs(() => run())));
    expect(best).toBeLessThan(500);
  }, 30_000);

  it('drops an override whose flat is gone after a reroll, without throwing', () => {
    const doc: CityDoc = {
      ...createCityDoc({ name: 'T', seed: 5, now: 'n', id: 'c', stages: [terrain] }),
      generatedThrough: 0,
      overrides: [{ id: 'o', stage: 'terrain', kind: 'flat', anchor: [990, -990], settings: { 'region.elevation': 40 }, createdAt: 't' }],
    };
    const r = generate({ doc: { ...doc, stages: [{ ...doc.stages[0], seedOffset: 3 }] }, fromStage: 0, stages: [terrain] });
    expect(r.overrides.length + r.dropped.length).toBe(1);
  });
});

describe('no micro-cliffs from near-duplicate vertices (found in the browser)', () => {
  for (const [cellSize, seed] of [[60, 1], [60, 2], [120, 3], [120, 4]] as const) {
    it(`keeps vertices closer than 1.5 m within 3 m of each other's height (cellSize ${cellSize}, seed ${seed})`, () => {
      const r = run({ cellSize, ponds: 6 }, seed);
      const pts = r.children.flatMap(c => c.data!.ground!.points);
      const grid = new Map<string, [number, number, number][]>();
      for (const p of pts) {
        const k = `${Math.floor(p[0] / 2)},${Math.floor(p[1] / 2)}`;
        (grid.get(k) ?? grid.set(k, []).get(k)!).push(p);
      }
      let worst = 0;
      for (const p of pts) {
        const gx = Math.floor(p[0] / 2), gz = Math.floor(p[1] / 2);
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
          for (const q of grid.get(`${gx + dx},${gz + dz}`) ?? []) {
            const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
            if (d > 0.01 && d < 1.5) worst = Math.max(worst, Math.abs(p[2] - q[2]));
          }
        }
      }
      expect(worst).toBeLessThan(3);
    });
  }
});

describe('terrain v2 review fixes', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    it(`never perches the river above the land beside it (seed ${seed})`, () => {
      const r = run({}, seed);
      const river = r.children.find(c => c.kind === 'river');
      if (!river) return;
      // Two tiers: at the bank (5 m) land is never below the water; within 50 m nothing sits
      // more than 2 m below it (a levee was ~40 m). The nearest-course-point surface is only a
      // proxy away from the bank: near a bend it can be the upstream, higher reach.
      const bank = offsetPolygons(river.geometry.footprint, 5);
      const near = offsetPolygons(river.geometry.footprint, 50);
      // Pond rims are exempt from the 50 m tier: a pond sits half a meter below the lowest land
      // it touches, which near a falling river can be a few meters under the water upstream.
      // That's a pond in a hollow, not a levee; holding it up brought back perched ponds.
      const k = (p: number[]) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
      const rims = new Set(r.children.filter(c => c.kind === 'pond').flatMap(c => c.data!.ground!.points.map(k)));
      let worstBank = 0, worstNear = 0;
      for (const c of r.children.filter(c => !WATER.has(c.kind))) {
        for (const p of c.data!.ground!.points) {
          if (!containsPoint(near, [p[0], p[1]])) continue;
          const below = riverSurfaceAt(river.data!.course!, river.data!.profile!, [p[0], p[1]]) - p[2];
          if (!rims.has(k(p))) worstNear = Math.max(worstNear, below);
          if (containsPoint(bank, [p[0], p[1]])) worstBank = Math.max(worstBank, below);
        }
      }
      expect(worstBank).toBeLessThan(0.01);
      expect(worstNear).toBeLessThan(2);
    });
  }

  it('drops a river-flat elevation override below the river, leaving the flat level', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const base = run({}, seed);
      const rf = base.children.find(c => c.kind === 'flat' && c.attrs.riverFlat && (c.attrs.minElevation as number) > 2);
      if (!rf) continue;
      const pts = rf.data!.ground!.points;
      const inner = pts.reduce((a, b) => (b[2] > a[2] ? b : a));
      const doc: CityDoc = {
        ...createCityDoc({ name: 'T', seed: 1, now: 'n', id: 'c', size: SMALL_SCALE.site, stages: [terrain], parameters: SMALL_SCALE.terrain }),
        generatedThrough: 0,
        overrides: [{ id: 'o', stage: 'terrain', kind: 'flat', anchor: [inner[0], inner[1]], settings: { 'region.elevation': 1 }, createdAt: 't' }],
      };
      // run through the pipeline with the same stage seed as `base`
      const g = generate({ doc: { ...doc, seed: 0, stages: [{ ...doc.stages[0] }] }, fromStage: 0, stages: [{ ...terrain, run: input => terrain.run({ ...input, rng: createRng(seed) }) }] });
      expect(g.dropped.map(d => d.reason)).toEqual(['invalid-setting']);
      expect(g.dropped[0].detail).toMatch(/minimum/);
      const f = g.tree.children.find(c => c.name === rf.name)!;
      expect(f.attrs['region.elevation']).toBe(rf.attrs['region.elevation']);
      return;
    }
    throw new Error('no river flat with a raised minimum in seeds 1–6');
  });
});

describe('no land strips inside water (found in the browser)', () => {
  const distToEdge = (fp: RegionNode['geometry']['footprint'], x: number, z: number) => {
    let best = Infinity;
    for (const poly of fp) for (const ring of poly) for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
    }
    return best;
  };
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`keeps every triangle away from the shore under the water (seed ${seed})`, () => {
      const r = run({ ponds: 3, pondSize: 6 }, seed);
      const river = r.children.find(c => c.kind === 'river');
      for (const w of r.children.filter(c => WATER.has(c.kind))) {
        const g = w.data!.ground!;
        for (const [i, j, k] of g.triangles) {
          const cx = (g.points[i][0] + g.points[j][0] + g.points[k][0]) / 3;
          const cz = (g.points[i][1] + g.points[j][1] + g.points[k][1]) / 3;
          if (distToEdge(w.geometry.footprint, cx, cz) < 3) continue;
          const cy = (g.points[i][2] + g.points[j][2] + g.points[k][2]) / 3;
          const surface = w.kind === 'river' ? riverSurfaceAt(river!.data!.course!, river!.data!.profile!, [cx, cz]) : (w.attrs.surface as number);
          expect(cy, `${w.id} at (${cx.toFixed(0)}, ${cz.toFixed(0)})`).toBeLessThan(surface);
        }
      }
    });
  }

  it('keeps points shared by the river and the sea under the water', () => {
    for (const seed of [1, 2, 3, 4]) {
      const r = run({}, seed);
      const river = r.children.find(c => c.kind === 'river'), sea = r.children.find(c => c.kind === 'sea');
      if (!river || !sea) continue;
      const k = (p: number[]) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
      const seaPts = new Map(sea.data!.ground!.points.map(p => [k(p), p[2]]));
      const land = new Set(r.children.filter(c => !WATER.has(c.kind)).flatMap(c => c.data!.ground!.points.map(k)));
      for (const p of river.data!.ground!.points) {
        if (!seaPts.has(k(p)) || land.has(k(p))) continue;
        expect(p[2]).toBeLessThanOrEqual(0);
        expect(seaPts.get(k(p))!).toBeCloseTo(p[2], 6);
      }
    }
  });
});

describe('strict pond rule (irregular cells)', () => {
  it('keeps ponds from touching the sea, the river or each other, even at a corner', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const r = run({ ponds: 6, pondSize: 3, irregularity: 1 }, seed);
      const ponds = r.children.filter(c => c.kind === 'pond');
      for (const p of ponds) {
        const grown = offsetPolygons(p.geometry.footprint, 1);
        for (const o of r.children) {
          if (o === p || !WATER.has(o.kind)) continue;
          expect(area(intersect(grown, o.geometry.footprint)), `${p.id} vs ${o.id}, seed ${seed}`).toBeLessThan(1e-6);
        }
      }
    }
  }, 60_000);
});

describe('no cliffs from irregular cells (found in the browser)', () => {
  it('keeps very steep land triangles rare', () => {
    for (const seed of [1, 2, 3, 4]) {
      const r = run({}, seed);
      let total = 0, over55 = 0, over70 = 0;
      for (const c of r.children.filter(k => k.kind === 'slope' || k.kind === 'hills')) {
        const g = c.data!.ground!;
        for (const [i, j, k] of g.triangles) {
          const a = g.points[i], b = g.points[j], d = g.points[k];
          const ux = b[0] - a[0], uz = b[1] - a[1], uy = b[2] - a[2], vx = d[0] - a[0], vz = d[1] - a[1], vy = d[2] - a[2];
          const ny = ux * vz - uz * vx, nx = uz * vy - uy * vz, nz = uy * vx - ux * vy;
          const ang = Math.acos(Math.abs(ny) / Math.hypot(nx, ny, nz)) * 180 / Math.PI;
          total++; if (ang > 55) over55++; if (ang > 70) over70++;
        }
      }
      expect(over70 / total, `seed ${seed}`).toBeLessThan(0.01);
      expect(over55 / total, `seed ${seed}`).toBeLessThan(0.03);
    }
  });
});

describe('no flat fins (found in the browser)', () => {
  it('keeps every point of a flat no higher than its highest edge point', () => {
    for (const [irregularity, seed] of [[0.5, 1], [0.5, 2], [0.5, 3], [1, 1], [1, 2], [1, 3], [1, 4]] as const) {
      const r = run({ irregularity }, seed);
      for (const f of r.children.filter(c => c.kind === 'flat')) {
        const k = (p: number[]) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
        const edge = new Set(f.geometry.footprint.flat(2).map(k));
        const pts = f.data!.ground!.points;
        const edgeMax = Math.max(...pts.filter(p => edge.has(k(p))).map(p => p[2]));
        for (const p of pts) expect(p[2], `${f.id} irr ${irregularity} seed ${seed}`).toBeLessThanOrEqual(edgeMax + 0.01);
      }
    }
  }, 60_000);
});

describe('rounded ponds (polygonal shorelines seen in the browser)', () => {
  it('has no sharp corner on any pond outline', () => {
    const turn = (ring: number[][], i: number) => {
      const a = ring[(i + ring.length - 1) % ring.length], b = ring[i], c = ring[(i + 1) % ring.length];
      let d = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])) * 180 / Math.PI;
      return d > 180 ? 360 - d : d;
    };
    // Cell outlines made almost every pond vertex a corner; now only the tips of narrow
    // fingers turn sharply.
    let ponds = 0, vertices = 0, sharp = 0;
    for (const [irregularity, seed] of [[0, 1], [0.5, 1], [0.5, 2], [1, 3]] as const) {
      const r = run({ irregularity, ponds: 4 }, seed);
      for (const p of r.children.filter(c => c.kind === 'pond')) {
        ponds++;
        const ring = p.geometry.footprint[0][0];
        vertices += ring.length;
        sharp += ring.filter((_, i) => turn(ring, i) > 30).length;
      }
    }
    expect(sharp / vertices).toBeLessThan(0.05);
    expect(ponds).toBeGreaterThan(4);
  }, 60_000);
});

describe('ponds never touch (two shared a corner at irregularity 0, seed 5)', () => {
  it('keeps every pair of ponds apart, even at a corner', () => {
    for (const [irregularity, seed] of [[0, 5], [0, 1], [0.5, 2], [1, 3]] as const) {
      const ponds = run({ irregularity, ponds: 4 }, seed).children.filter(c => c.kind === 'pond');
      for (let i = 0; i < ponds.length; i++) for (let j = i + 1; j < ponds.length; j++) {
        const contact = area(intersect(offsetPolygons(ponds[i].geometry.footprint, 0.5), ponds[j].geometry.footprint));
        expect(contact, `${ponds[i].id} / ${ponds[j].id}, irr ${irregularity} seed ${seed}`).toBe(0);
      }
    }
  }, 60_000);
});

describe('a kind is a grade (2026-12-30-terrain-grades-design.md)', () => {
  /** each region's grade as built, %, by area, and how much of it is steeper than `over` */
  const graded = (n: RegionNode, over: number) => {
    const g = n.data!.ground!;
    let all = 0, sum = 0, steep = 0;
    for (const t of g.triangles) {
      const [a, b, c] = t.map(i => g.points[i]), u = b.map((v, i) => v - a[i]), v = c.map((w, i) => w - a[i]), plan = Math.abs(u[0] * v[1] - u[1] * v[0]);
      if (!plan) continue;
      const grade = (100 * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2])) / plan;
      all += plan; sum += grade * plan;
      if (grade > over) steep += plan;
    }
    return { all, mean: sum / all, steep };
  };

  it('builds flats flat, slopes that climb, and hills steeper, at 10 km', () => {
    const LIMIT = { flat: 2, slope: 12, hills: 40 }, of = { flat: { all: 0, steep: 0 }, slope: { all: 0, steep: 0 }, hills: { all: 0, steep: 0 } };
    for (let seed = 1; seed <= 12; seed++) for (const n of run(byField(defaultsFor(terrain.settings)), seed, 10_000).children) {
      if (!(n.kind in LIMIT)) continue;
      const k = n.kind as keyof typeof LIMIT, r = graded(n, LIMIT[k]);
      of[k].all += r.all; of[k].steep += r.steep;
      const [least, most] = { flat: [0, 1], slope: [1.8, 11], hills: [8, 30] }[k];
      expect(r.mean, `seed ${seed} ${n.id}`).toBeGreaterThanOrEqual(least);
      expect(r.mean, `seed ${seed} ${n.id}`).toBeLessThanOrEqual(most);
    }
    for (const k of ['flat', 'slope', 'hills'] as const) { expect(of[k].all, k).toBeGreaterThan(0); expect(of[k].steep / of[k].all, k).toBeLessThan(0.01); }
    // and there's still some of everything
    expect(of.slope.all / of.flat.all).toBeGreaterThan(0.3);
  });

  it('climbs no higher than the relief', () => {
    for (const seed of [1, 2]) for (const n of run({ ...byField(defaultsFor(terrain.settings)), relief: 100 }, seed, 30_000).children)
      for (const p of n.data?.ground?.points ?? []) expect(p[2]).toBeLessThanOrEqual(100 + 1e-6);
  });

  it('keeps to a grade a user sets', () => {
    const settings = byField(defaultsFor(terrain.settings)), n = run(settings, 2, 10_000).children.filter(c => c.kind === 'slope').sort((a, b) => area(b.geometry.footprint) - area(a.geometry.footprint))[0];
    const at = interiorPoint(n.geometry.footprint[0]), set = (grade: number) => {
      const kids = run(settings, 2, 10_000, [{ id: 'o', stage: 'terrain', kind: 'slope', anchor: at, settings: { 'region.grade': grade }, createdAt: 't' }]).children;
      return kids.find(c => containsPoint(c.geometry.footprint, at))!;
    };
    const gentle = set(4), steep = set(9.5);
    expect(gentle.attrs['region.grade']).toBe(4);
    expect(steep.attrs['region.grade']).toBe(9.5);
    expect(graded(steep, 0).mean).toBeGreaterThan(1.5 * graded(gentle, 0).mean);
  });
});

describe('flats are flat', () => {
  it('keeps flats away from water nearly level', () => {
    // (Flats touching water may tilt toward river banks and the shore: accepted, water wins.)
    // Regions unsplit (regionSize 100): a split river flat's inland pieces step with the river
    // like the rest of it, but touch no water, so they'd count here though nothing changed.
    let total = 0, steep = 0;
    const k = (p: number[]) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
    for (const irregularity of [0, 0.5, 1]) for (const seed of [1, 2, 3, 4]) {
      const kids = run({ irregularity, regionSize: 100 }, seed).children;
      const wet = new Set(kids.filter(c => WATER.has(c.kind)).flatMap(c => c.data!.ground!.points.map(k)));
      for (const f of kids.filter(c => c.kind === 'flat')) {
        const g = f.data!.ground!;
        if (g.points.some(p => wet.has(k(p)))) continue;
        for (const [i, j, l] of g.triangles) {
          const p = g.points[i], q = g.points[j], r = g.points[l];
          const ux = q[0] - p[0], uz = q[1] - p[1], uy = q[2] - p[2], vx = r[0] - p[0], vz = r[1] - p[1], vy = r[2] - p[2];
          const nx = uz * vy - uy * vz, ny = ux * vz - uz * vx, nz = uy * vx - ux * vy;
          const plan = Math.abs(ny) / 2;
          total += plan;
          if (Math.acos(Math.abs(ny) / Math.hypot(nx, ny, nz)) > 5 * Math.PI / 180) steep += plan;
        }
      }
    }
    expect(total).toBeGreaterThan(0);
    expect(steep / total).toBeLessThan(0.02);
  }, 120_000);
});

describe('no gaps between the land and the water (sky seen through a river bank)', () => {
  it('has every region meet its neighbors at one height, all along their edges', () => {
    for (const seed of [1, 3, 4, 16, 39]) {
      const { tree } = generate({ doc: { ...createCityDoc({ name: 'g', seed, now: 'n', id: 'o', stages: [terrain] }), generatedThrough: 0 }, fromStage: 0, stages: [terrain] });
      const regions = tree.children.map(n => ({ id: n.id, g: n.data!.ground! })), off: string[] = [];
      for (const { id, g } of regions) {
        const sides = new Map<string, number>(), key = (i: number, j: number) => (i < j ? `${i},${j}` : `${j},${i}`);
        for (const [i, j, k] of g.triangles) for (const e of [key(i, j), key(j, k), key(k, i)]) sides.set(e, (sides.get(e) ?? 0) + 1);
        const rim = new Set([...sides].filter(([, n]) => n === 1).flatMap(([e]) => e.split(',').map(Number)));
        for (const i of rim) for (const o of regions) {
          const h = o.id === id ? null : heightOnSurface(o.g, g.points[i][0], g.points[i][1]);
          if (h !== null && Math.abs(h - g.points[i][2]) > 0.2) off.push(`${seed}: ${id} ${(g.points[i][2] - h).toFixed(1)} m over ${o.id}`);
        }
      }
      expect(off).toEqual([]);
    }
  });
});
