// The streets along sub-districts' borders (2026-12-28-streets-in-the-tree-design.md): laid by the rule that
// makes the borders, before anything divides what's between them. Every block must face a road, so a border
// between two developed sub-districts gets a collector: one street for each pair of neighbors. Beside an
// Undeveloped one, a dense sub-district takes a whole collector on its own land ("big lots, then across the
// street nothing"). Inside one superblock such a street is one piece. Along a district's border the
// land is two districts', and each has the half on its side.

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { intersect, offsetPolyline, remaining, union } from '../../grammar/clipper.js';
import { area, bounds, containsPoint } from '../../grammar/polygon.js';
import { classifyBoundary, runsOf } from '../blocks/edges.js';
import { extend, offsetPath } from '../blocks/geometry.js';
import type { SettingField } from '../types.js';

/** (the blocks stage lays its collectors as wide) */
export const COLLECTOR_WIDTH: SettingField = { key: 'subdistrict.collector-width', label: 'Collector width', type: 'number', min: 12, max: 30, step: 1, default: 18, unit: 'm', help: 'Including verges', setAt: 'site' };

const PROBE = 2; // m beyond an outline edge, to see what's on the other side
const CRUMB = 100; // m²

export interface Area { fp: MultiPolygon; b: ReturnType<typeof bounds> }
export const areaOf = (fp: MultiPolygon): Area => ({ fp, b: bounds(fp) });
export const areaAt = <T extends Area>(list: T[], p: Point2): T | undefined =>
  list.find(d => p[0] >= d.b.minX && p[0] <= d.b.maxX && p[1] >= d.b.minZ && p[1] <= d.b.maxZ && containsPoint(d.fp, p));
export const beyond = (mid: Point2, out: Point2): Point2 => [mid[0] + out[0] * PROBE, mid[1] + out[1] * PROBE];

/** A sub-district as it was cut, before its borders' streets are taken from it. */
export interface Bordering { id: string; /** its superblock */ parent: string; fp: MultiPolygon; developed: boolean; /** of a dense type */ dense: boolean }
export interface BorderStreet {
  line: Point2[]; width: number;
  /** its land, by the superblock it's in */
  land: Map<string, MultiPolygon>;
  /** beside Undeveloped land, all on one side */
  edge: boolean;
  /** the sub-districts it runs along: one, for an edge */
  along: number[];
}

/** The streets, and what they leave of each sub-district: nothing, where one is no wider than its street.
 *  `onRoad`: whether an arterial runs at a point of the outline. */
export function layBorders(subs: Bordering[], width: number, onRoad: (p: Point2) => boolean): { streets: BorderStreet[]; rest: MultiPolygon[] } {
  const areas = subs.map((s, i) => ({ ...areaOf(s.fp), i })), half = width / 2;
  const runs = subs.map((s, i) => (!s.developed ? [] : classifyBoundary(s.fp, (mid, out) => {
    if (onRoad(mid)) return 'none';
    const other = areaAt(areas, beyond(mid, out));
    if (!other || other.i === i) return 'none';
    return subs[other.i].developed ? `border:${other.i}` : s.dense ? 'edge' : 'none';
  })));
  const long = (line: Point2[]) => line.slice(1).reduce((t, p, k) => t + Math.hypot(p[0] - line[k][0], p[1] - line[k][1]), 0) >= width;

  const streets: BorderStreet[] = [], rest = subs.map(s => s.fp), mine = new Map<number, BorderStreet[]>();
  // Each street takes only what earlier ones left: cut independently, strips overlapped where they met at a corner.
  const lay = (street: BorderStreet, band: MultiPolygon) => {
    for (const i of street.along) {
      const strip = intersect(rest[i], band);
      if (area(strip) <= 0) continue;
      rest[i] = remaining(rest[i], strip);
      const p = subs[i].parent, had = street.land.get(p);
      street.land.set(p, had ? union(had, strip) : strip);
      mine.set(i, [...(mine.get(i) ?? []), street]);
    }
    if (street.land.size) streets.push(street);
  };
  subs.forEach((_, i) => {
    const near = new Set(runs[i].flat().filter(r => r.kind.startsWith('border:')).map(r => Number(r.kind.slice(7))));
    for (const j of [...near].sort((a, b) => a - b)) if (j > i) for (const line of runsOf(runs[i], `border:${j}`).filter(long))
      lay({ line, width, land: new Map(), edge: false, along: [i, j] }, offsetPolyline(extend(line, width), half, 'butt'));
  });
  // Rings keep the interior on their left, so a positive offset moves the centerline inwards.
  subs.forEach((_, i) => {
    for (const line of runsOf(runs[i], 'edge').filter(long))
      lay({ line: offsetPath(line, half), width, land: new Map(), edge: true, along: [i] }, offsetPolyline(extend(line, width), width, 'butt'));
  });
  // Crumbs where a street's end meets an arterial at a slant join the street, not a block.
  subs.forEach((s, i) => {
    const crumbs = rest[i].filter(poly => area([poly]) < CRUMB), street = mine.get(i)?.[0];
    if (!crumbs.length || !street) return;
    rest[i] = rest[i].filter(poly => !crumbs.includes(poly));
    street.land.set(s.parent, union(street.land.get(s.parent)!, crumbs));
  });
  return { streets, rest };
}
