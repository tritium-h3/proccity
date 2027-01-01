// How high the land lies (2026-12-30-terrain-grades-design.md). A region's kind is a range of grades, and its land keeps to
// it: the ground climbs from the water, each cell at its region's grade (`climb.ts`). So flats are flat, slopes climb, and
// the high ground is wherever slopes and hills have had room to climb. What comes out otherwise all the same (a slope hemmed in between
// flats) is told by `kindOf`, and the stage makes it the kind it is.

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { offsetPolygons } from '../../grammar/clipper.js';
import { containsPoint } from '../../grammar/polygon.js';
import type { Cell } from './cells.js';
import { vkey } from './cells.js';
import type { Ways } from './climb.js';
import type { CellKind, Classified, RegionGroup } from './rules.js';

export type LandKind = Exclude<CellKind, 'pond'>;

/** What a kind is: how steep its land may be, %. */
export const GRADES: Record<LandKind, [number, number]> = { flat: [0, 2], slope: [3, 10], hills: [10, 30] };
/** The grades each is usually drawn at, %: hills steeper the more hilly the site. */
export const usualGrade = (kind: LandKind, hilliness: number): [number, number] => ({ flat: [0.2, 0.5], slope: [4, 9], hills: [12, 15 + 15 * hilliness] } satisfies Record<LandKind, [number, number]>)[kind];

/** What a piece of land this steep is (%), called `kind` now: it stays that until it's clearly something else. */
export function kindOf(kind: LandKind, grade: number): LandKind {
  const [lo, hi] = GRADES[kind];
  if (grade >= lo * 0.8 && grade <= hi * 1.25) return kind;
  return grade < 2.5 ? 'flat' : grade < GRADES.slope[1] ? 'slope' : 'hills';
}

/** how far above the water beside it a bank is, m, and a pond's banks above it, and its bed below it */
const BANK = 0.5, BED = 2;
/** how far the ground may be from straight along a cell's edge before it's bent there, m */
export const BEND = 1.5;
/** the least grade land falls away at from a flat raised by its user, % */
const FALLS = 8;

export interface Levels {
  /** vkey → elevation (m above sea level) for every cell vertex */
  vertex: Map<string, number>;
  /** per cell: elevation of its center (seed) point */
  center: number[];
  pondSurface: (number | null)[];
  /** per cell: how steep its ground is on average, % */
  steep: number[];
}

/** River surface at a point: the profile value at the nearest course point. */
export function riverSurfaceAt(course: Point2[], profile: number[], p: Point2): number {
  let best = 0, bd = Infinity;
  course.forEach((q, i) => { const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; if (d < bd) { bd = d; best = i; } });
  return profile[best];
}

/** Where the land meets the water: the height there of each corner and each point along the edges, by its node. On a dry site, the site's own edge. */
export function banksOf(cells: Cell[], ways: Ways, o: { course: Point2[] | null; profile: number[] | null; sea: MultiPolygon | null; river: MultiPolygon | null }): Map<number, number> {
  const out = new Map<number, number>(), BAND = 2;
  const bank = o.river && o.course && o.profile ? offsetPolygons(o.river, BAND) : null, shore = o.sea ? offsetPolygons(o.sea, BAND) : null;
  for (const [ci, c] of cells.entries()) if (c.touchesRiver || c.touchesSea) for (const n of ways.nodes[ci]) {
    if (n === ways.middle[ci]) continue;
    const p = ways.points[n];
    const river = bank && c.touchesRiver && containsPoint(bank, p) ? riverSurfaceAt(o.course!, o.profile!, p) + BANK : -Infinity, sea = shore && c.touchesSea && containsPoint(shore, p) ? BANK : -Infinity;
    if (Math.max(river, sea) > -Infinity) out.set(n, Math.max(river, sea, out.get(n) ?? -Infinity));
  }
  if (!out.size && !o.sea && !o.river) {
    const all = cells.flatMap(c => c.poly[0]), lo = [0, 1].map(k => Math.min(...all.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...all.map(p => p[k])));
    for (const p of all) if ([0, 1].some(k => p[k] < lo[k] + 0.01 || p[k] > hi[k] - 0.01)) out.set(ways.corner.get(vkey(p))!, 5);
  }
  return out;
}

export function computeLevels(cells: Cell[], c: Classified, groups: RegionGroup[], ways: Ways, o: {
  /** the highest the land may lie */
  relief: number;
  /** each group's, % */
  grades: number[];
  banks: ReadonlyMap<number, number>;
  overrides: { group: number; elevation: number }[];
}): Levels {
  const groupOf = new Int32Array(cells.length);
  groups.forEach((g, gi) => g.cells.forEach(ci => { groupOf[ci] = gi; }));
  // What's fixed: the banks, and the flats users set the level of.
  const fixed = new Map(o.banks), raised = new Map<number, number>();
  for (const { group, elevation } of o.overrides) for (const ci of groups[group].cells) for (const n of ways.nodes[ci]) if (!o.banks.has(n)) { fixed.set(n, elevation); raised.set(n, elevation); }

  /** `ease`: how much of what its grade is above its kind's least each keeps */
  const climb = (ease: number): Float64Array => {
    const grade = (ci: number) => { const k = c.kind[ci]; if (k === 'pond') return 0; const lo = GRADES[k][0], g = o.grades[groupOf[ci]]; return (k === 'flat' ? g : lo + (g - lo) * ease) / 100; };
    const h = ways.from(fixed, grade);
    if (raised.size) {
      const under = ways.from(raised, ci => (c.kind[ci] === 'pond' ? 0 : Math.max(FALLS / 100, grade(ci))), true);
      under.forEach((v, n) => { if (!fixed.has(n)) h[n] = Math.max(Number.isFinite(h[n]) ? h[n] : 1, v); });
    }
    return h.map(v => (Number.isFinite(v) ? v : 1)); // (scraps no way leads to)
  };
  const top = (h: Float64Array) => { let m = 0; h.forEach((v, n) => { if (!raised.has(n)) m = Math.max(m, v); }); return m; };
  let h = climb(1);
  // Land that would climb past the relief climbs less steeply, as far as its kind allows, and then no higher.
  if (top(h) > o.relief) {
    let lo = 0, hi = 1;
    for (let k = 0; k < 6; k++) { const mid = (lo + hi) / 2, t = climb(mid); if (top(t) > o.relief) hi = mid; else { lo = mid; h = t; } }
    if (!lo) h = climb(0);
    h.forEach((v, n) => { if (!fixed.has(n)) h[n] = Math.min(v, o.relief); });
  }

  // A pond's rim is level; its water lies half a meter below, and corners only it has are its bed.
  const land = new Set<string>();
  cells.forEach((cell, i) => { if (c.kind[i] !== 'pond') for (const ring of cell.poly) for (const p of ring) land.add(vkey(p)); });
  const pondSurface: (number | null)[] = cells.map(() => null), vertex = new Map<string, number>();
  for (const [k, n] of ways.corner) vertex.set(k, h[n]);
  for (const g of groups) if (g.kind === 'pond') {
    const rim = g.cells.flatMap(ci => cells[ci].poly.flat()).map(vkey), surface = Math.min(...rim.filter(k => land.has(k)).map(k => vertex.get(k)!), Infinity) - BANK;
    const at = Number.isFinite(surface) ? surface : h[ways.middle[g.cells[0]]] - BANK;
    for (const ci of g.cells) pondSurface[ci] = at;
    for (const k of rim) if (!land.has(k)) vertex.set(k, at - BED);
  }
  const center = cells.map((_, i) => (pondSurface[i] !== null ? pondSurface[i]! - BED : h[ways.middle[i]]));
  return { vertex, center, pondSurface, steep: cells.map((cell, i) => (c.kind[i] === 'pond' ? 0 : steepness(cell.seed, ways.bent(cell.poly[0], p => vertex.get(vkey(p))!, BEND, p => o.banks.has(ways.corner.get(vkey(p))!)), p => vertex.get(vkey(p))!, center[i]))) };
}

/** How steep a cell's ground is on average, %, as a fan about its middle. */
function steepness([mx, mz]: Point2, ring: Point2[], at: (p: Point2) => number, middle: number): number {
  let sum = 0, all = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], ux = a[0] - mx, uz = a[1] - mz, uy = at(a) - middle, vx = b[0] - mx, vz = b[1] - mz, vy = at(b) - middle, n = Math.abs(ux * vz - uz * vx);
    if (n < 1) return;
    sum += Math.hypot(uy * vz - uz * vy, ux * vy - uy * vx) / 2; all += n / 2;
  });
  return all ? (100 * sum) / all : 0;
}
