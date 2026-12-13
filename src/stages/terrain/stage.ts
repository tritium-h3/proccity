// The terrain stage (v2): water carves the site, land is divided into Voronoi cells, a rule
// table classifies them, same-kind neighbours merge into regions, and every vertex gets an
// elevation. Each region stores its own constrained triangulation (data.ground). Fine
// detail is cosmetic and lives in the renderer's shader.

import { settingsFrom, type Names } from '../settings.js';
import { NAME_FIELD } from '../../naming/fields.js';
import { nameRegions } from './names.js';
import { childId } from '../../doc/tree.js';
import type { GroundSurface, MultiPolygon, Point2, Polygon, RegionNode, Settings } from '../../doc/types.js';
import { difference, offsetPolygons, union } from '../../grammar/clipper.js';
import { area, containsPoint } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import type { Stage } from '../types.js';
import type { RegionGroup } from './rules.js';
import { buildCells, vkey } from './cells.js';
import { computeLevels, riverSurfaceAt } from './elevation.js';
import { decimate } from './decimate.js';
import { constrainedSurface } from './ground.js';
import { classify, mergeRegions, steppedFlats } from './rules.js';
import { roundPonds } from './ponds.js';
import { splitGroup } from './split.js';
import { layoutWater, riverProfile, type Shore } from './water.js';

const SEA_DEPTH = 15;
const RIVER_DEPTH = 3;
const POND_DEPTH = 2;
// Simplification tolerances (m): every region's surface is decimated after it's built.
// Boundary vertices are never removed, so regions still meet exactly. Beds are hidden under
// the water, so they may be coarser.
const LAND_TOLERANCE = 0.25;
const BED_TOLERANCE = 0.5;

/** Bed points on a grid inside a water footprint. Without them the triangulation can span a
 *  pond or river from bank to bank using only bank-height points, leaving a ridge above
 *  the water (seen as a land strip across a multi-cell pond, or at the river mouth). */
function bedPoints(fp: MultiPolygon, spacing: number, elevation: (p: Point2) => number): [number, number, number][] {
  const out: [number, number, number][] = [];
  const xs = fp.flat(2).map(p => p[0]), zs = fp.flat(2).map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  for (let x = x0 + spacing / 2; x < x1; x += spacing) {
    for (let z = z0 + spacing / 2; z < z1; z += spacing) {
      if (containsPoint(fp, [x, z])) out.push([x, z, elevation([x, z])]);
    }
  }
  return out;
}
/** Bed points along a ring `inset` metres inside a water footprint, every `spacing` metres:
 *  the grid misses narrow fingers of a rounded pond, where triangles joining only bank points
 *  left land standing above the water. */
function insetBedPoints(fp: MultiPolygon, inset: number, spacing: number, elevation: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const poly of offsetPolygons(fp, -inset)) for (const ring of poly) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / spacing));
      for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, elevation]);
    }
  }
  return out;
}
const r1 = (v: number) => Math.round(v * 10) / 10;

function distToLine(p: Point2, line: Point2[]): number {
  let best = Infinity;
  for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(p[0] - (ax + dx * t), p[1] - (az + dz * t)));
  }
  return best;
}

/** Distance from a point to a polygon's outline (inside or out). */
function ringDistance(poly: Polygon, p: Point2): number {
  let best = Infinity;
  for (const ring of poly) for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(p[0] - (ax + dx * t), p[1] - (az + dz * t)));
  }
  return best;
}

function distanceToPolygon(poly: Polygon, p: Point2): number {
  if (containsPoint([poly], p)) return 0;
  let best = Infinity;
  for (const ring of poly) for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    const dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(p[0] - (ax + dx * t), p[1] - (az + dz * t)));
  }
  return best;
}

/** Elevation range and area-weighted mean steepness (degrees) of a surface. */
function surfaceStats(g: GroundSurface) {
  let min = Infinity, max = -Infinity, wsum = 0, asum = 0;
  for (const p of g.points) { min = Math.min(min, p[2]); max = Math.max(max, p[2]); }
  for (const [i, j, k] of g.triangles) {
    const a = g.points[i], b = g.points[j], c = g.points[k];
    const ux = b[0] - a[0], uz = b[1] - a[1], uy = b[2] - a[2];
    const vx = c[0] - a[0], vz = c[1] - a[1], vy = c[2] - a[2];
    const nx = uz * vy - uy * vz, ny = ux * vz - uz * vx, nz = uy * vx - ux * vy; // (x, z, y) cross
    const plan = Math.abs(ny) / 2;
    const len = Math.hypot(nx, ny, nz);
    if (!plan || !len) continue;
    wsum += (Math.acos(Math.abs(ny) / len) * 180 / Math.PI) * plan;
    asum += plan;
  }
  return { minElevation: r1(min), maxElevation: r1(max), meanSteepness: r1(asum ? wsum / asum : 0) };
}

/** This stage's settings under the names they go by (`level.value`: the level that uses each). */
export const TERRAIN_NAMES = {
  relief: 'site.relief',
  hilliness: 'site.hilliness',
  shore: 'site.shore',
  river: 'site.river',
  riverWidth: 'site.river-width',
  flatWidth: 'site.flat-width',
  ponds: 'site.ponds',
  pondSize: 'site.pond-size',
  cellSize: 'site.cell-size',
  irregularity: 'site.irregularity',
  regionSize: 'site.region-size',
} satisfies Names;

export const terrain: Stage = {
  id: 'terrain',
  title: 'Terrain',
  settings: [
    { key: TERRAIN_NAMES.relief, label: 'Relief', type: 'number', min: 100, max: 1600, step: 50, default: 600, unit: 'm', help: 'Height range across the site' },
    { key: TERRAIN_NAMES.hilliness, label: 'Hilliness', type: 'number', min: 0, max: 1, step: 0.05, default: 0.5, help: 'More hills, and bumpier ground' },
    { key: TERRAIN_NAMES.shore, label: 'Shore', type: 'choice', default: 'south', options: [
      { value: 'none', label: 'None' }, { value: 'north', label: 'North' }, { value: 'east', label: 'East' },
      { value: 'south', label: 'South' }, { value: 'west', label: 'West' }] },
    { key: TERRAIN_NAMES.river, label: 'River', type: 'boolean', default: true },
    { key: TERRAIN_NAMES.riverWidth, label: 'River width', type: 'number', min: 40, max: 450, step: 10, default: 150, unit: 'm' },
    { key: TERRAIN_NAMES.flatWidth, label: 'Flat width', type: 'number', min: 0, max: 5, step: 1, default: 3, help: 'How many cells deep the coastal and river flats run' },
    { key: TERRAIN_NAMES.ponds, label: 'Ponds', type: 'number', min: 0, max: 6, step: 1, default: 2 },
    { key: TERRAIN_NAMES.pondSize, label: 'Pond size', type: 'number', min: 100, max: 2250, step: 50, default: 200, unit: 'ha', help: 'Roughly how big each pond grows' },
    { key: TERRAIN_NAMES.cellSize, label: 'Cell size', type: 'number', min: 900, max: 3750, step: 150, default: 1800, unit: 'm', help: 'How finely the land is divided' },
    { key: TERRAIN_NAMES.irregularity, label: 'Irregularity', type: 'number', min: 0, max: 1, step: 0.05, default: 0.5, help: 'How many cells are cut into wedges and triangles' },
    { key: TERRAIN_NAMES.regionSize, label: 'Region size', type: 'number', min: 1000, max: 22500, step: 500, default: 2500, unit: 'ha', help: 'Big areas are cut into regions of about this size' },
  ],
  overridable: {
    flat: [{ key: 'region.elevation', label: 'Elevation', type: 'number', min: 1, max: 400, step: 1, default: 3, unit: 'm' }, NAME_FIELD],
    slope: [NAME_FIELD], hills: [NAME_FIELD], pond: [NAME_FIELD], river: [NAME_FIELD],
  },

  validateOverride(node, key, value) {
    if (node.kind !== 'flat' || key !== 'region.elevation' || typeof value !== 'number') return null;
    const min = Number(node.attrs.minElevation ?? 1);
    return value < min ? `elevation: ${value} (the minimum here is ${min} m, beside the river)` : null;
  },

  // A split flat's pieces share one level, so an edit on any piece is an edit to all of them.
  overrideScope(node, keys) {
    // Only for the level: each piece keeps its own name.
    return node.kind === 'flat' && keys.includes('region.elevation') && typeof node.attrs.levelGroup === 'number' ? `flat-level:${node.attrs.levelGroup}` : node.id;
  },

  run({ leaves, settings, rng, overridesForStage, naming }) {
    const site = leaves.find(l => l.kind === 'site');
    if (!site) return { children: new Map() };
    const s = settingsFrom(settings, TERRAIN_NAMES) as Settings & { relief: number; hilliness: number; shore: Shore; river: boolean;
      riverWidth: number; flatWidth: number; ponds: number; pondSize: number; cellSize: number; irregularity: number; regionSize: number };
    const footprint = site.geometry.footprint;
    const xs = footprint[0][0].map(p => p[0]);
    const size = Math.max(...xs) - Math.min(...xs);

    // 1. Water carves the site.
    const water = layoutWater({ size, rng, shore: s.shore, river: s.river, riverWidth: s.riverWidth });
    const course = water.river?.course ?? null;
    let profile = course ? riverProfile(course, s.relief, !!water.sea) : null;
    const land = difference(footprint, union(water.sea ?? [], water.river?.polygon ?? []));

    // 2–3. Cells, classification, regions.
    const cells = buildCells(land, footprint, water.sea, water.river?.polygon ?? null, s.cellSize, rng, s.irregularity);
    const classified = classify(cells, { flatWidth: s.flatWidth, hilliness: s.hilliness, ponds: s.ponds, pondSize: s.pondSize }, rng);
    let groups = mergeRegions(cells, classified);
    // Ponds get curved shorelines (cell edges made them very polygonal), before elevations so
    // levels and ground meshes are built on the rounded cells.
    roundPonds(cells, i => classified.kind[i] === 'pond', 0.25 * s.cellSize);

    // Near the coast the land's level is fixed (coastal flats at 2 m + 1 per hop, the shore
    // band at 0.5 m), so the river must come down to meet it: cap the surface 0.5 m below any
    // such cell it passes, then ease back upstream at no more than a 2 % grade. Lowering
    // water is always safe; a straight descent left the lower river perched above the
    // coastal plain.
    if (course && profile && water.sea) {
      // Distances scale with the cell size (they were metres at 120 m cells: 55, 25, 10, 90, 4/16).
      const reach = s.riverWidth / 2 + 0.45 * s.cellSize;
      const fixed = cells.flatMap((cell, i) =>
        // A sea-touching cell's shore band sits at 0.5 m whatever its kind, so that wins.
        cell.touchesSea ? [{ cell, level: 0.5 }] : classified.flatType[i] === 'coastal' ? [{ cell, level: 2 + cell.hop }] : []);
      const capped = profile.map((v, k) => {
        let cap = v;
        for (const f of fixed) if (distanceToPolygon(f.cell.poly, course[k]) <= reach) cap = Math.min(cap, f.level - 0.5);
        return Math.max(0, cap);
      });
      for (let k = capped.length - 2; k >= 0; k--) {
        const seg = Math.hypot(course[k + 1][0] - course[k][0], course[k + 1][1] - course[k][1]);
        capped[k] = Math.min(capped[k], capped[k + 1] + 0.02 * seg);
      }
      profile = capped.map(v => Math.round(v * 100) / 100);
    }

    // Levels draw their noise from the rng once, replayed on every pass below, so re-running
    // them after a reclassification is deterministic (and the first pass is unchanged).
    const noise = cells.map(() => rng());
    const levelsFor = (groups: RegionGroup[]) => {
      // A river flat can't sit below the river beside it: its lowest legal level is half a
      // metre above the highest river surface at any of its cells' corners.
      const minLevel = groups.map(g => (g.kind === 'flat' && course && profile && g.cells.some(ci => cells[ci].touchesRiver || cells[ci].nearest === 'river')
        ? Math.ceil(Math.max(...g.cells.flatMap(ci => cells[ci].poly[0].map(p => riverSurfaceAt(course, profile, p)))) + 0.5)
        : 1));
      // This stage's own overrides shape its output: flat elevation, matched by anchor. One
      // below the flat's minimum is ignored here and dropped (with a toast) by resolution.
      const overrides: { group: number; elevation: number }[] = [];
      // Oldest first, so the newest override on a flat (on any of its pieces) wins.
      for (const o of [...overridesForStage].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
        const e = o.settings['region.elevation'];
        if (o.kind !== 'flat' || typeof e !== 'number') continue;
        const gi = groups.findIndex(g => g.kind === 'flat' && g.cells.some(ci => containsPoint([cells[ci].poly], o.anchor)));
        if (gi >= 0 && e >= minLevel[gi]) overrides.push({ group: gi, elevation: Math.max(1, Math.round(e)) });
      }
      let i = 0;
      const levels = computeLevels(cells, classified, groups, {
        relief: s.relief, hilliness: s.hilliness, flatWidth: s.flatWidth, course, profile,
        sea: water.sea, river: water.river?.polygon ?? null, overrides,
      }, () => noise[i++]);
      return { levels, minLevel };
    };

    // 4. Elevations. Flats at very different levels never touch: the higher flat's cells along
    //    the contact become slope, so the drop is a slope cell instead of a tilted flat. A
    //    shelf's level is its cells' average, so levels are recomputed after each change.
    let { levels, minLevel } = levelsFor(groups);
    for (let pass = 0; pass < 6; pass++) {
      const flip = steppedFlats(cells, classified, groups, levels.flatLevel);
      if (!flip.length) break;
      for (const ci of flip) { classified.kind[ci] = 'slope'; classified.flatType[ci] = null; }
      groups = mergeRegions(cells, classified);
      ({ levels, minLevel } = levelsFor(groups));
    }
    const vertexElevation = (p: Point2) => levels.vertex.get(vkey(p));
    // The unsplit flat each region came from: its pieces share one level and one override scope.
    let levelGroup: number[] = groups.map((_, gi) => gi);

    // Big land regions are cut at their necks into pieces of about regionSize. This runs after
    // levels, so a flat's pieces keep its one level (and its minimum) and stay flush.
    {
      const split: RegionGroup[] = [], splitMin: number[] = [], splitParent: number[] = [];
      groups.forEach((g, gi) => {
        const pieces = g.kind === 'flat' || g.kind === 'slope' || g.kind === 'hills' ? splitGroup(g.cells, cells, s.regionSize * 1e4) : [g.cells];
        for (const p of pieces) { split.push({ ...g, cells: p }); splitMin.push(minLevel[gi]); splitParent.push(gi); }
      });
      groups = split;
      minLevel = splitMin;
      levelGroup = splitParent;
    }

    // 5. Regions with their ground surfaces.
    const out: RegionNode[] = [];
    const node = (name: string, kind: string, fp: MultiPolygon, attrs: RegionNode['attrs'], data: NonNullable<RegionNode['data']>): RegionNode => ({
      id: childId(site.id, name), name, kind, stage: 'terrain', geometry: makeSlab(fp), attrs, children: [],
      data, dataStage: Object.fromEntries(Object.keys(data).map(k => [k, 'terrain'])),
    });

    // River first: the sea reuses the river's bed heights for the points they share at the
    // mouth, so the two meet below the water instead of at bank height.
    const riverEdge = new Map<string, number>();
    let riverNode: RegionNode | null = null;
    if (water.river && course && profile && area(water.river.polygon) > 0) {
      const surf = (p: Point2) => riverSurfaceAt(course, profile, p);
      const bedAt = (p: Point2) => surf(p) - RIVER_DEPTH;
      // Bed points follow the river's width (25 m at 40 m), not the cell size: spaced farther
      // than the river is wide, triangles joined bank to bank over the water at bank height.
      const bedStep = 0.625 * s.riverWidth;
      let lastBed = 0;
      const bed: [number, number, number][] = [
        // Course points about every 25 m (the grid's spacing); every one (~8 m apart) only
        // added triangles under the water.
        ...course.flatMap((p, i): [number, number, number][] => {
          if (i > 0 && i < course.length - 1 && Math.hypot(p[0] - course[lastBed][0], p[1] - course[lastBed][1]) < bedStep) return [];
          lastBed = i;
          return [[p[0], p[1], profile[i] - RIVER_DEPTH]];
        }),
        ...bedPoints(water.river.polygon, bedStep, bedAt),
      ];
      // Edge points that aren't land corners border water (the sea at the mouth): bed, not bank.
      const ground = decimate(constrainedSurface(water.river.polygon, p => {
        const v = vertexElevation(p);
        if (v !== undefined) return v;
        const e = bedAt(p);
        riverEdge.set(vkey(p), e);
        return e;
      }, bed), BED_TOLERANCE);
      riverNode = node('river', 'river', water.river.polygon,
        { water: 'fresh', flow: 'flowing', width: s.riverWidth, sourceSurface: profile[0], mouthSurface: profile[profile.length - 1] },
        { ground, course, profile });
    }
    if (water.sea && area(water.sea) > 0) {
      const coast = water.coastline!;
      const depth = (p: Point2) => -SEA_DEPTH * Math.min(1, distToLine(p, coast) / (0.15 * size));
      // The bed shelves: at least 2 m down off the coast (a line of points 10 m out), so no
      // triangle between shore points and a barely-submerged bed point pokes above the sea.
      const shelf: [number, number, number][] = [];
      for (let k = 1; k + 1 < coast.length; k++) {
        const [ax, az] = coast[k - 1], [bx, bz] = coast[k + 1];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        const nx = -(bz - az) / len, nz = (bx - ax) / len;
        for (const sgn of [1, -1]) {
          const q: Point2 = [coast[k][0] + nx * (s.cellSize / 12) * sgn, coast[k][1] + nz * (s.cellSize / 12) * sgn];
          if (containsPoint(water.sea, q)) { shelf.push([q[0], q[1], -2]); break; }
        }
      }
      const bed = (p: Point2) => Math.min(-2, depth(p));
      const ground = decimate(constrainedSurface(water.sea, p => vertexElevation(p) ?? riverEdge.get(vkey(p)) ?? depth(p),
        [...shelf, ...bedPoints(water.sea, 0.75 * s.cellSize, bed)]), BED_TOLERANCE);
      out.push(node('sea', 'sea', water.sea, { water: 'salt', flow: 'still', surface: 0 }, { ground }));
    }
    if (riverNode) out.push(riverNode);

    const counters = { flat: 0, slope: 0, hills: 0, pond: 0 };
    for (const [gi, g] of groups.entries()) {
      const polys = g.cells.map(ci => cells[ci].poly);
      const fp = polys.length === 1 ? [polys[0]] : union(polys, []);
      const interior: [number, number, number][] = [];
      for (const ci of g.cells) {
        // A thin cell's centre can sit a metre from its own corners at a different height (a
        // micro-cliff); such cells just interpolate from their corners.
        // A centre adds nothing where the corners already define the surface: a flat cell whose
        // corners all sit at its level, or a pond cell (its bed comes from the ring below).
        const level = levels.centre[ci];
        const redundant = g.kind === 'pond'
          || (g.kind === 'flat' && cells[ci].poly[0].every(p => Math.abs((vertexElevation(p) ?? NaN) - level) < 1e-6));
        if (!redundant && distanceToPolygon(cells[ci].poly, cells[ci].seed) === 0 && ringDistance(cells[ci].poly, cells[ci].seed) >= 3) {
          interior.push([cells[ci].seed[0], cells[ci].seed[1], levels.centre[ci]]);
        }
        for (const ring of cells[ci].poly) for (const p of ring) interior.push([p[0], p[1], vertexElevation(p) ?? levels.centre[ci]]);
      }
      const fallback = (p: Point2) => {
        // A footprint vertex the union created (rare): nearest member corner's elevation.
        let best = levels.centre[g.cells[0]], bd = Infinity;
        for (const q of interior) { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; best = q[2]; } }
        return best;
      };
      if (g.kind === 'pond') {
        const surface = levels.pondSurface[g.cells[0]]!;
        // A ring of bed points just inside the shore is enough: no triangle can join bank
        // points across the pond past it, and the bed inside is flat (a grid only added
        // triangles under the water).
        interior.push(...insetBedPoints(fp, s.cellSize / 30, s.cellSize / 7.5, surface - POND_DEPTH));
      }
      const ground = decimate(constrainedSurface(fp, p => vertexElevation(p) ?? fallback(p), interior), g.kind === 'pond' ? BED_TOLERANCE : LAND_TOLERANCE);
      const name = `${g.kind}:${counters[g.kind]++}`;
      if (g.kind === 'pond') {
        out.push(node(name, 'pond', fp, { water: 'fresh', flow: 'still', surface: r1(levels.pondSurface[g.cells[0]]!) }, { ground }));
      } else if (g.kind === 'flat') {
        const lv = g.cells.map(ci => levels.flatLevel[ci]!);
        out.push(node(name, 'flat', fp, {
          'region.elevation': Math.round(lv.reduce((a, b) => a + b, 0) / lv.length),
          minElevation: minLevel[gi], levelGroup: levelGroup[gi],
          coastal: g.flatType === 'coastal', riverFlat: g.flatType === 'river',
        }, { ground }));
      } else {
        out.push(node(name, g.kind, fp, surfaceStats(ground), { ground }));
      }
    }

    nameRegions(out, naming);
    return {
      children: new Map([[site.id, out]]),
      data: new Map([[site.id, { stats: { pondsPlaced: counters.pond, pondsRequested: s.ponds, cells: cells.length } }]]),
    };
  },
};
