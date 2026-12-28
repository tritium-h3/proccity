// Streets as painted on the ground: each road's cross-section (`stages/streets/section.ts`) as bands along
// its middle line, in passes over the whole city so that where streets meet the roadway wins: the ground
// beside it, then curbs and gutters, then asphalt (carried on to the middle of the road it meets), then
// lines. Pure, so it's tested without a renderer.

import type { MultiPolygon, Point2, RegionNode, StreetSection } from '../../doc/types.js';
import { walk } from '../../doc/tree.js';
import { difference, offsetPolyline } from '../../grammar/clipper.js';
import { offsetPath } from '../../stages/blocks/geometry.js';
import { RoadIndex, type RoadLine } from '../../stages/blocks/roads.js';
import { stripsOf } from '../../stages/streets/declared.js';
import { section, type PartKind, type Section } from '../../stages/streets/section.js';
import type { Painted, Rgba } from '../paint/index.js';

const rgba = (hex: string): Rgba => { const v = parseInt(hex.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255, 255]; };
export const COLOR = {
  sidewalk: rgba('#c3beb4'), planting: rgba('#86a65e'), verge: rgba('#8fa966'), median: rgba('#86a65e'), shoulder: rgba('#9a917f'),
  asphalt: rgba('#47484d'), parking: rgba('#55565c'), curb: rgba('#dedad1'), gutter: rgba('#8f8f8f'), white: rgba('#ecebe5'), yellow: rgba('#d9b13f'),
};
const CURB = 0.15, GUTTER = 0.3, LINE = 0.12; // m
const DASH = 3, GAP = 9; // m
/** thin things aren't painted on pixels coarser than this (m) */
const FINE = 0.45;

interface Road { id: string; line: Point2[]; /** the line carried on to the middle of what it meets, one end or both */ ext: Point2[]; strips: RegionNode[]; s: StreetSection; x: Section; meets: string[]; /** it meets another end to end: its asphalt ends round, to close the corner */ round: boolean; /** its bridges: decks of their own, nothing painted under them */ bridges: MultiPolygon }

/** A band of a line, `from` to `to` meters right of it. */
const band = (line: Point2[], from: number, to: number, ends: 'butt' | 'round' = 'butt'): MultiPolygon =>
  offsetPolyline(Math.abs(from + to) < 1e-6 ? line : offsetPath(line, -(from + to) / 2), (to - from) / 2, ends);

export class StreetPaint {
  private roads = new Map<string, Road>();

  constructor(tree: RegionNode) {
    const lines = new Map([...(tree.data?.roads ?? []), ...(tree.data?.streets ?? [])].map(r => [r.id, r.points])), { byRoad } = stripsOf(tree);
    const bridges = new Map<string, MultiPolygon>();
    walk(tree, n => { if (n.kind === 'bridge') { const k = String(n.attrs.road); bridges.set(k, [...(bridges.get(k) ?? []), ...n.geometry.footprint]); } });
    for (const s of tree.data?.sections ?? []) for (const { id, back } of s.roads) {
      const points = lines.get(id), strips = byRoad.get(id);
      if (!points || points.length < 2 || !strips) continue;
      const line = back ? [...points].reverse() : points;
      this.roads.set(id, { id, line, ext: line, strips, s, x: section(s.category, s.width, s.decisions), meets: [], round: s.category === 'A', bridges: bridges.get(id) ?? [] });
    }
    const index = new RoadIndex(), idOf = new Map<RoadLine, string>();
    for (const r of this.roads.values()) { const l: RoadLine = { points: r.line, category: r.s.category, half: r.s.width / 2 }; idOf.set(l, r.id); index.add(l); }
    const bigEnds = [...this.roads.values()].filter(r => r.s.category !== 'L').flatMap(r => [r.line[0], r.line.at(-1)!].map(p => ({ p, id: r.id })));
    const touches = (p: Point2, id: string) => bigEnds.some(e => e.id !== id && Math.hypot(e.p[0] - p[0], e.p[1] - p[1]) < 5);
    for (const r of this.roads.values()) {
      const on = (p: Point2, from: Point2): Point2 | null => {
        const host = index.at(p);
        if (!host || idOf.get(host) === r.id) return null;
        r.meets.push(idOf.get(host)!);
        const L = Math.hypot(p[0] - from[0], p[1] - from[1]) || 1;
        return [p[0] + ((p[0] - from[0]) / L) * host.half, p[1] + ((p[1] - from[1]) / L) * host.half];
      };
      const a = on(r.line[0], r.line[1]), b = on(r.line.at(-1)!, r.line.at(-2)!);
      if ((!a && touches(r.line[0], r.id)) || (!b && touches(r.line.at(-1)!, r.id))) r.round = true;
      r.ext = [...(a ? [a] : []), ...r.line, ...(b ? [b] : [])];
    }
  }

  all(): Painted[] { const ids = [...this.roads.keys()]; return this.paint(ids, ids, ids); }

  /** What to paint over a city whose streets changed from `before`'s: those that differ, and what of the
   *  streets meeting them lies on top. */
  since(before: StreetPaint): Painted[] {
    const same = (a: Road, b?: Road) => !!b && JSON.stringify([a.s.decisions, a.line]) === JSON.stringify([b.s.decisions, b.line]);
    const changed = [...this.roads.values()].filter(r => !same(r, before.roads.get(r.id))).map(r => r.id), set = new Set(changed);
    const joining = [...this.roads.values()].filter(r => !set.has(r.id) && r.meets.some(m => set.has(m))).map(r => r.id);
    const asphalt = [...changed, ...joining], lined = new Set(asphalt);
    for (const id of asphalt) for (const m of this.roads.get(id)!.meets) lined.add(m);
    return this.paint(changed, asphalt, [...lined]);
  }

  private paint(whole: string[], asphalt: string[], lined: string[]): Painted[] {
    const out: Painted[] = [];
    const add = (r: Road, whole: MultiPolygon, color: Rgba, upTo?: number) => { const footprint = r.bridges.length ? difference(whole, r.bridges) : whole; if (footprint.length) out.push({ footprint, rgba: color, ...(upTo ? { upTo } : {}) }); };
    const get = (ids: string[]) => ids.map(id => this.roads.get(id)!);
    const flat = (k: PartKind) => k === 'planting' || k === 'verge' || k === 'sidewalk';
    for (const r of get(whole)) {
      const beside = r.x.parts.filter(p => flat(p.kind)), outer = beside.length ? beside[0].kind : 'sidewalk';
      // the strips themselves in the color of the outermost part, so nothing's left bare at their ends
      for (const n of r.strips) add(r, n.geometry.footprint, COLOR[outer as 'sidewalk']);
    }
    for (const r of get(whole)) for (const p of r.x.parts) if (flat(p.kind) && p.kind !== r.x.parts[0].kind) add(r, band(r.line, p.from, p.to), COLOR[p.kind as 'planting']);
    for (const r of get(whole)) if (r.x.curbed) add(r, band(r.line, r.x.left - CURB, r.x.right + CURB), COLOR.curb, FINE);
    for (const r of get(asphalt)) add(r, band(r.ext, r.x.left, r.x.right, r.round ? 'round' : 'butt'), COLOR.asphalt);
    for (const r of get(lined)) {
      const { left, right, parts, curbed } = r.x;
      for (const p of parts) if (p.kind === 'parking' || p.kind === 'shoulder' || p.kind === 'median') add(r, band(r.line, p.from, p.to), COLOR[p.kind]);
      if (curbed) for (const [a, b] of [[left, left + GUTTER], [right - GUTTER, right]]) add(r, band(r.line, a, b), COLOR.gutter, FINE);
      const median = parts.find(p => p.kind === 'median'), lanes = parts.filter(p => p.kind === 'lane'), mid = lanes.length / 2;
      if (median) for (const [a, b] of [[median.from - CURB, median.from], [median.to, median.to + CURB]]) add(r, band(r.line, a, b), COLOR.curb, FINE);
      if (r.s.category === 'L') continue; // no lines on local roads
      const solid = (x: number, c: Rgba) => add(r, band(r.line, x - LINE / 2, x + LINE / 2), c, FINE);
      if (!median) { solid(lanes[mid].from - LINE, COLOR.yellow); solid(lanes[mid].from + LINE, COLOR.yellow); }
      for (const p of parts) if (p.kind === 'parking') solid(p.from < 0 ? p.to : p.from, COLOR.white);
      const dashed = lanes.flatMap((l, i) => (i && i !== mid ? [l.from] : []));
      if (dashed.length) for (const piece of dashes(r.line)) for (const x of dashed) add(r, band(piece, x - LINE / 2, x + LINE / 2), COLOR.white, FINE);
    }
    return out;
  }

  get size() { return this.roads.size; }
}

/** The pieces of a line under a dashed one's dashes. */
export function dashes(line: Point2[]): Point2[][] {
  const out: Point2[][] = [];
  let at = 0, cur: Point2[] | null = [line[0]], next = DASH;
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (next <= at + L) {
      const t = (next - at) / L, p: Point2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (cur) { cur.push(p); if (cur.length > 1) out.push(cur); cur = null; next += GAP; } else { cur = [p]; next += DASH; }
    }
    if (cur && L > 0) cur.push(b);
    at += L;
  }
  return out;
}
