// What the arterials tests share: small sites up to their districts, and measures of the roads laid.

import { ARTERIALS_NAMES } from './stage.js';
import { TERRAIN_NAMES } from '../terrain/stage.js';
import { byName, settingsFrom } from '../settings.js';
import { createSite } from '../../doc/create.js';
import { groundHeightAt } from '../../doc/ground.js';
import { ancestry, attachChildren, leaves } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode, Settings } from '../../doc/types.js';
import { offsetPolyline } from '../../grammar/clipper.js';
import { checkPartition } from '../../grammar/partition.js';
import { area } from '../../grammar/polygon.js';
import { createRng } from '../../pipeline/seeds.js';
import { districts } from '../districts/stage.js';
import { defaultsFor, resolveAttr } from '../settings.js';
import { terrain } from '../terrain/stage.js';
import { arterials } from './stage.js';
import { SMALL_SCALE } from '../testing.js';

// Share of road length allowed inside Countryside land at 30 km. With gateways, a link the tree
// needs across the wilds is a road through a whole Countryside district: seed 2, whose
// developed land comes in islands, has 18% (seed 1 about 6%).
export const WILD_SHARE = 0.2;

export const cache = new Map<string, RegionNode>();
export function upToDistricts(terrainOver: Partial<Settings>, seed: number): RegionNode {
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

export function run(over: Partial<Settings> = {}, seed = 1, terrainOver: Partial<Settings> = {}) {
  const tree = upToDistricts(terrainOver, seed);
  const settings = { ...defaultsFor(arterials.settings), ...SMALL_SCALE.arterials, ...byName(over, ARTERIALS_NAMES) } as Settings;
  const out = arterials.run({ tree, leaves: leaves(tree), settings, rng: createRng(seed * 13 + 5), attr: () => undefined, overridesForStage: [] });
  const site = out.data!.get('site')!;
  return { tree, out, roads: site.roads!, stats: site.stats!, settings: settingsFrom(settings, ARTERIALS_NAMES) };
}

export const perimeter = (mp: MultiPolygon) => mp.flat().reduce((s, ring) => s + ring.reduce((t, p, i) => t + Math.hypot(p[0] - ring[(i + 1) % ring.length][0], p[1] - ring[(i + 1) % ring.length][1]), 0), 0);
export function partition(parent: RegionNode, kids: RegionNode[]) {
  const tol = Math.max(0.01, 0.001 * kids.reduce((s, k) => s + perimeter(k.geometry.footprint), 0));
  return checkPartition(parent.geometry, kids.map(k => k.geometry), Math.max(1e-6, tol / area(parent.geometry.footprint))).problems;
}
export const districtsOf = (tree: RegionNode) => tree.children.flatMap(r => r.children.filter(c => c.kind === 'district'));
export const band = (points: Point2[], width: number) => offsetPolyline(points, width / 2, 'round');
export function samples(points: Point2[], step = 10): Point2[] {
  const out: Point2[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]);
  }
  if (points.length) out.push(points[points.length - 1]);
  return out;
}
export function meanGrade(tree: RegionNode, pts: Point2[]) {
  let rise = 0, run = 0;
  for (let i = 0; i + 1 < pts.length; i++) {
    const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
    rise += Math.abs(groundHeightAt(tree, ...pts[i + 1]) - groundHeightAt(tree, ...pts[i]));
    run += d;
  }
  return run ? rise / run : 0;
}
