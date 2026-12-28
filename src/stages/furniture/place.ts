// Where things stand on a block side (docs/superpowers/specs/2026-12-27-streetscape-design.md, "Street
// furniture"): the most important first, each taking a spot that's still free, clear of corners, crosswalks,
// driveways and bridges. Worked out from the settled answers whenever it's drawn, the same every time. Pure.

import type { FurnitureAnswers, MultiPolygon, Point2, RegionNode, StreetSection } from '../../doc/types.js';
import { containsPoint } from '../../grammar/polygon.js';
import { pieceStream } from '../../levels/decide.js';
import type { Decisions } from '../../levels/types.js';
import type { Link } from '../streets/links.js';
import { footOn, pointAt, type Junction, type Network, type Road } from '../streets/network.js';
import { polesFit, treesFit } from './rules.js';
import { answersOn, frameAt, sideKey, sidesOf, type BlockSide } from './sides.js';

export interface Standing {
  kind: 'tree' | 'light' | 'pole';
  at: Point2;
  /** and how far along its road, m */
  t: number;
  /** toward the roadway */
  face: Point2;
  /** m over the ground the raised curb lifts it */
  lift: number;
  /** and how steeply that rises toward the roadway */
  rise: number;
  /** a tree's shape, a light's style */
  look: string;
  /** m */
  tall: number;
  /** a crown's radius, m */
  wide: number;
  /** 0–1, for a slight change of color */
  tint: number;
  /** in a pit cut in the sidewalk */
  pit?: true;
  /** a pole carrying a light */
  lamp?: true;
}
/** A span of overhead wires, from pole to pole. */
export interface Wire { from: Standing; to: Standing }

const CLOSE = 2; // m: nothing nearer another
const LIFT = 0.15; // m, at the curb
const POLES = 40, CLOSEST = 14, STRAY = 1.5; // m: how far apart, how close on a bend, how far the wires may stray
const LONGEST = 75; // m: no wires over a wider gap
const SHORTEST = 8; // m: nothing on a shorter block side
const ROOM = { tree: 1.2, light: 0.5, pole: 0.5 }; // m to each side of one, clear of driveways
const APART = 3; // m between a tree and a light or pole
const TALL: Record<string, Record<'A' | 'C' | 'L', number>> = {
  modern: { A: 10, C: 8.5, L: 7 }, plain: { A: 9, C: 7.5, L: 5.5 }, 'old-fashioned': { A: 5, C: 4.5, L: 4.2 },
};
const POLE = 10.5; // m
const CROWN: Record<string, { tall: number; wide: number }> = { round: { tall: 7, wide: 2.6 }, cone: { tall: 8.5, wide: 2 }, column: { tall: 9.5, wide: 1.25 } };

/** What's taken along a block side. */
class Spots {
  private taken: [number, number][] = [];
  constructor(private from: number, private to: number) {}
  block(a: number, b: number) { this.taken.push([a, b]); }
  /** The nearest free spot to `t`, at most `slack` off, with `room` on each side. */
  take(t: number, room: number, slack: number): number | null {
    const free = (x: number) => x - room >= this.from && x + room <= this.to && !this.taken.some(([a, b]) => x + room > a && x - room < b);
    if (free(t)) return t;
    // the nearest are at the edges of what's in the way
    const near = [this.from + room, this.to - room, ...this.taken.flatMap(([a, b]) => [a - room, b + room])].filter(x => Math.abs(x - t) <= slack && free(x + (x > t ? 1e-6 : -1e-6)));
    return near.length ? near.reduce((p, x) => (Math.abs(x - t) < Math.abs(p - t) ? x : p)) : null;
  }
}

export interface Around {
  net: Network; links: Map<string, Link[]>;
  /** driveways, by road */
  ways: Map<string, { side: 1 | -1; from: number; to: number }[]>;
  /** bridges' decks, by road */
  bridges: Map<string, MultiPolygon>;
}

export class Placer {
  private sides = new Map<string, BlockSide[]>();
  private lines = new Map<StreetSection, Map<string, Standing[]>>();
  private spans = new Map<string, Wire[]>();
  private lit = new Map<string, string | null>();
  private over = new Map<string, [number, number][]>();
  constructor(readonly around: Around, readonly answers: FurnitureAnswers) {}

  of(road: Road): BlockSide[] {
    let s = this.sides.get(road.id);
    if (!s) this.sides.set(road.id, s = sidesOf(road, this.around.links.get(road.id) ?? []));
    return s;
  }

  /** Everything on a block side, and the wires leaving its poles. */
  on(b: BlockSide): { things: Standing[]; wires: Wire[] } {
    if (b.link.b - b.link.a < SHORTEST) return { things: [], wires: [] };
    const d = answersOn(this.answers, b), key = sideKey(b.road.id, b.path), out: Standing[] = [], spots = this.spotsOn(b);
    // (inside a sharp bend, spots well apart along the street are close together)
    const crowded = (s: Standing) => out.some(o => Math.hypot(o.at[0] - s.at[0], o.at[1] - s.at[1]) < CLOSE) || this.inRoad(b, s);
    const keepOff = (s: Standing) => { if (crowded(s)) return; out.push(s); spots.block(s.t - APART + ROOM.tree, s.t + APART - ROOM.tree); };
    // power poles, then lights, then trees
    const poles = this.polesOn(b);
    poles.forEach(keepOff);
    this.lightsOn(b, d, spots, poles).forEach(keepOff);
    if (d['curbside.trees'] === true && treesFit(b.strip)) {
      const apart = Number(d['curbside.tree-spacing']), { from, to } = this.reach(b), n = Math.max(1, Math.round((to - from) / apart)), step = (to - from) / n;
      // the two sides take turns, so they don't stand in pairs
      const start = from + step * (b.side === 'median' ? 0.5 : b.side === 'right' ? 0.75 : 0.25);
      const shape = String(d['curbside.tree-shape']), room = b.strip.deep - this.offset(b, 'tree'), rng = pieceStream(0, key, 'tree');
      const wide = Math.max(1, Math.min(CROWN[shape].wide, apart * 0.45, b.side === 'median' ? 2.4 : b.strip.kind === 'sidewalk' ? room + 0.3 : room + 1.5));
      for (let i = 0; i < n; i++) {
        const [a, c, e] = [rng(), rng(), rng()], at = spots.take(start + i * step, ROOM.tree, step * 0.35);
        if (at === null) continue;
        spots.block(at - ROOM.tree, at + ROOM.tree);
        const tree = this.stand(b, 'tree', at, { look: shape, tall: CROWN[shape].tall * (0.88 + 0.24 * a) * (0.6 + (0.4 * wide) / CROWN[shape].wide), wide: wide * (0.9 + 0.2 * c), tint: e, ...(b.strip.kind === 'sidewalk' ? { pit: true as const } : {}) });
        if (!crowded(tree)) out.push(tree);
      }
    }
    return { things: out, wires: this.spans.get(key) ?? [] };
  }

  private reach(b: BlockSide) { return { from: b.link.a + 0.5, to: b.link.b - 0.5 }; }

  private spotsOn(b: BlockSide): Spots {
    const { from, to } = this.reach(b), s = new Spots(from, to);
    if (b.side !== 'median') for (const w of this.around.ways.get(b.road.id) ?? []) if ((w.side === 1) === (b.side === 'right')) s.block(w.from - 0.3, w.to + 0.3);
    for (const [a, c] of this.overOf(b.road)) s.block(a, c);
    return s;
  }

  /** Whether a spot beside one leg of a bend is on the other's roadway. */
  private inRoad(b: BlockSide, s: Standing): boolean {
    if (b.side === 'median' || b.road.ext.length < 3) return false;
    const { left, right } = b.road.x, edge = b.side === 'right' ? right : -left;
    return footOn(b.road.ext, s.at).d < edge + this.offset(b, s.kind) * 0.6;
  }

  /** Where a road is on a bridge, along it. */
  private overOf(road: Road): [number, number][] {
    const deck = this.around.bridges.get(road.id);
    if (!deck) return [];
    let out = this.over.get(road.id);
    if (!out) {
      out = [];
      for (let t = 0; t <= road.length; t += 2) if (containsPoint(deck, pointAt(road.ext, t))) { const l = out.at(-1); if (l && t - l[1] < 7) l[1] = t + 3; else out.push([t - 3, t + 3]); }
      this.over.set(road.id, out);
    }
    return out;
  }

  /** m from the roadway's edge */
  private offset(b: BlockSide, kind: Standing['kind']): number {
    const { kind: ground, wide } = b.strip;
    if (ground === 'median' || ground === 'planting') return wide / 2;
    if (ground === 'verge') return Math.min(wide / 2, kind === 'light' ? 1 : 1.8);
    return kind === 'tree' ? 0.75 : 0.5;
  }

  private stand(b: BlockSide, kind: Standing['kind'], t: number, more: Partial<Standing> = {}): Standing {
    const { road, side } = b, f = frameAt(road.ext, t), o = this.offset(b, kind), x = side === 'median' ? medianAt(road) : side === 'right' ? road.x.right + o : road.x.left - o;
    const way = side === 'left' ? 1 : -1;
    return {
      kind, t, at: [f.p[0] + f.right[0] * x, f.p[1] + f.right[1] * x], face: [f.right[0] * way, f.right[1] * way],
      lift: !road.x.curbed ? 0 : side === 'median' ? LIFT : LIFT * (1 - o / b.strip.deep), rise: road.x.curbed && side !== 'median' ? LIFT / b.strip.deep : 0, look: '', tall: 0, wide: 0, tint: 0, ...more,
    };
  }

  private hasLine(b: BlockSide, d = answersOn(this.answers, b)): boolean {
    return b.link.b - b.link.a >= SHORTEST && d['curbside.power-lines'] === true && d['curbside.power-side'] === b.side && polesFit(b.strip);
  }

  /** A stretch's poles are set out together, since the wires run on over junctions. */
  private polesOn(b: BlockSide): Standing[] {
    const s = b.road.s;
    let by = this.lines.get(s);
    if (!by) {
      this.lines.set(s, by = new Map());
      let last: { p: Standing; key: string; side: string } | null = null;
      for (const { id } of s.roads) {
        const road = this.around.net.roads.get(id);
        if (!road) continue;
        for (const x of this.of(road)) {
          const key = sideKey(id, x.path);
          if (!this.hasLine(x)) continue;
          const poles = this.setPoles(x);
          by.set(key, poles);
          for (const p of poles) {
            if (last && last.side === x.side && Math.hypot(p.at[0] - last.p.at[0], p.at[1] - last.p.at[1]) < LONGEST) { const l = this.spans.get(last.key), w = { from: last.p, to: p }; if (l) l.push(w); else this.spans.set(last.key, [w]); }
            last = { p, key, side: x.side };
          }
        }
      }
    }
    return by.get(sideKey(b.road.id, b.path)) ?? [];
  }

  private setPoles(b: BlockSide): Standing[] {
    const { from, to } = this.reach(b), spots = this.spotsOn(b), long = to - from - 2 * ROOM.pole;
    if (long < 0) return [];
    const at = (n: number) => Array.from({ length: n + 1 }, (_, i) => from + ROOM.pole + (n ? (long * i) / n : long / 2));
    let n = long < CLOSEST ? 0 : Math.ceil(long / POLES);
    // closer on a bend, so the wires stay over the verge
    const strays = (ts: number[]) => ts.slice(1).some((t, i) => {
      const a = pointAt(b.road.ext, ts[i]), c = pointAt(b.road.ext, t), l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      return [0.25, 0.5, 0.75].some(k => { const p = pointAt(b.road.ext, ts[i] + (t - ts[i]) * k); return Math.abs((p[0] - a[0]) * (c[1] - a[1]) - (p[1] - a[1]) * (c[0] - a[0])) / l > STRAY; });
    });
    while (n && long / (n + 1) >= CLOSEST && strays(at(n))) n++;
    return at(n).flatMap((t): Standing[] => {
      const x = spots.take(t, ROOM.pole, 8);
      if (x === null) return [];
      spots.block(x - 1, x + 1);
      const pole = this.stand(b, 'pole', x, { tall: POLE });
      return this.inRoad(b, pole) ? [] : [pole];
    });
  }

  private lightsOn(b: BlockSide, d: Decisions, spots: Spots, poles: Standing[]): Standing[] {
    const how = d['curbside.lights'], { from, to } = this.reach(b);
    if (how === 'none' || b.side === 'median' || b.strip.deep < 0.8) return [];
    const style = String(d['curbside.light-style']), put = (t: number, slack: number): Standing[] => {
      const x = spots.take(t, ROOM.light, slack);
      if (x === null) return [];
      return [this.stand(b, 'light', x, { look: style, tall: TALL[style][b.road.category] })];
    };
    if (how === 'junctions') return ([0, 1] as const).flatMap(end => {
      const j = b.link.ends[end];
      if (!j || this.lighter(j) !== sideKey(b.road.id, b.path) + `|${end}`) return [];
      const p = end ? poles.at(-1) : poles[0];
      if (p) { p.lamp = true; return []; }
      return put(end ? to - ROOM.light : from + ROOM.light, 12);
    });
    // the two sides take turns
    const apart = Number(d['curbside.light-spacing']), n = Math.max(1, Math.round((to - from) / apart)), step = (to - from) / n;
    return Array.from({ length: n }, (_, i) => from + step * (i + (b.side === 'right' ? 0.25 : 0.75))).flatMap(t => put(t, step * 0.3));
  }

  /** The end of a block side that lights a junction: one with a pole already, if any; none where a street
   *  through it is lit along its length. */
  private lighter(j: Junction): string | null {
    let at = this.lit.get(j.id);
    if (at !== undefined) return at;
    at = null;
    let poled = false;
    for (const arm of j.arms) for (const b of this.of(arm.road)) {
      const end = arm.way === 1 ? 0 : 1;
      if (b.side === 'median' || b.link.ends[end] !== j || Math.abs((end ? b.link.to : b.link.from) - arm.t) > 60) continue;
      const d = answersOn(this.answers, b), how = d['curbside.lights'];
      if (how === 'along') { this.lit.set(j.id, null); return null; }
      if (how !== 'junctions' || b.link.b - b.link.a < SHORTEST) continue;
      const pole = this.hasLine(b, d);
      if (at === null || (pole && !poled)) { at = `${sideKey(b.road.id, b.path)}|${end}`; poled = pole; }
    }
    this.lit.set(j.id, at);
    return at;
  }
}

const medianAt = (road: Road) => { const m = road.x.parts.find(p => p.kind === 'median')!; return (m.from + m.to) / 2; };

/** What a city's streets are furnished with; nothing before that stage. */
export const furnitureOf = (tree: RegionNode): FurnitureAnswers => tree.data?.furniture ?? { districts: {}, routes: {}, sides: {} };
