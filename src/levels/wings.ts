// The wings of a house (docs/superpowers/specs/2026-12-30-wings-design.md): its plan cut so that the main
// wing's roof runs straight through, the widest across its ridge, and the smaller wings run into its sides.
// The seam where one meets it is the main wing's outline. Pure.

import { group, STORED, withPlans } from './compound.js';
import { checkFootprint } from './footprint.js';
import { faces, halfSpan } from './roofs.js';
import { sideAxes, splitAlong } from './shape.js';
import type { Opening, P2, Shape, Side, WingPlan } from './types.js';

export interface Wing {
  shape: Shape;
  /** how far the walls' line stands in from each side (`margins`): nothing where it meets another wing */
  setback: number[];
  /** how far the roof reaches past the walls on each side */
  over: number[];
  /** which way its ridge runs along its own outline; a house of one wing decides it */
  ridge?: string;
}

/** carried on this far past a seam: past any other wing */
const ON_PAST = 60;
/** a door may not stand in a corner where the walls stand in from a cut, m */
const CLEAR = 1.4, BESIDE = 0.25;

/** A wing's outline, carried on past the sides where it runs into another. */
export const carriedOn = (s: Shape): P2[] => (s.sides.some(x => x.facing === 'inside') ? faces(s.poly, s.sides.map(x => (x.facing === 'inside' ? -ON_PAST : 0))) : s.poly);

/** Parts that are rectangles in one frame, exactly so: as they're stored, their corners are rounded. Null if one isn't. */
function squared(parts: Shape[]): Shape | null {
  const bar = parts.find(p => p.sides.some(x => x.joins)) ?? parts[0], { a, d, n } = sideAxes(bar.poly, Math.max(0, bar.sides.findIndex(x => x.joins)));
  const lines: number[][] = [[], []], snap = (axis: 0 | 1, v: number) => { const at = lines[axis].find(x => Math.abs(x - v) < STORED * 2); if (at !== undefined) return at; lines[axis].push(v); return v; };
  const out: Shape[] = [];
  for (const p of [bar, ...parts.filter(x => x !== bar)]) {
    const uv = p.poly.map(q => [(q[0] - a[0]) * d[0] + (q[1] - a[1]) * d[1], (q[0] - a[0]) * n[0] + (q[1] - a[1]) * n[1]]);
    const box = [0, 1].map(k => [Math.min(...uv.map(q => q[k])), Math.max(...uv.map(q => q[k]))]);
    if (uv.some(q => q.some((v, k) => Math.min(v - box[k][0], box[k][1] - v) > STORED * 2))) return null;
    const poly = uv.map(([u, v]): P2 => { const x = snap(0, u), y = snap(1, v); return [a[0] + d[0] * x + n[0] * y, a[1] + d[1] * x + n[1] * y]; });
    out.push({ ...p, poly });
  }
  return group(out);
}

/** Of a bar and a stem that runs into it, the plan cut the other way: the stem goes straight through, and what's left
 *  of the bar on each side of it runs into that. */
function cutThrough([a, b]: Shape[]): Shape {
  const bar = a.sides.some(x => x.joins) ? a : b, stem = bar === a ? b : a;
  const j = bar.sides.findIndex(x => x.joins), { left, right } = bar.sides[j].joins![0], L = sideAxes(bar.poly, j).L;
  // A door in the far wall by a cut moves clear of the corner there: more on the stem's side, whose walls stand in from it.
  const corners = [...(left > 1e-6 ? [[left - BESIDE, left + CLEAR]] : []), ...(right < L - 1e-6 ? [[right - CLEAR, right + BESIDE]] : [])];
  const clear = (e: Opening): Opening => {
    // (the far side runs the other way)
    const u0 = L - e.right, u1 = L - e.left, at = corners.find(([lo, hi]) => u0 < hi && u1 > lo);
    if (!at) return e;
    const back = at[0] - u1, on = at[1] - u0, by = -back < on ? back : on;
    return { ...e, left: e.left - by, right: e.right - by };
  };
  const sides = bar.sides.map((x, i): Side => (i === (j + 2) % 4 ? { ...x, entrances: x.entrances.map(clear) } : x));
  const [before, through, after] = splitAlong({ ...bar, sides }, j, [left, right - left, '1r'], []);
  return group([stem, through, before, after].filter(p => p.poly.length));
}

/** The house's wings, the main one first, or null where its plan can't have them. `margins`: how far each side's walls
 *  stand in, by itself. */
export function wingsOf(s: Shape, margins: (sides: Side[]) => number[], over: (sides: Side[]) => number[]): Wing[] | null {
  if (!s.parts) return [{ shape: s, setback: margins(s.sides), over: over(s.sides) }];
  if (s.parts.some(p => checkFootprint(p.poly) || p.sides.some(x => x.facing === 'neighbor' && x.distance < 0.01))) return null;
  const exact = squared(s.parts);
  if (!exact?.parts) return null;
  const ways = [exact, ...(exact.parts.length === 2 && exact.parts.some(p => p.sides.some(x => x.joins)) ? [cutThrough(exact.parts)] : [])];
  for (const plan of ways) {
    const parts = plan.parts;
    if (!parts) continue;
    const main = parts.find(p => p.sides.some(x => x.joins)), rest = parts.filter(p => p !== main);
    if (!main || rest.some(p => p.sides.some(x => x.joins) || p.sides.filter(x => x.facing === 'inside').length !== 1)) continue;
    const all = [main, ...rest], ins = all.map(p => margins(p.sides).map((m, i) => (p.sides[i].facing === 'inside' ? 0 : m)));
    // sides in one line stand in alike, so a wall runs on from wing to wing
    const lines = all.flatMap((p, w) => p.sides.map((x, i) => ({ w, i, out: x.facing !== 'inside', ...sideAxes(p.poly, i) })));
    const alike = (a: typeof lines[number], b: typeof lines[number]) => a.n[0] * b.n[0] + a.n[1] * b.n[1] > 1 - 1e-6 && Math.abs((a.a[0] - b.a[0]) * a.n[0] + (a.a[1] - b.a[1]) * a.n[1]) < 1e-3;
    const setback = ins.map(x => [...x]);
    for (const l of lines) if (l.out) setback[l.w][l.i] = Math.max(...lines.filter(o => o.out && alike(l, o)).map(o => ins[o.w][o.i]));
    const wings = all.map((shape, w): Wing => {
      // the main ridge runs beside the sides others run into, a smaller one away from the seam
      const at = w ? shape.sides.findIndex(x => x.facing === 'inside') + 1 : shape.sides.findIndex(x => x.joins);
      return { shape, setback: setback[w], over: over(shape.sides).map((o, i) => (shape.sides[i].facing === 'inside' ? 0 : o)), ridge: at % 2 ? 'across' : 'along' };
    });
    const span = (w: Wing) => halfSpan(faces(carriedOn(w.shape), w.setback), w.ridge!);
    if (wings.slice(1).every(w => span(w) <= span(wings[0]) + 1e-6)) return wings;
  }
  return null;
}

/** The wings, each told what stands against it: its plan, given how far in the walls' faces are from their line. */
export function meet(wings: Wing[], air: number, heights: (w: Wing, i: number) => Pick<WingPlan, 'top' | 'high' | 'colors'>): Wing[] {
  if (wings.length < 2) return wings;
  const [{ shape }] = wings, all: Shape = { poly: [], low: shape.low, high: shape.high, sides: [], parts: wings.map(w => w.shape) };
  const met = withPlans(all, (_, i): WingPlan => ({ poly: carriedOn(wings[i].shape), line: wings[i].setback.map(x => x + air), over: wings[i].over, ridge: wings[i].ridge!, ...heights(wings[i], i) }));
  return wings.map((w, i) => ({ ...w, shape: met.parts![i] }));
}
