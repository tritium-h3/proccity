// The lots of special zones that are all grounds (docs/superpowers/specs/2026-12-31-density-and-open-land-design.md, section 5): what a
// park, a plaza or a cemetery is laid out in, from its use, its shape and the roads along it. Fields and woods are one thing throughout.
// What grows there isn't stored: it's worked out when drawn (`planting.ts`).

import { childId } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode } from '../../doc/types.js';
import { difference, intersect, offsetPolygons, offsetPolyline, remaining, union } from '../../grammar/clipper.js';
import { area, centroid, containsPoint } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { chordThrough, extend, obb, type Box } from '../blocks/geometry.js';
import type { LotUse } from '../lots/uses.js';

/** What the most of each is. */
const BASE: Partial<Record<LotUse, string>> = { plaza: 'plaza', woods: 'woods', meadow: 'meadow', field: 'field', pasture: 'pasture', orchard: 'orchard' };
const CRUMB = 1; // m²: a piece smaller than this stays with the rest
const WAY = 3; // m, a path's width

type Part = [kind: string, land: MultiPolygon];

export function groundsOf(lot: RegionNode, use: LotUse, rng: () => number): RegionNode[] {
  const fp = lot.geometry.footprint, out: RegionNode[] = [];
  let left = fp;
  const add = (kind: string, land: MultiPolygon) => out.push({ id: childId(lot.id, kind), name: kind, kind, stage: 'layout', geometry: makeSlab(land), attrs: {}, children: [] });
  for (const [kind, land] of partsOf(lot, use, rng)) {
    const own = intersect(land, left).filter(p => area([p]) >= CRUMB);
    if (!own.length || out.some(o => o.kind === kind)) continue;
    left = remaining(left, own);
    add(kind, own);
  }
  const base = BASE[use] ?? 'yard';
  if (area(left) > 0.05 || !out.length) add(base, left);
  else if (left.length) out[0].geometry = makeSlab(union(out[0].geometry.footprint, left));
  return out;
}

/** What's laid over the rest, each where those before it aren't. */
function partsOf(lot: RegionNode, use: LotUse, rng: () => number): Part[] {
  const fp = lot.geometry.footprint, box = obb(fp), ha = area(fp) / 1e4, c = middleOf(fp, box), gates = gatesOf(lot, box.short);
  const ways = (to: Point2 = c) => gates.flatMap(g => way([g, to]));
  switch (use) {
    case 'park': {
      if (box.short < 24) return gates.length > 1 ? [['path', union(ways(), [])]] : [];
      const inset = 0.2 * box.short, loop = ha > 2 ? difference(offsetPolygons(fp, -inset), offsetPolygons(fp, -inset - WAY)) : [];
      const a = box.axis + (rng() < 0.5 ? 0.6 : 2.4), play = ha > 0.8 && rng() < 0.6 ? round([c[0] + Math.cos(a) * 0.3 * box.short, c[1] + Math.sin(a) * 0.3 * box.short], 10) : [];
      return [['plaza', round(c, Math.min(12, 0.12 * box.short))], ['path', union(ways(), loop)], ['sand', play]];
    }
    case 'plaza': {
      const beds: MultiPolygon = [], n = Math.floor((box.long - 12) / 16), size = 5;
      if (box.short > 28) for (let i = 0; i < n; i++) for (const side of [-1, 1]) beds.push(...tile(box, (i - (n - 1) / 2) * 16, side * 0.25 * box.short, size, size));
      return [['garden', beds.filter(b => Math.abs(area(intersect([b], fp)) - area([b])) < 0.1)]];
    }
    case 'square':
      return [['plaza', union(difference(fp, offsetPolygons(fp, -4)), round(c, Math.min(8, 0.15 * box.short)))], ['path', union(ways(), [])]];
    case 'playground': {
      const r = Math.min(14, 0.27 * box.short);
      return [['sand', round(c, r)], ['path', union(gates.length ? way([gates[0], c]) : [], round(c, r + 2))]];
    }
    case 'sports-field': {
      const across = box.short >= 125 ? Math.max(1, Math.floor((box.long - 16) / 78)) : 1, pitches: MultiPolygon = [];
      if (across > 1) for (let i = 0; i < Math.min(across, 4); i++) pitches.push(...tile(box, (i - (Math.min(across, 4) - 1) / 2) * 78, 0, 64, 100));
      else pitches.push(...tile(box, 0, 0, Math.min(100, box.long - 16), Math.min(64, box.short - 16)));
      return [['pitch', pitches], ['path', union(gates.length ? way([gates[0], c]) : [], [])]];
    }
    case 'cemetery': {
      const cross: MultiPolygon = [], long = lineAcross(fp, c, box.axis);
      for (let u = -0.5 * box.long + 20; u < 0.5 * box.long; u += 34) cross.push(...lineAcross(fp, onAxis(box, u, 0), box.axis + Math.PI / 2));
      return [['path', union(union(long, cross), gates.length ? way([gates[0], c]) : [])]];
    }
    case 'shore': return [['path', union(lineAcross(fp, c, box.axis), gates.length ? way([gates[0], c]) : [])]];
    default: return [];
  }
}

const way = (line: Point2[]) => offsetPolyline(extend(line, 1), WAY / 2, 'butt');
const lineAcross = (fp: MultiPolygon, p: Point2, axis: number): MultiPolygon => { const l = chordThrough(fp, p, [Math.cos(axis), Math.sin(axis)]); return l ? way(l) : []; };
const round = ([x, z]: Point2, r: number): MultiPolygon => [[Array.from({ length: 14 }, (_, i): Point2 => { const a = (2 * Math.PI * i) / 14; return [x + r * Math.cos(a), z + r * Math.sin(a)]; })]];
const onAxis = (b: Box, u: number, v: number): Point2 => { const [x, z] = [Math.cos(b.axis), Math.sin(b.axis)]; return [b.center[0] + x * u - z * v, b.center[1] + z * u + x * v]; };
/** a rectangle along the box, its middle at (u, v) */
const tile = (b: Box, u: number, v: number, wide: number, deep: number): MultiPolygon =>
  [[([[-1, -1], [1, -1], [1, 1], [-1, 1]] as const).map(([i, j]) => onAxis(b, u + (i * wide) / 2, v + (j * deep) / 2))]];

/** A point well inside: the center of mass, unless the lot bends round it. */
function middleOf(fp: MultiPolygon, box: Box): Point2 {
  for (const p of [centroid(fp), box.center]) if (containsPoint(fp, p)) return p;
  const [ring] = fp[0], a = ring[0], b = ring[Math.floor(ring.length / 2)];
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
}

/** Where paths come in: the middle of its longest sides on a road, apart from each other. */
function gatesOf(lot: RegionNode, short: number): Point2[] {
  const edges = String(lot.attrs.edges ?? ''), found: { p: Point2; L: number }[] = [];
  let k = 0;
  for (const poly of lot.geometry.footprint) for (const ring of poly) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], facing = edges[k++];
    if (facing === 'A' || facing === 'C' || facing === 'L') found.push({ p: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L: Math.hypot(b[0] - a[0], b[1] - a[1]) });
  });
  const out: Point2[] = [];
  for (const { p, L } of found.sort((a, b) => b.L - a.L)) if (out.length < 4 && L > 6 && out.every(q => Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.5 * short)) out.push(p);
  return out;
}
