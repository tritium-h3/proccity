// What the roads are laid over: the routing grid, where the water is, and each district's cells and center.

import type { MultiPolygon, Point2, RegionNode, Settings } from '../../doc/types.js';
import { groundHeightAt } from '../../doc/ground.js';
import { area, bounds, centroid, containsPoint } from '../../grammar/polygon.js';
import { BLOCKED, buildGrid, cellOf, centerOf, HILLS, isUsable, LAND, RIVER, stepCost, WILD, type CostParams } from './grid.js';

// Distances scale with the city: the routing grid is spacing/35 (20 m at the old 700 m), but at
// most ~300 cells across; other distances are in cells, spacing or district widths.
const CELLS_PER_SPACING = 35, MAX_GRID = 300;
const WATER = new Set(['sea', 'river', 'pond']);

/** This stage's settings, by their short names. */
export type ArterialSettings = Settings & { spacing: number; redundancy: number; borderRoads: number; exits: number; roadWidth: number; junctionAngle: number; curveRadius: number; maxGrade: number; usableWidth: number };
export type Land = ReturnType<typeof landOf>;

export function landOf(tree: RegionNode, dists: RegionNode[], s: ArterialSettings) {
  const params: CostParams = { maxGrade: s.maxGrade / 100, roadWidth: s.roadWidth, usableWidth: s.usableWidth };

  const terrainKids = tree.children;
  const blocked = terrainKids.filter(n => n.kind === 'sea' || n.kind === 'pond').map(n => n.geometry.footprint);
  const river = terrainKids.find(n => n.kind === 'river');
  const hills = dists.filter(d => d.attrs.terrain === 'hills').map(d => d.geometry.footprint);
  // Countryside land: dearer to cross, and no road ends in or beside it (the owner).
  const wild = dists.filter(d => d.attrs['district.type'] === 'countryside').map(d => d.geometry.footprint);
  const sb = bounds(tree.geometry.footprint);
  const size = Math.max(sb.maxX - sb.minX, sb.maxZ - sb.minZ);
  const onSiteEdge = (p: Point2) => Math.min(Math.abs(p[0] - sb.minX), Math.abs(p[0] - sb.maxX), Math.abs(p[1] - sb.minZ), Math.abs(p[1] - sb.maxZ)) < 0.5;
  const cellM = Math.max(s.spacing / CELLS_PER_SPACING, size / MAX_GRID);
  // Sectors (about 22.5°) a route may turn per step: as many as a curve of the Curve radius
  // turns in one cell, at least one. Two per step at 100 m cells made 90° Vs, drawn as hairpins.
  const maxTurn = Math.max(1, Math.min(2, Math.floor(cellM / ((s.curveRadius * Math.PI) / 8))));
  // Road ends (hubs, spur ends) keep this far from water and Countryside land: hubs on the
  // flat ground beside a pond or river drew dead ends right up to the shore. A cell more
  // than the Usable width, since a road ends at a cell center.
  const keepOff = s.usableWidth + cellM;
  const districtWidth = Math.sqrt(dists.reduce((t, d) => t + area(d.geometry.footprint), 0) / dists.length);
  // Kinds painted in order (later wins); elevations from the terrain's own triangles, water
  // first so land wins along shared edges. Point lookups per cell took seconds at 5 km.
  const water = terrainKids.filter(n => n.kind === 'sea' || n.kind === 'pond' || n.kind === 'river').flatMap(n => n.geometry.footprint);
  // District borders that are really shorelines (water on one side) aren't corridors: they
  // drew roads along river banks and pond shores, and snapping a road onto one spilled it
  // over the water.
  const waterBoxes = water.map(poly => ({ poly: [poly] as MultiPolygon, box: bounds([poly]) }));
  const wetAt = (p: Point2) => waterBoxes.some(w => p[0] >= w.box.minX && p[0] <= w.box.maxX && p[1] >= w.box.minZ && p[1] <= w.box.maxZ && containsPoint(w.poly, p));
  const wetSide = (a: Point2, b: Point2) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1e-9) return false;
    const nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    return wetAt([mx + nx, mz + nz]) || wetAt([mx - nx, mz - nz]);
  };
  const g = buildGrid({
    bounds: { minX: sb.minX, minZ: sb.minZ, size },
    elevAt: (x, z) => groundHeightAt(tree, x, z),
    kindAt: () => LAND,
    kinds: [
      { footprint: tree.geometry.footprint, kind: LAND },
      ...wild.map(footprint => ({ footprint, kind: WILD })),
      ...hills.map(footprint => ({ footprint, kind: HILLS })),
      ...(river ? [{ footprint: river.geometry.footprint, kind: RIVER }] : []),
      ...blocked.map(footprint => ({ footprint, kind: BLOCKED })),
    ],
    surfaces: [...terrainKids.filter(n => WATER.has(n.kind)), ...terrainKids.filter(n => !WATER.has(n.kind))].flatMap(n => (n.data?.ground ? [n.data.ground] : [])),
    districts: dists.map(d => d.geometry.footprint),
    river: river?.geometry.footprint,
    water: [...water, ...tree.geometry.footprint],
    wild,
    // District borders are corridors, but not the site's own edge: roads hugged it.
    skipSegment: (a, b) => (onSiteEdge(a) && onSiteEdge(b)) || wetSide(a, b),
  }, cellM, {
    // Running alongside a border costs out to the Usable width: nearer than that, the strip
    // left between road and border is too thin to use (the owner: roads crept along edges).
    band: Math.max(2 * cellM, s.usableWidth), edgeScale: 0.44 * districtWidth, roadReach: Math.max(8 * cellM, 1.1 * s.usableWidth),
    riverReach: 5 * cellM, bankExtra: cellM / 2, bankReach: keepOff, wildReach: keepOff,
  });
  const usable = (c: number) => isUsable(g.kind[c]);
  // Clear of water and Countryside land. The bank field holds the site edge too; that
  // doesn't count here (hubs have their own edge margin).
  const edgeDist = (p: Point2) => Math.min(p[0] - sb.minX, sb.maxX - p[0], p[1] - sb.minZ, sb.maxZ - p[1]);
  const clear = (c: number) => usable(c) && g.wild[c] >= keepOff && (g.bank[c] >= keepOff || edgeDist(centerOf(g, c)) <= g.bank[c] + 1);
  const gradeAt = (c: number) => {
    const i = c % g.w, j = Math.floor(c / g.w);
    let m = 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= g.w || nj >= g.h) continue;
      m = Math.max(m, Math.abs(g.elev[nj * g.w + ni] - g.elev[c]) / g.cell);
    }
    return m;
  };
  const estimate = (a: Point2, b: Point2) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / g.cell));
    const heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
    let cost = 0;
    let prev = cellOf(g, a[0], a[1]);
    for (let k = 1; k <= n; k++) {
      const c = cellOf(g, a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n);
      const st = c === prev ? 0 : stepCost(g, prev, c, heading, params);
      cost += Number.isFinite(st) ? st : 1e4;
      prev = c;
    }
    return cost;
  };
  const n = dists.length;
  const developed = dists.map(d => d.attrs['district.type'] !== 'countryside');
  const boxes = dists.map(d => bounds(d.geometry.footprint));
  // Each district's own cells (center inside), plus a margin of the Usable width (at least a
  // cell) its roads may stray into: confined to the district itself, routes couldn't follow
  // the contours (on hilly ground they were barely gentler than straight lines).
  const reach = Math.max(1, Math.round(s.usableWidth / cellM));
  const masks = dists.map((d, k) => {
    const b = boxes[k], own = new Set<number>(), out = new Set<number>();
    const i0 = Math.max(0, Math.floor((b.minX - g.minX) / g.cell)), i1 = Math.min(g.w - 1, Math.floor((b.maxX - g.minX) / g.cell));
    const j0 = Math.max(0, Math.floor((b.minZ - g.minZ) / g.cell)), j1 = Math.min(g.h - 1, Math.floor((b.maxZ - g.minZ) / g.cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (containsPoint(d.geometry.footprint, centerOf(g, j * g.w + i))) own.add(j * g.w + i);
    for (const c of own) for (let dj = -reach; dj <= reach; dj++) for (let di = -reach; di <= reach; di++) {
      const i = (c % g.w) + di, j = Math.floor(c / g.w) + dj;
      if (i >= 0 && j >= 0 && i < g.w && j < g.h) out.add(j * g.w + i);
    }
    return { own, out };
  });
  // A district's center: its usable cell nearest the centroid (a concave district's centroid
  // can be outside it), clear of water and the wilds where possible.
  const centers = dists.map((d, k) => {
    const c0 = centroid(d.geometry.footprint);
    let best = -1, bd = Infinity;
    for (const c of masks[k].own) {
      if (!usable(c)) continue;
      const [x, z] = centerOf(g, c);
      const dd = Math.hypot(x - c0[0], z - c0[1]) + (clear(c) || !developed[k] ? 0 : 1e6);
      if (dd < bd) { bd = dd; best = c; }
    }
    return best >= 0 ? centerOf(g, best) : c0;
  });
  return {
    tree, dists, s, params, g, cellM, maxTurn, river, n, developed, boxes, masks, centers,
    onSiteEdge, edgeDist, usable, wetAt, wetSide, gradeAt, estimate,
  };
}
