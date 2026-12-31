// What a generated city comes to: how its land is used, how dense it is and what stands beside what, who'd live and
// work there, and what didn't come out. Numbers only; `draw.ts` and `index.ts` make a page of them.

import { gzipSync } from 'node:zlib';
import { createCityDoc } from '../../src/doc/create.js';
import type { MultiPolygon, Point2, RegionNode } from '../../src/doc/types.js';
import { area, centroid, simplifyLine } from '../../src/grammar/polygon.js';
import { generate } from '../../src/pipeline/generate.js';
import { countsOf } from '../../src/pipeline/reports.js';
import { rasterize } from '../../src/scene/rasterize.js';
import { isSpecial, USES, type Special, type Zone } from '../../src/stages/blocks/rules.js';
import { TYPES, type DistrictType } from '../../src/stages/districts/rules.js';
import { STAGES } from '../../src/stages/index.js';

/** What land is for. `spare`: in town, but nothing's on it (open ground inside blocks, vacant lots). `empty`: nothing divides it. */
export const LAND_USES = ['homes', 'shops', 'offices', 'mixed', 'streets', 'parks', 'services', 'open', 'farms', 'spare', 'empty'] as const;
export type LandUse = typeof LAND_USES[number];

/** Rough figures: m² of floor a resident, an office job and a shop job take. */
export const FLOOR = { resident: 50, office: 25, shop: 45 };
/** A step this big between neighbors, on the density ladder of 0–9, is a cliff. */
export const CLIFF = 4;

export interface Measured {
  seed: number; seconds: number; mb: number; gzipMb: number;
  /** ha */
  land: number;
  /** ha of each use, by the type of district it's in */
  uses: Record<DistrictType, Record<LandUse, number>>;
  /** ha covered by buildings, by the type of district */
  built: Record<DistrictType, number>;
  /** ha at each density step, 0–9 */
  steps: number[];
  /** km of border between land at different steps, by how many steps apart (1–9) */
  jumps: number[];
  /** km of downtown's border along each type of district */
  downtown: Record<DistrictType, number>;
  floor: { homes: number; offices: number; shops: number };
  buildings: number; towers: number; lots: number;
  /** lots nothing could be laid out on; blocks with no zone; pieces that couldn't be made of what they were handed */
  refused: number; unzoned: number; gaveUp: number;
  /** arterial loops round one or two districts, ends that go nowhere, and districts with a single way in */
  /** m from homes in town (all but rural land), as the crow flies, by how many live there: half are nearer than the first, nine in ten than the second */
  walk: Record<'park' | 'school' | 'fire-station' | 'hospital', [number, number]>;
  localLoops: number; deadEnds: number; oneWayIn: number;
  map: { size: number; shapes: { step: number | 'water'; rings: Point2[][] }[]; roads: Point2[][] };
}

/** what's as good as a park to walk to */
const GREEN = new Set(['park', 'plaza', 'square', 'playground', 'sports-field', 'shore']);
const HA = 1e4, WATER = new Set(['sea', 'river', 'pond']), STREETS = new Set(['arterial', 'collector', 'local']);
const byType = <T,>(make: () => T) => Object.fromEntries(TYPES.map(t => [t, make()])) as Record<DistrictType, T>;

const SET_ASIDE: Record<Special, LandUse> = { PK: 'parks', CV: 'services', UT: 'services', OS: 'open', AG: 'farms' };
const purposeOf = (zone: Zone): LandUse => { if (isSpecial(zone)) return SET_ASIDE[zone]; const u = USES[zone]; return u.length > 1 ? 'mixed' : u[0] === 'R' ? 'homes' : u[0] === 'C' ? 'shops' : 'offices'; };

/** A building's floors by use, from its own answers or its lot's. */
export function floorsOf(b: RegionNode, lot: RegionNode, zone: Zone): { R: number; C: number; O: number } {
  const own = b.data?.building?.decisions ?? {}, laid = lot.data?.layout ?? {}, n = (k: string) => Number(own[k] ?? laid[k] ?? 0);
  // (what's built on special lots isn't homes, shops or offices, but a farm's house)
  if (b.attrs.role === 'garage' || (isSpecial(zone) && zone !== 'AG')) return { R: 0, C: 0, O: 0 };
  const out = { R: n('stack.home-stories') || n('body.stories'), C: n('stack.shop-stories'), O: n('stack.office-stories') };
  if (!(out.R + out.C + out.O)) out[USES[zone][0] ?? 'R'] = Math.max(1, Math.round(Number(b.attrs.height) / 3.6));
  return out;
}

export function measure(seed: number): Measured {
  const base = createCityDoc({ name: 'report', seed, now: 'n', id: 'r', stages: STAGES }), t0 = performance.now();
  const doc = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES });
  const seconds = (performance.now() - t0) / 1000, { tree } = doc, json = JSON.stringify({ ...base, tree });
  const out: Measured = {
    seed, seconds, mb: json.length / 1e6, gzipMb: gzipSync(json).length / 1e6, land: 0,
    uses: byType(() => Object.fromEntries(LAND_USES.map(u => [u, 0])) as Record<LandUse, number>), built: byType(() => 0),
    steps: Array<number>(10).fill(0), jumps: Array<number>(10).fill(0), downtown: byType(() => 0),
    floor: { homes: 0, offices: 0, shops: 0 }, buildings: 0, towers: 0, lots: 0, refused: 0, unzoned: 0, gaveUp: doc.gaveUp.length, localLoops: 0, deadEnds: 0, oneWayIn: 0,
    walk: { park: [0, 0], school: [0, 0], 'fire-station': [0, 0], hospital: [0, 0] },
    map: { size: base.site.size, shapes: [], roads: [] },
  };
  const homes: { at: Point2; floor: number }[] = [], places: { use: string; at: Point2 }[] = [];
  // pieces at one density, and each district, for what lies beside what
  const dense: { fp: MultiPolygon; step: number }[] = [], districts: { fp: MultiPolygon; type: DistrictType }[] = [];

  const visit = (n: RegionNode, type: DistrictType, zone?: Zone): void => {
    const fp = n.geometry.footprint, ha = () => area(fp) / HA, add = (u: LandUse) => { out.uses[type][u] += ha(); };
    if (WATER.has(n.kind)) { out.map.shapes.push(shape(fp, 'water')); return; }
    if (n.kind === 'district') { type = n.attrs['district.type'] as DistrictType; districts.push({ fp, type }); }
    const step = n.kind === 'subdistrict' ? Number(n.attrs['subdistrict.step']) : null;
    if (step !== null) { dense.push({ fp, step }); out.steps[step] += ha(); }
    if (STREETS.has(n.kind)) { add('streets'); return; }
    if (n.kind === 'open') { add('spare'); return; }
    if (n.kind === 'block') { zone = n.attrs['block.zone'] as Zone | undefined; if (!zone) out.unzoned++; }
    if (n.kind === 'lot' && zone) {
      const buildings = n.children.filter(c => c.kind === 'building');
      out.lots++;
      const use = n.attrs['lot.use'], center = centroid(fp);
      if (typeof use === 'string') places.push({ use: GREEN.has(use) ? 'park' : use, at: center });
      add(buildings.length || isSpecial(zone) ? purposeOf(zone) : 'spare');
      for (const b of buildings) {
        const m2 = area(b.geometry.footprint), f = floorsOf(b, n, zone);
        if (f.R && type !== 'rural' && type !== 'countryside') homes.push({ at: center, floor: m2 * f.R });
        out.buildings++; out.built[type] += m2 / HA;
        if (Number(b.attrs.height) >= 30) out.towers++;
        out.floor.homes += m2 * f.R; out.floor.shops += m2 * f.C; out.floor.offices += m2 * f.O;
      }
      return;
    }
    if (!n.children.length) { if (n.kind !== 'site') add(step === 0 || type === 'countryside' ? 'empty' : 'spare'); return; }
    // (a piece's children cover it)
    for (const c of n.children) visit(c, type, zone);
  };
  visit(tree, 'countryside');
  out.land = TYPES.reduce((t, k) => t + LAND_USES.reduce((s, u) => s + out.uses[k][u], 0), 0);
  const lived = homes.reduce((s, h) => s + h.floor, 0);
  for (const use of Object.keys(out.walk) as (keyof Measured['walk'])[]) {
    const to = places.filter(p => p.use === use).map(p => p.at), far = homes.map(h => ({ m: Math.min(...to.map(p => Math.hypot(p[0] - h.at[0], p[1] - h.at[1]))), floor: h.floor })).sort((a, b) => a.m - b.m);
    const within = (share: number) => { let s = 0; for (const h of far) if ((s += h.floor) >= share * lived) return h.m; return 0; };
    out.walk[use] = [within(0.5), within(0.9)];
  }
  out.refused = (countsOf(tree, 'layout').empty ?? 0) + (countsOf(tree, 'layout').unusable ?? 0);
  const stats = tree.data?.stats ?? {};
  out.localLoops = stats.localLoops ?? 0; out.deadEnds = stats.deadEnds ?? 0; out.oneWayIn = stats.leaves ?? 0;
  for (const d of dense) out.map.shapes.push(shape(d.fp, d.step));
  out.map.roads = (tree.data?.roads ?? []).map(r => simplifyLine(r.points, 20).map(round));

  // What lies beside what, on a grid of 20 m cells at 10 km: a road's cells go to whichever side is nearer, so both sides of one meet, but not a river's.
  const half = base.site.size / 2, px = 500, cell = base.site.size / px / 1000;
  const sides = (polys: MultiPolygon[], each: (a: number, b: number) => void) => {
    const grid = filled(rasterize(polys.map((fp, i) => ({ footprint: fp, rgba: [(i + 1) & 255, (i + 1) >> 8, 0, 255] })), -half, -half, 2 * half, px), px, 1);
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) for (const o of [x + 1 < px ? 1 : 0, y + 1 < px ? px : 0]) {
      const a = grid[y * px + x], b = grid[y * px + x + o];
      if (o && a && b && a !== b) each(a - 1, b - 1);
    }
  };
  sides(dense.map(d => d.fp), (a, b) => { out.jumps[Math.abs(dense[a].step - dense[b].step)] += cell; });
  sides(districts.map(d => d.fp), (a, b) => {
    const [p, q] = [districts[a].type, districts[b].type];
    if (p === 'financial' && q !== p) out.downtown[q] += cell; else if (q === 'financial' && q !== p) out.downtown[p] += cell;
  });
  return out;
}

const round = (p: Point2): Point2 => [Math.round(p[0]), Math.round(p[1])];
const shape = (fp: MultiPolygon, step: number | 'water') => ({ step, rings: fp.flat().map(r => simplifyLine([...r, r[0]], 15).slice(0, -1).map(round)).filter(r => r.length > 2) });

/** Which piece each cell is in, 1 up, those in none given the nearest within `reach` cells. */
function filled(rgba: Uint8ClampedArray | Uint8Array, px: number, reach: number): Uint16Array {
  let g = new Uint16Array(px * px);
  for (let i = 0; i < g.length; i++) g[i] = rgba[i * 4] + rgba[i * 4 + 1] * 256;
  for (let k = 0; k < reach; k++) {
    const next = g.slice();
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
      const i = y * px + x;
      if (!g[i]) next[i] = (x && g[i - 1]) || (x + 1 < px && g[i + 1]) || (y && g[i - px]) || (y + 1 < px && g[i + px]) || 0;
    }
    g = next;
  }
  return g;
}
