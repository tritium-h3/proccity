// The streets along sub-districts' borders (2026-12-28-streets-in-the-tree-design.md): laid by the rule that
// makes the borders, before anything divides what's between them. Every block must face a road, so a border
// between two developed sub-districts gets a collector: one street for each pair of neighbors. Beside a
// piece left as open land, a dense sub-district takes a whole collector on its own land ("big lots, then across the
// street nothing"). Inside one superblock such a street is one piece. Along a district's border the
// land is two districts', and each has the half on its side.

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { footOn, lengthOf, slice } from '../../grammar/line.js';
import { intersect, offsetPolygons, offsetPolyline, remaining, union } from '../../grammar/clipper.js';
import { area, bounds, containsPoint } from '../../grammar/polygon.js';
import { meeting, stretchesBeside, unitAt, without } from '../arterials/beside.js';
import { classifyBoundary, cornersOf, runsOf } from '../blocks/edges.js';
import { extend, offsetPath } from '../blocks/geometry.js';
import type { SettingField } from '../types.js';

/** (the blocks stage lays its collectors as wide) */
export const COLLECTOR_WIDTH: SettingField = { key: 'subdistrict.collector-width', label: 'Collector width', type: 'number', min: 12, max: 30, step: 1, default: 18, unit: 'm', help: 'Including verges', setAt: 'site' };

const PROBE = 2; // m beyond an outline edge, to see what's on the other side
const CRUMB = 100, SCRAP = 1000; // m²: too small for anything, and too small where it's also thin
const VERGE = 15; // m between a street and an arterial beside it, below which nothing fits there
const TURN = { angle: Math.PI / 3, radius: 30 }; // a street meeting an arterial it came beside
const SLANT = Math.SQRT1_2; // the cosine of the least angle a street comes up to an arterial at: under 45° it turns to meet it

export interface Area { fp: MultiPolygon; b: ReturnType<typeof bounds> }
export const areaOf = (fp: MultiPolygon): Area => ({ fp, b: bounds(fp) });
export const areaAt = <T extends Area>(list: T[], p: Point2): T | undefined =>
  list.find(d => p[0] >= d.b.minX && p[0] <= d.b.maxX && p[1] >= d.b.minZ && p[1] <= d.b.maxZ && containsPoint(d.fp, p));
export const beyond = (mid: Point2, out: Point2): Point2 => [mid[0] + out[0] * PROBE, mid[1] + out[1] * PROBE];

/** Whether there's land behind an edge, right up to the probe. Cutting can leave a hairline, along a neighbor's edge or along the
 *  rest of its own sub-district: the outline comes back just behind it, and a street there would be a second one over the first. */
function landBehind(fp: MultiPolygon, mid: Point2, out: Point2): boolean {
  if (!containsPoint(fp, beyond(mid, [-out[0], -out[1]]))) return false;
  return !fp.some(poly => poly.some(ring => ring.some((a, i) => {
    const b = ring[(i + 1) % ring.length], ax = a[0] - mid[0], az = a[1] - mid[1], bx = b[0] - mid[0], bz = b[1] - mid[1];
    const da = bx * out[1] - bz * out[0], db = ax * out[1] - az * out[0]; // how far each end is to the side of the probe
    if (da * db > 0 || da === db) return false;
    const f = db / (db - da), deep = -((ax + (bx - ax) * f) * out[0] + (az + (bz - az) * f) * out[1]);
    return deep > 1e-5 && deep < PROBE; // (the edge itself is at 0)
  })));
}

/** A sub-district as it was cut, before its borders' streets are taken from it. */
export interface Bordering { id: string; /** its superblock */ parent: string; fp: MultiPolygon; developed: boolean; /** of a dense type */ dense: boolean }
export interface BorderStreet {
  line: Point2[]; width: number;
  /** its land, by the superblock it's in */
  land: Map<string, MultiPolygon>;
  /** beside Countryside, all on one side */
  edge: boolean;
  /** the sub-districts it runs along: one, for an edge */
  along: number[];
}

/** The streets, and what they leave of each sub-district: nothing, where one is no wider than its street.
 *  `onRoad`: whether an arterial runs at a point of the outline. `arterials`: their centerlines; where one runs beside
 *  a border with no room between, it's the border's street, and a collector turns to meet it there. */
export function layBorders(subs: Bordering[], width: number, onRoad: (p: Point2) => boolean, arterials: { lines: Point2[][]; half: number } = { lines: [], half: 0 }): { streets: BorderStreet[]; rest: MultiPolygon[] } {
  const areas = subs.map((s, i) => ({ ...areaOf(s.fp), i })), half = width / 2, corners = cornersOf(subs.map(s => s.fp));
  const runs = subs.map((s, i) => (!s.developed ? [] : classifyBoundary(s.fp, (mid, out) => {
    if (onRoad(mid) || !landBehind(s.fp, mid, out)) return 'none';
    const other = areaAt(areas, beyond(mid, out));
    if (!other || other.i === i) return 'none';
    return subs[other.i].developed ? `border:${other.i}` : s.dense ? 'edge' : 'none';
  }, corners)));
  const long = (line: Point2[]) => lengthOf(line) >= width, near = arterials.half + half + VERGE;
  const nearest = (p: Point2) => arterials.lines.map(o => ({ o, ...footOn(o, p) })).reduce((a, b) => (b.d < a.d ? b : a), { o: [] as Point2[], t: 0, on: [0, 0], d: Infinity, dir: [1, 0], side: 0 });
  // A street's end within `reach` of an arterial meets it: on its centerline, turned square enough where it came at a slant.
  // It keeps its slant where the turn would leave the land being divided.
  const met = (line: Point2[], end: 0 | 1, reach = arterials.half + 2): Point2[] => {
    const l = end ? line : [...line].reverse(), L = lengthOf(l), { o, t: at, d } = nearest(l.at(-1)!);
    if (d < 1 || d > reach || L < 1) return line;
    const u = unitAt(l, L - 2), v = unitAt(o, at), cos = Math.abs(u[0] * v[0] + u[1] * v[1]);
    let out: Point2[] | null = null;
    if (cos > SLANT) {
      out = meeting(l, L, [o], near, TURN, true);
      if (out && (out.length < 2 || [0.25, 0.5, 0.75].some(f => { const [a, b] = out!.slice(-2), p: Point2 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; return footOn(o, p).d > arterials.half + 1 && !areaAt(areas, p); }))) out = null;
    } else out = [...l, [l.at(-1)![0] + u[0] * (d / Math.sqrt(1 - cos * cos)), l.at(-1)![1] + u[1] * (d / Math.sqrt(1 - cos * cos))]];
    return !out ? line : end ? out : out.reverse();
  };
  const ends = (line: Point2[], reach?: number) => met(met(line, 0, reach), 1, reach);
  const clear = (line: Point2[]): Point2[][] => {
    const [stretch] = stretchesBeside(line, arterials.lines, near, width), L = lengthOf(line);
    if (!stretch) return [line];
    const left = (without(line, stretch, arterials.lines, near, TURN) ?? []).filter(l => lengthOf(l) >= 2 * near);
    // (where turning gains nothing, it goes up to the stretch and on from it)
    return (left.reduce((t, l) => t + lengthOf(l), 0) < L - width / 2 ? left.flatMap(clear)
      : [met(slice(line, 0, stretch[0]), 1, near + 1), met(slice(line, stretch[1], L), 0, near + 1)]).filter(l => lengthOf(l) >= 2 * near);
  };

  const streets: BorderStreet[] = [], rest = subs.map(s => s.fp), mine = new Map<number, BorderStreet[]>();
  const onArterial = (p: Point2) => nearest(p).d < 1;
  /** Beyond an end on an arterial nothing's needed; at any other, it goes on into the junction. */
  const carried = (line: Point2[]) => { const e = extend(line, width); return [onArterial(line[0]) ? line[0] : e[0], ...line.slice(1, -1), onArterial(line.at(-1)!) ? line.at(-1)! : e.at(-1)!]; };
  const reached = (st: BorderStreet) => [st.line, [...st.line].reverse()].flatMap(l => {
    if (!onArterial(l[0])) return [];
    const L = lengthOf(l), there = offsetPolyline(slice(l, 0, Math.min(L, 2 * near)), half, 'butt'), b = bounds(there);
    return areas.filter(a => !st.along.includes(a.i) && a.b.minX < b.maxX && a.b.maxX > b.minX && a.b.minZ < b.maxZ && a.b.maxZ > b.minZ && area(intersect(rest[a.i], there)) > 1).map(a => a.i);
  });
  // Each street takes only what earlier ones left: cut independently, strips overlapped where they met at a corner.
  const lay = (street: BorderStreet, band: MultiPolygon) => {
    // (its own neighbors first; where it turned, or a third comes between it and the arterial, that one's land too)
    for (const i of [...street.along, ...reached(street)]) {
      const strip = intersect(rest[i], band);
      if (area(strip) <= 0) continue;
      rest[i] = remaining(rest[i], strip);
      const p = subs[i].parent, had = street.land.get(p);
      street.land.set(p, had ? union(had, strip) : strip);
      mine.set(i, [...(mine.get(i) ?? []), street]);
    }
    if (street.land.size) streets.push(street);
  };
  const lines: Pick<BorderStreet, 'line' | 'edge' | 'along'>[] = [];
  subs.forEach((_, i) => {
    const beside = new Set(runs[i].flat().filter(r => r.kind.startsWith('border:')).map(r => Number(r.kind.slice(7))));
    for (const j of [...beside].sort((a, b) => a - b)) if (j > i) for (const line of runsOf(runs[i], `border:${j}`).filter(long).map(l => ends(l)).flatMap(clear)) lines.push({ line, edge: false, along: [i, j] });
  });
  // Rings keep the interior on their left, so a positive offset moves the centerline inwards.
  subs.forEach((_, i) => {
    for (const line of runsOf(runs[i], 'edge').filter(long)) lines.push({ line: ends(offsetPath(line, half), arterials.half + width), edge: true, along: [i] });
  });
  // One too short to turn, from an arterial to nowhere, isn't laid: the arterial is street enough there.
  const stub = (l: typeof lines[number]) => lengthOf(l.line) < 2 * near && [l.line[0], l.line.at(-1)!].some((p, k, both) =>
    onArterial(both[1 - k]) && nearest(p).d > near / 2 && !lines.some(o => o !== l && footOn(o.line, p).d < 2 * width));
  for (const l of lines) if (!stub(l)) lay({ ...l, width, land: new Map() }, offsetPolyline(carried(l.line), half, 'butt'));
  // What's left where a street's end meets an arterial at a slant joins the street, not a block.
  subs.forEach((s, i) => {
    const crumbs = rest[i].filter(poly => area([poly]) < CRUMB || (area([poly]) < SCRAP && !offsetPolygons([poly], -VERGE).length)), street = mine.get(i)?.[0];
    if (!crumbs.length || !street) return;
    rest[i] = rest[i].filter(poly => !crumbs.includes(poly));
    street.land.set(s.parent, union(street.land.get(s.parent)!, crumbs));
  });
  return { streets, rest };
}
