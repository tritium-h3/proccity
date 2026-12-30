// A block's fences: where two lots both fence the line between them there's one, not two back to back. It's the block's to
// settle, since both lots must agree: the taller stands, on its own lot's side, and the other lot has none along that stretch.

import type { Point2 } from '../../doc/types.js';
import { decidedIn } from '../../levels/derive.js';
import { LEAST_FENCE } from '../../levels/layout.js';
import { clip, isEmpty, outerSide, sideAxes } from '../../levels/shape.js';
import type { P2, Shape } from '../../levels/types.js';
import type { Laid } from './stage.js';

/** how far apart two lots' ideas of the line between them may be (each straightens its own corners), m, and how far they may turn */
const APART = 1, STRAIGHT = Math.cos((6 * Math.PI) / 180);

const dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];
interface Line { a: P2; b: P2; d: P2; L: number }

function lineOf(s: Shape, [ox, oz]: P2): Line {
  const { a, d, L } = sideAxes(s.poly, Math.max(0, outerSide(s))), at: P2 = [a[0] + ox, a[1] + oz];
  return { a: at, b: [at[0] + d[0] * L, at[1] + d[1] * L], d, L };
}

/** Which stretch of a line another lot's runs along, from its start: null if none. */
function beside(l: Line, o: Line): [number, number] | null {
  if (dot(l.d, o.d) > -STRAIGHT) return null; // (the lots are on either side, so the lines run opposite ways)
  const u = (p: P2) => dot([p[0] - l.a[0], p[1] - l.a[1]], l.d), off = (p: P2) => Math.abs((p[0] - l.a[0]) * l.d[1] - (p[1] - l.a[1]) * l.d[0]);
  const from = Math.max(0, u(o.b)), to = Math.min(l.L, u(o.a));
  if (to - from < 0.1) return null;
  // how far off it is there, not at its far ends
  const mid = (from + to) / 2, t = (u(o.a) - mid) / (u(o.a) - u(o.b)), p: P2 = [o.a[0] + (o.b[0] - o.a[0]) * t, o.a[1] + (o.b[1] - o.a[1]) * t];
  return off(p) < APART ? [from, to] : null;
}

/** Each lot's fences (as it laid them out) less what a neighbor's stands for. */
export function sharedFences(lots: (Laid | null)[]): Shape[][] {
  const out = lots.map(l => l?.barriers ?? []), stands: { lot: number; line: Line }[] = [];
  const height = (i: number) => Number(decidedIn(lots[i]!.tree, 'barrier.height') ?? 0);
  const order = lots.flatMap((_, i) => (out[i].length ? [{ i, h: height(i) }] : [])).sort((a, b) => b.h - a.h || a.i - b.i);
  for (const { i } of order) {
    const origin = lots[i]!.origin, mine: Shape[] = [];
    for (const strip of out[i]) {
      const line = lineOf(strip, origin), u0 = dot([line.a[0] - origin[0], line.a[1] - origin[1]], line.d);
      const taken = stands.flatMap(s => (s.lot === i ? [] : [beside(line, s.line)])).filter(x => x !== null).sort((a, b) => a[0] - b[0]);
      let at = 0;
      const keep = (from: number, to: number) => {
        if (to - from < LEAST_FENCE) return;
        // (a stretch reaching an end of the line keeps the strip's own end)
        let s = strip;
        if (from > 0) s = clip(s, [-line.d[0], -line.d[1]], -(u0 + from));
        if (to < line.L && !isEmpty(s)) s = clip(s, line.d, u0 + to);
        if (!isEmpty(s)) mine.push(s);
      };
      for (const [from, to] of taken) { keep(at, from); at = Math.max(at, to); }
      keep(at, line.L);
    }
    out[i] = mine;
    for (const s of mine) stands.push({ lot: i, line: lineOf(s, origin) });
  }
  return out;
}

const mm = (v: number) => Math.round(v * 1000) / 1000;
/** A fence's strip as it's stored: in the city's coordinates, its side on the lot line first. */
export function stored(s: Shape, [ox, oz]: P2): Point2[] {
  const i = Math.max(0, outerSide(s));
  return [...s.poly.slice(i), ...s.poly.slice(0, i)].map(([x, z]) => [mm(x + ox), mm(z + oz)]);
}
/** The shape stored, for drawing it: only its first side is on the lot line. */
export const standingOn = (strip: Point2[], height: number): Shape => ({ poly: strip, low: 0, high: height, sides: strip.map((_, i) => ({ facing: i ? 'inside' : 'neighbor', distance: 0, entrances: [] })) });
