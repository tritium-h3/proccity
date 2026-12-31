// Streets as painted on the ground: each road's cross-section (`stages/streets/section.ts`) as bands along
// its line, and each junction's corners, crosswalks and stop lines (`junction.ts`), in passes over the whole
// city so that where streets meet the roadway wins: the ground beside it, planting, curbs, asphalt, the
// junctions' corners, what's on the roadway, crosswalks, then curb cuts. Pure, so it's tested without a
// renderer.

import { walk } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode } from '../../doc/types.js';
import { bounds } from '../../grammar/polygon.js';
import { difference, offsetPolyline } from '../../grammar/clipper.js';
import type { Decisions } from '../../levels/types.js';
import { offsetPath } from '../../stages/blocks/geometry.js';
import type { Corner, Shape } from '../../stages/streets/junction.js';
import type { Around } from '../../stages/furniture/place.js';
import { blocksOf, fits, linkOf, type Link } from '../../stages/streets/links.js';
import { type Junction, type Network, type Road } from '../../stages/streets/network.js';
import { footOn, slice } from '../../grammar/line.js';
import type { PartKind } from '../../stages/streets/section.js';
import { same } from '../../doc/same.js';
import type { Painted, Rgba } from '../paint/index.js';
import type { Keyed } from '../paint/picture.js';
import type { CurbPlan } from './raised.js';

const rgba = (hex: string): Rgba => { const v = parseInt(hex.slice(1), 16); return [v >> 16, (v >> 8) & 255, v & 255, 255]; };
const PALETTE = {
  sidewalk: rgba('#c3beb4'), planting: rgba('#86a65e'), verge: rgba('#8fa966'), median: rgba('#86a65e'), shoulder: rgba('#9a917f'),
  asphalt: rgba('#47484d'), parking: rgba('#55565c'), curb: rgba('#dedad1'), gutter: rgba('#8f8f8f'), white: rgba('#ecebe5'), yellow: rgba('#d9b13f'),
  ramp: rgba('#aaa59a'), tactile: rgba('#c9a14a'), apron: rgba('#b3aea4'),
};
export const COLOR: typeof PALETTE & Record<PartKind, Rgba> = { ...PALETTE, lane: PALETTE.asphalt };
const CURB = 0.15, GUTTER = 0.3, LINE = 0.12; // m
const DASH = 3, GAP = 9; // m
const BAR = 0.5; // m: a crosswalk's bars, and between them
const RAMP = 1.2, TACTILE = 0.6; // m
const DRIVEWAY = 7; // m: a wider way in (parking along the street) is cut this wide
/** a street ending at open land: the sidewalk goes round its end */
const ROUND_END = 1.2; // m
const OVER = 0.03, LAP = 0.05; // m
/** thin things aren't painted on pixels coarser than this (m) */
const FINE = 0.45;

/** Passes, in order, over what's painted of the city's pieces (`renderers/tint.ts`). The ground beside a lesser street lies over a larger one's. */
const GROUND = { A: 4, C: 5, L: 6 }, PLANTING = 7, EDGE = 8, ASPHALT = 9, CORNER = 10, ROADWAY = 11, CROSSING = 12, CUT = 13;
interface Item extends Painted { pass: number }

/** A way into a lot, along a road's `ext`. */
export interface Way { road: string; side: 1 | -1; from: number; to: number }

const alongIt = (a: Way, b: Way) => a.from - b.from || a.side - b.side || a.to - b.to;

/** A band of a line, `from` to `to` meters right of it. */
function band(line: Point2[], from: number, to: number, ends: 'butt' | 'round' = 'butt'): MultiPolygon {
  // (nearly all are straight, and a city has a hundred thousand)
  if (line.length === 2 && ends === 'butt') {
    const [[ax, az], [bx, bz]] = line, l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-6) return [];
    const nx = (bz - az) / l, nz = -(bx - ax) / l;
    return [[[[ax + nx * from, az + nz * from], [bx + nx * from, bz + nz * from], [bx + nx * to, bz + nz * to], [ax + nx * to, az + nz * to]]]];
  }
  return offsetPolyline(Math.abs(from + to) < 1e-6 ? line : offsetPath(line, -(from + to) / 2), (to - from) / 2, ends);
}

/** A corner's ground out to a curve `by` meters nearer its center than the curb. */
export function cornerPiece(c: Corner, by = 0): MultiPolygon {
  const at = (p: Point2) => Math.atan2(p[1] - c.center[1], p[0] - c.center[0]), a0 = at(c.ends[0]);
  let turn = at(c.ends[1]) - a0;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn < -Math.PI) turn += 2 * Math.PI;
  const n = Math.max(3, Math.ceil(Math.abs(turn) / 0.2)), radius = Math.max(0.05, c.radius - by);
  const arc = Array.from({ length: n + 1 }, (_, i): Point2 => [c.center[0] + Math.cos(a0 + (turn * i) / n) * radius, c.center[1] + Math.sin(a0 + (turn * i) / n) * radius]);
  // a little over the roadways beside it: rounding left a hair of curb between them, running on past the curve
  const over = (p: Point2): Point2 => { const l = Math.hypot(p[0] - c.center[0], p[1] - c.center[1]) || 1; return [p[0] + ((p[0] - c.center[0]) / l) * LAP, p[1] + ((p[1] - c.center[1]) / l) * LAP]; };
  return [[[over(c.tip), over(c.ends[0]), ...arc, over(c.ends[1])]]];
}

export class StreetPaint {
  readonly net: Network;
  private shapes: Map<string, Shape>;
  private answers: Map<string, Decisions>;
  readonly links: Map<string, Link[]>;
  readonly bridges = new Map<string, MultiPolygon>();
  /** ways in by lot, and by road in the order they come along it (what stands there makes room for each in turn) */
  private ways = new Map<string, Way[]>();
  private waysOn = new Map<string, Way[]>();

  constructor(tree: RegionNode) {
    ({ net: this.net, shapes: this.shapes, links: this.links, answers: this.answers } = blocksOf(tree));
    walk(tree, n => {
      if (n.kind === 'bridge') { const k = String(n.attrs.road); this.bridges.set(k, [...(this.bridges.get(k) ?? []), ...n.geometry.footprint]); }
      if (n.kind === 'lot') this.enter(n);
    });
    for (const l of this.waysOn.values()) l.sort(alongIt);
  }

  /** What street furniture stands among. */
  get around(): Around {
    const lit = new Set([...this.answers].filter(([, d]) => d['junction.control'] === 'signals').map(([id]) => id));
    return { net: this.net, links: this.links, shapes: this.shapes, lit, ways: this.driveways, bridges: this.bridges };
  }

  /** Finds a lot's ways in: where its drive or parking runs along a street's edge. */
  private enter(lot: RegionNode, touch?: (road: string) => void) {
    const runs: Way[] = [];
    for (const c of lot.children) if (c.kind === 'drive' || c.kind === 'parking') for (const [ring] of c.geometry.footprint) for (let i = 0; i < ring.length; i++) {
      const p = ring[i], q = ring[(i + 1) % ring.length], l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (l < 0.5) continue;
      const e = this.net.edgeAt([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]);
      if (!e || Math.abs(((q[0] - p[0]) * e.dir[1] - (q[1] - p[1]) * e.dir[0]) / l) > 0.35) continue;
      const a = footOn(e.road.ext, p).t, b = footOn(e.road.ext, q).t, from = Math.min(a, b), to = Math.max(a, b);
      const next = runs.find(w => w.road === e.road.id && w.side === e.side && from < w.to + 0.5 && to > w.from - 0.5);
      if (next) { next.from = Math.min(next.from, from); next.to = Math.max(next.to, to); } else runs.push({ road: e.road.id, side: e.side, from, to });
    }
    const out = runs.flatMap((w): Way[] => {
      const wide = Math.min(DRIVEWAY, w.to - w.from), mid = (w.from + w.to) / 2;
      // clear of the junctions, whose own curb cuts keep their place
      const link = this.links.get(w.road)!.find(l => mid > l.from && mid < l.to) ?? this.links.get(w.road)!.find(l => w.to > l.a && w.from < l.b);
      if (!link) return [];
      const from = Math.max(mid - wide / 2, w.from, link.a), to = Math.min(Math.max(from + wide, mid + wide / 2), w.to, link.b);
      return to - from >= 2 ? [{ ...w, from, to }] : [];
    });
    if (out.length) this.ways.set(lot.id, out);
    for (const w of out) { touch?.(w.road); const l = this.waysOn.get(w.road); if (l) l.push(w); else this.waysOn.set(w.road, [w]); }
  }

  /** What each road and junction paints. */
  all(): Keyed {
    const out: Keyed = new Map();
    for (const r of this.net.roads.values()) out.set(`road:${r.id}`, this.paintedOn(r));
    for (const j of [...this.net.junctions, ...this.net.bends]) out.set(`junction:${j.id}`, this.paintedAt(j));
    return out;
  }
  private paintedOn(r: Road): Item[] { const items: Item[] = []; this.road(r, items); return items; }
  private paintedAt(j: Junction): Item[] { const items: Item[] = []; this.junction(j, items); return items; }

  /** What's painted otherwise than in a city whose streets were `before`'s (nothing, for those that are gone). */
  since(before: StreetPaint): Keyed {
    const out: Keyed = new Map(), moved = new Set<string>(), corners = (p: StreetPaint) => new Map([...p.net.junctions, ...p.net.bends].map(j => [j.id, j]));
    for (const id of before.net.roads.keys()) if (!this.net.roads.has(id)) out.set(`road:${id}`, []);
    for (const r of this.net.roads.values()) if (!same(this.told(r), before.told(before.net.roads.get(r.id)))) { moved.add(r.id); out.set(`road:${r.id}`, this.paintedOn(r)); }
    const had = corners(before), has = corners(this), arms = (j: Junction) => j.arms.map(a => [a.road.id, a.t, a.way]);
    for (const id of had.keys()) if (!has.has(id)) out.set(`junction:${id}`, []);
    for (const [id, j] of has) {
      const was = had.get(id);
      if (!was || j.arms.some(a => moved.has(a.road.id)) || !same(arms(j), arms(was)) || !same(this.answers.get(id), before.answers.get(id)) || !same(this.shapes.get(id)?.corners, before.shapes.get(id)?.corners)) out.set(`junction:${id}`, this.paintedAt(j));
    }
    return out;
  }
  /** All that a road is painted from. */
  private told(r: Road | undefined): unknown {
    return r && [r.line, r.ext, r.width, r.category, r.meets, r.before, r.length, r.x, r.land.map(l => l.footprint), this.ends(r), this.links.get(r.id)?.map(l => [l.from, l.to, l.a, l.b, l.sides]), this.waysOn.get(r.id) ?? [], this.bridges.get(r.id)];
  }

  /** After some lots were made again: what's painted of the streets whose driveways differ. */
  relaid(gone: RegionNode[], made: RegionNode[]): Keyed {
    const was = new Map<string, Way[]>(), touch = (road: string) => { if (!was.has(road)) was.set(road, [...(this.waysOn.get(road) ?? [])]); };
    for (const lot of gone) {
      const had = this.ways.get(lot.id) ?? [];
      this.ways.delete(lot.id);
      for (const w of had) { touch(w.road); this.waysOn.set(w.road, this.waysOn.get(w.road)!.filter(x => x !== w)); }
    }
    for (const lot of made) this.enter(lot, touch);
    for (const id of was.keys()) this.waysOn.get(id)?.sort(alongIt);
    return new Map([...was].filter(([id, l]) => !same(l, this.waysOn.get(id) ?? [])).map(([id]) => [`road:${id}`, this.paintedOn(this.net.roads.get(id)!)]));
  }

  private road(r: Road, out: Item[]) {
    const under = this.bridges.get(r.id) ?? [], { left, right, parts, curbed } = r.x, links = this.links.get(r.id)!;
    const add = (pass: number, whole: MultiPolygon, color: Rgba, upTo?: number) => { const footprint = under.length ? difference(whole, under) : whole; if (footprint.length) out.push({ pass, footprint, rgba: color, ...(upTo ? { upTo } : {}) }); };
    const flat = (k: PartKind) => k === 'planting' || k === 'verge' || k === 'sidewalk';
    // the strips themselves in the color of the outermost part, so nothing's left bare at their ends
    const outer = parts.find(p => flat(p.kind))?.kind ?? 'sidewalk';
    // (a hair over the lots beside it: rounding left millimeters between them, and grass showed through)
    add(GROUND[r.category], band(r.line, -r.width / 2 - OVER, r.width / 2 + OVER), COLOR[outer], FINE);
    for (const l of r.land) add(GROUND[r.category], l.footprint, COLOR[outer]);
    for (const p of parts) if (flat(p.kind) && p.kind !== outer && p.kind !== 'planting') add(PLANTING, band(r.line, p.from, p.to), COLOR[p.kind]);
    const open = (k: 0 | 1) => (curbed && !r.meets[k] ? ROUND_END : 0);
    const start = r.meets[0] ? 0 : r.before + open(0), end = r.length - (r.meets[1] ? 0 : open(1));
    if (end - start > 0.1) {
      if (curbed) for (const k of [0, 1] as const) if (!r.meets[k]) add(EDGE, band(slice(r.ext, k ? end - 0.1 : start - CURB, k ? end + CURB : start + 0.1), left - CURB, right + CURB), COLOR.curb, FINE);
      // (meeting another end to end, round, to close the corner)
      add(ASPHALT, band(slice(r.ext, start, end), left, right, r.meets[0] || r.meets[1] ? this.ends(r) : 'butt'), COLOR.asphalt);
    }
    const lanes = parts.filter(p => p.kind === 'lane'), mid = lanes.length / 2, median = parts.find(p => p.kind === 'median');
    for (const l of links) {
      if (l.to - l.from > 0.1) {
        const line = slice(r.ext, l.from, l.to);
        for (const p of parts) if (p.kind === 'shoulder') add(ROADWAY, band(line, p.from, p.to), COLOR.shoulder);
      }
      if (l.b - l.a > 0.5) {
        const line = slice(r.ext, l.a, l.b);
        for (const p of parts) if (p.kind === 'planting' && outer !== 'planting') add(PLANTING, band(line, p.from, p.to), COLOR.planting);
        for (const p of parts) if (p.kind === 'parking' || p.kind === 'median') add(ROADWAY, band(line, p.from, p.to), COLOR[p.kind]);
        if (median) for (const [a, b] of [[median.from - CURB, median.from], [median.to, median.to + CURB]]) add(ROADWAY, band(line, a, b), COLOR.curb, FINE);
        if (r.category !== 'L') { // no lines on local roads
          const solid = (x: number, c: Rgba) => add(ROADWAY, band(line, x - LINE / 2, x + LINE / 2), c, FINE);
          if (!median) { solid(lanes[mid].from - LINE, COLOR.yellow); solid(lanes[mid].from + LINE, COLOR.yellow); }
          for (const p of parts) if (p.kind === 'parking') solid(p.from < 0 ? p.to : p.from, COLOR.white);
          const dashed = lanes.flatMap((x, i) => (i && i !== mid ? [x.from] : []));
          if (dashed.length) for (const piece of dashes(line)) for (const x of dashed) add(ROADWAY, band(piece, x - LINE / 2, x + LINE / 2), COLOR.white, FINE);
        }
      }
      if (curbed) l.sides.forEach(([a, b], right_) => {
        if (b - a < 0.1) return;
        const line = slice(r.ext, a, b);
        add(EDGE, right_ ? band(line, right - 0.1, right + CURB) : band(line, left - CURB, left + 0.1), COLOR.curb, FINE);
        add(ROADWAY, right_ ? band(line, right - GUTTER, right) : band(line, left, left + GUTTER), COLOR.gutter, FINE);
      });
    }
    if (curbed) for (const w of this.waysOn.get(r.id) ?? []) add(CUT, this.beside(r, w.side, slice(r.ext, w.from, w.to), Math.max(0.9, plantingOf(r, w.side))), COLOR.apron);
  }

  /** The ground beside a roadway, from its edge out. */
  private beside(r: Road, side: 1 | -1, line: Point2[], wide: number, from = 0): MultiPolygon {
    return side === 1 ? band(line, r.x.right + from, r.x.right + wide) : band(line, r.x.left - wide, r.x.left - from);
  }
  private ends(r: Road): 'round' | 'butt' {
    return r.category === 'A' || this.net.on.get(r.id)?.some(j => j.arms.length === 2) ? 'round' : 'butt';
  }

  private junction(j: Junction, out: Item[]) {
    const shape = this.shapes.get(j.id);
    if (!shape) return;
    const add = (pass: number, footprint: MultiPolygon, color: Rgba, upTo?: number) => { if (footprint.length) out.push({ pass, footprint, rgba: color, ...(upTo ? { upTo } : {}) }); };
    const curbed = j.arms.some(a => a.road.x.curbed);
    // round the outside of a bend, the curb goes round with the roadway
    if (j.arms.length === 2 && curbed) for (const { arm, corner } of shape.mouths) if (corner > 0.5) {
      const { ext, x } = arm.road;
      add(EDGE, band(slice(ext, arm.way === 1 ? arm.t : arm.t - corner, arm.way === 1 ? arm.t + corner : arm.t), x.left - CURB, x.right + CURB, 'round'), COLOR.curb, FINE);
    }
    for (const c of shape.corners) {
      if (!curbed) { add(CORNER, cornerPiece(c), COLOR.asphalt); continue; }
      add(EDGE, cornerPiece(c, CURB), COLOR.curb, FINE);
      add(CORNER, cornerPiece(c), COLOR.asphalt);
      // the gutter runs round it, just inside the curb
      add(CORNER, ringOf(c, GUTTER), COLOR.gutter, FINE);
    }
    for (const m of shape.mouths) {
      const r = m.arm.road, link = linkOf(this.links, m);
      if (!link) continue; // too short a way to the next junction
      const on = ([a, b]: [number, number]) => (m.arm.way === 1 ? slice(r.ext, m.arm.t + a, m.arm.t + b) : slice(r.ext, m.arm.t - b, m.arm.t - a));
      if (m.walk && fits(m, link, m.walk)) {
        const line = on(m.walk), bars: MultiPolygon = [], { left, right } = r.x, n = Math.floor((right - left - 2 * GUTTER + BAR) / (2 * BAR)), first = (left + right) / 2 - (n * 2 - 1) * BAR / 2;
        for (let i = 0; i < n; i++) bars.push(...band(line, first + i * 2 * BAR, first + i * 2 * BAR + BAR));
        add(CROSSING, bars, COLOR.white, FINE);
        for (const side of [1, -1] as const) {
          add(CUT, this.beside(r, side, line, RAMP), COLOR.ramp, 2 * FINE);
          add(CUT, this.beside(r, side, line, TACTILE + CURB, CURB), COLOR.tactile, FINE);
        }
      }
      if (m.stop && fits(m, link, m.stop)) {
        // across the lanes coming in, which keep right
        const lanes = r.x.parts.filter(p => p.kind === 'lane'), half = lanes.length / 2;
        const [a, b] = m.arm.way === 1 ? [lanes[half].from, lanes.at(-1)!.to] : [lanes[0].from, lanes[half - 1].to];
        add(CROSSING, band(on(m.stop), a + GUTTER / 2, b - GUTTER / 2), COLOR.white, FINE);
      }
    }
  }

  private boxes: Map<string, ReturnType<typeof bounds>> | null = null;
  /** What's raised in a place, and where it's cut (`raised.ts`). Streets without curbs lie flat. */
  curbsIn(at: ReturnType<typeof bounds>): CurbPlan {
    this.boxes ??= new Map([...this.net.roads.values()].map(r => [r.id, bounds(r.land.flatMap(l => l.footprint))]));
    const out: CurbPlan = { land: [], roadway: [], cuts: [], medians: [] }, items: Item[] = [], met = new Set<Junction>(), M = 15;
    for (const r of this.net.roads.values()) {
      const b = this.boxes.get(r.id)!;
      if (b.minX > at.maxX + M || b.maxX < at.minX - M || b.minZ > at.maxZ + M || b.maxZ < at.minZ - M) continue;
      for (const j of this.net.on.get(r.id) ?? []) met.add(j);
      this.road(r, items);
      if (!r.x.curbed) { out.roadway.push(...r.land.flatMap(l => l.footprint)); continue; }
      const land = r.land.flatMap(l => l.footprint), over = this.bridges.get(r.id);
      out.land.push(...(over ? difference(land, over) : land)); // (a bridge raises its own)
      const cut = (side: 1 | -1, from: number, to: number, deep: number) => out.cuts.push({ line: r.ext, side, from, to, deep, ground: (a, b2) => (b2 - a > 1e-3 ? this.beside(r, side, slice(r.ext, a, b2), deep) : []) });
      for (const w of this.waysOn.get(r.id) ?? []) cut(w.side, w.from, w.to, Math.max(0.9, plantingOf(r, w.side)));
      for (const j of this.net.on.get(r.id) ?? []) for (const m of this.shapes.get(j.id)?.mouths ?? []) {
        if (m.arm.road !== r) continue;
        const link = linkOf(this.links, m);
        if (!link || !m.walk || !fits(m, link, m.walk)) continue;
        const [a, b2] = m.arm.way === 1 ? [m.arm.t + m.walk[0], m.arm.t + m.walk[1]] : [m.arm.t - m.walk[1], m.arm.t - m.walk[0]];
        for (const side of [1, -1] as const) cut(side, a, b2, RAMP);
      }
      const median = r.x.parts.find(p => p.kind === 'median');
      if (median) for (const l of this.links.get(r.id)!) if (l.b - l.a > 0.5) out.medians.push(...band(slice(r.ext, l.a, l.b), median.from - CURB, median.to + CURB));
    }
    for (const j of met) this.junction(j, items);
    for (const i of items) if ((i.pass === ASPHALT || i.pass === CORNER) && i.rgba === COLOR.asphalt) out.roadway.push(...i.footprint);
    return out;
  }
  get size() { return this.net.roads.size; }
  /** the junctions, their answers and shapes: for tests */
  get junctions() { return this.net.junctions.flatMap(j => (this.shapes.has(j.id) ? [{ j, d: this.answers.get(j.id)!, shape: this.shapes.get(j.id)! }] : [])); }
  get driveways() { return this.waysOn; }
}

const plantingOf = (r: Road, side: 1 | -1) => { const p = r.x.parts.find(x => x.kind === 'planting' && (side === 1 ? x.from >= r.x.right - 1e-6 : x.to <= r.x.left + 1e-6)); return p ? p.to - p.from : 0; };

/** A ring along a corner's curve, inside the curb. */
function ringOf(c: Corner, wide: number): MultiPolygon {
  const [[outer]] = cornerPiece(c), [[inner]] = cornerPiece(c, -wide);
  return [[[...outer.slice(2, -1), ...inner.slice(2, -1).reverse()]]];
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
