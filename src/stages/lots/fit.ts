// Cutting a block for what's declared of its lots: how wide each is along its road, how deep, and how many. They're one
// sum, so what isn't declared is what's left (2026-12-30-lots-blocks-zones-design.md, part 3).

import type { MultiPolygon } from '../../doc/types.js';
import { area } from '../../grammar/polygon.js';
import { declaredAs, effective, isRange } from '../../levels/decide.js';
import type { Declaration, Declared, Given } from '../../levels/types.js';
import { cutBlock, type LotCtx } from './cut.js';
import type { Size } from './rules.js';
import { LOT_COUNT, LOT_DEPTH, LOT_FRONTAGE } from './settings.js';

type Cut = ReturnType<typeof cutBlock>;
const span = (d: Declared | undefined): [number, number] | null => (typeof d === 'number' ? [d, d] : isRange(d) ? [d.min, d.max] : null);
const chain = (given: Given, name: string): Declaration[] => { const g = given[name]; return Array.isArray(g) ? g : []; };
const depthOf = (given: Given, name: string) => effective(chain(given, name)).findLast(d => d.by === 'user')?.depth ?? 0;

/** how many cuts to try for a count, most of them only where it can't be had */
const TRIES = 24;

/** The block cut into lots of the target size or, with a count declared, into that many, moving what isn't declared of their
 *  size as little as it takes. With all three declared, the most distant gives way. The nearest where it can't be had. */
export function cutTo(block: MultiPolygon, target: Size, ctx: Omit<LotCtx, 'target'>, given: Given, frontOf: (lot: MultiPolygon) => number): { out: Cut; target: Size } {
  const cut = (t: Size) => ({ out: cutBlock(block, { ...ctx, target: t }), target: t });
  const first = cut(target), want = span(declaredAs(chain(given, LOT_COUNT)));
  const off = (c: Cut) => (want ? Math.max(0, want[0] - c.lots.length, c.lots.length - want[1]) : 0);
  const asked = { frontage: span(declaredAs(chain(given, LOT_FRONTAGE))), depth: span(declaredAs(chain(given, LOT_DEPTH))) };
  if (!want && (asked.frontage || asked.depth)) return nearest(first, asked, target, cut, frontOf);
  if (!want || !off(first.out)) return first;
  const within = (r: [number, number] | null, v: number, [lo, hi]: [number, number]) => Math.min(r?.[1] ?? hi, Math.max(r?.[0] ?? lo, v));
  let best = first, tries = 0;
  const seek = (free: typeof asked) => {
    const seen = new Set<string>();
    const go = (kf: number, kd: number) => {
      const t = { frontage: within(free.frontage, target.frontage * kf, [6, 400]), depth: within(free.depth, target.depth * kd, [10, 400]) }, key = `${t.frontage.toFixed(2)}|${t.depth.toFixed(2)}`;
      if (seen.has(key) || tries >= TRIES) return null;
      seen.add(key); tries++;
      const c = cut(t);
      if (off(c.out) < off(best.out)) best = c;
      return c.out.lots.length;
    };
    for (const kd of [1, 0.8, 1.25, 0.65]) {
      // Lots come out as many as the front they need goes into it, so each cut says where to try next; then all around the best.
      let k = 1, near = 1, least = Infinity;
      for (let i = 0; i < 5 && off(best.out); i++) {
        const n = kd === 1 && i === 0 ? first.out.lots.length : go(k, kd);
        if (n === null) break;
        const miss = Math.max(want[0] - n, n - want[1]);
        if (miss < least) { least = miss; near = k; }
        k = Math.min(8, Math.max(0.2, k * Math.min(2.5, Math.max(0.4, Math.max(1, n) / (n < want[0] ? want[0] : want[1])))));
      }
      for (const by of [0.9, 1.1, 0.8, 1.2]) if (off(best.out)) go(near * by, kd);
      if (!off(best.out)) return;
    }
  };
  seek(asked);
  if (off(best.out) && asked.frontage && asked.depth) {
    const gives = depthOf(given, LOT_FRONTAGE) < depthOf(given, LOT_DEPTH) ? 'frontage' : 'depth';
    if (depthOf(given, gives === 'depth' ? LOT_DEPTH : LOT_FRONTAGE) <= depthOf(given, LOT_COUNT)) { tries = 0; seek({ ...asked, [gives]: null }); }
  }
  // With the size declared nearer than the count, it's the count that gives way.
  return best;
}

/** The cut whose lots come nearest the size declared: a target is the least a lot may be, so aiming at it they come out larger. */
function nearest(first: { out: Cut; target: Size }, asked: Record<keyof Size, [number, number] | null>, target: Size, cut: (t: Size) => { out: Cut; target: Size }, frontOf: (lot: MultiPolygon) => number) {
  const miss = (c: Cut) => {
    const s = sizeOf(c.lots, c.lots.map(frontOf));
    return s ? (['frontage', 'depth'] as const).reduce((t, k) => { const r = asked[k]; return t + (r ? Math.max(0, Math.log(r[0] / s[k]), Math.log(s[k] / r[1])) : 0); }, 0) : Infinity;
  };
  let best = first, least = miss(first.out);
  for (const kd of [1, 0.8, 1.25]) for (const kf of [1, 0.85, 0.7, 0.55, 1.2]) {
    if (least < CLOSE) return best;
    if (kd === 1 && kf === 1) continue;
    const c = cut({ frontage: target.frontage * kf, depth: target.depth * kd }), m = miss(c.out);
    if (m < least - 1e-9) { best = c; least = m; }
  }
  return best;
}
const CLOSE = 0.08;

/** The size of a block's lots, as declared: the middle one's front, m, and how far back it runs from it. */
function sizeOf(lots: MultiPolygon[], runs: number[]): Size | null {
  const fronted = runs.flatMap((r, i) => (r > 0 ? [{ frontage: r, depth: area(lots[i]) / r }] : []));
  return fronted.length ? { frontage: median(fronted.map(x => x.frontage)), depth: median(fronted.map(x => x.depth)) } : null;
}

/** within this share of what's declared, a size is held: blocks aren't rectangles */
const ABOUT = 0.25;
const median = (l: number[]) => [...l].sort((a, b) => a - b)[Math.floor(l.length / 2)];

/** How each user's value of a block's lots fared, by the lots it came out with. `runs`: each one's front, m. */
export function fared(given: Given, lots: MultiPolygon[], runs: number[]): { name: string; declaration: Declaration; held: boolean; why: string }[] {
  const size = sizeOf(lots, runs);
  return [LOT_FRONTAGE, LOT_DEPTH, LOT_COUNT].flatMap(name => {
    const all = chain(given, name), declaration = effective(all).findLast(d => d.by === 'user'), want = span(declaredAs(all));
    if (!declaration || !want || !lots.length) return [];
    if (name === LOT_COUNT) return [{ name, declaration, held: lots.length >= want[0] && lots.length <= want[1], why: `(the nearest here is ${lots.length})` }];
    if (!size) return [];
    const is = name === LOT_FRONTAGE ? size.frontage : size.depth;
    return [{ name, declaration, held: is >= want[0] * (1 - ABOUT) && is <= want[1] * (1 + ABOUT), why: `(lots here come out about ${Math.round(is)} m)` }];
  });
}
