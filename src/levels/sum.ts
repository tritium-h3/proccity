// A sum a rule settles (docs/superpowers/specs/2026-12-28-lot-footprint-design.md): parts that make up a total, any of which
// may be declared. Each is drawn in turn among what the others can still go with, so no draw leads to a dead end,
// and the last one isn't drawn: it's what's left. (Stories keep their own sum, `stories.ts`: a count times a height.)

import { isRange } from './decide.js';
import { leftOf, type SeesDeclared, type Span } from './stories.js';
import type { Candidates, Declared, RuleKit } from './types.js';

export interface Part {
  name: string;
  /** how many of it there are in the total (a row of equal buildings); else one */
  times?: number;
  /** what can be built */
  possible: Span;
  /** what it is when nothing's said */
  usual: Span;
  /** its usual span once the parts before it are settled, by what they leave for it and those after */
  within?: (room: number, settled: Record<string, number>) => Span;
  /** and what it can be at all, given them */
  limits?: (settled: Record<string, number>) => Span;
  /** nearest this with nothing to draw from */
  fallback?: (room: number, settled: Record<string, number>) => number;
  step: number;
  /** where what it was before may stay, if not anywhere it can be (`Candidates.follows`) */
  follows?: (room: number) => Span | null;
}

const EPS = 1e-6, MM = 1e-3;
const some = (s: Span) => s[0] <= s[1] + MM;
const meet = (a: Span, b: Span): [number, number] => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
/** The part of `a` in `b`; where there's none, the end of `a` nearest to it. */
const toward = (a: Span, b: Span): [number, number] => { const m = meet(a, b); return some(m) ? m : a[1] < b[0] ? [a[1], a[1]] : [a[0], a[0]]; };

/** What a part may be with what's declared of it; an empty span if that can't be built. */
export function heldTo(p: Part, d: Declared | undefined): [number, number] {
  if (d === undefined) return [...p.possible];
  if (typeof d === 'number') return meet(p.possible, [d, d]);
  return isRange(d) ? meet(p.possible, [d.min, d.max]) : [Infinity, -Infinity];
}
/** What all of a part's take of the total, and what a share of it is for each. */
const all = (p: Part, [a, b]: Span): Span => [a * (p.times ?? 1), b * (p.times ?? 1)], one = (p: Part, [a, b]: Span): Span => [a / (p.times ?? 1), b / (p.times ?? 1)];
const usually = (p: Part, held: Span): [number, number] => toward(held, p.usual);

/** Whether parts can make up a total with all that's declared of them: at all, and as they usually are. */
export function adds(total: number, parts: Part[], declared: SeesDeclared): { possible: boolean; usual: boolean } {
  const held = parts.map(p => heldTo(p, declared(p.name)));
  if (!held.every(some)) return { possible: false, usual: false };
  const [lo, hi] = leftOf([total, total], held.map((h, i) => all(parts[i], h))), usual = parts.map((p, i) => all(p, usually(p, held[i])));
  const possible = lo <= MM && hi >= -MM;
  return { possible, usual: possible && parts.every((p, i) => some(meet(held[i], p.usual)) || declared(p.name) !== undefined) && usual.reduce((t, u) => t + u[0], 0) <= total + MM };
}

/** A span on a part's steps, or the most of it where none falls in it. */
function onSteps([lo, most]: Span, step: number): [number, number] {
  const hi = Math.max(lo, most);
  const a = Number((Math.ceil(lo / step - EPS) * step).toFixed(6)), b = Number((Math.floor(hi / step + EPS) * step).toFixed(6));
  if (a <= b) return [a, b];
  // none: to the millimeter
  const v = Math.floor(hi * 1000 + EPS) / 1000;
  return [v, v];
}

/** Settles a sum, its parts in the order they're drawn. What's left is the last of them that no answer is declared for. */
export function settle(k: Pick<RuleKit, 'decide' | 'declared' | 'left' | 'refuse'>, total: number, parts: Part[], why: string): Record<string, number> {
  const held = new Map(parts.map(p => [p, heldTo(p, k.declared(p.name))]));
  const open = parts.filter(p => p.possible[1] - p.possible[0] > EPS), free = open.filter(p => typeof k.declared(p.name) !== 'number');
  const last = free.at(-1) ?? open.at(-1) ?? parts.at(-1)!;
  const out: Record<string, number> = {};
  let room = total;
  /** what's declared leaves it, whatever is drawn */
  const could = (p: Part) => meet(p.possible, one(p, leftOf([total, total], parts.filter(x => x !== p).map(x => all(x, held.get(x)!)))));
  const candidates = (p: Part, [lo, hi]: Span): Candidates => { const [min, max] = onSteps([lo, hi], p.step); return { min, max, step: p.step }; };
  const waiting = [...parts];
  for (const p of parts) {
    if (p === last) continue;
    waiting.splice(waiting.indexOf(p), 1);
    const h = p.limits ? meet(held.get(p)!, p.limits(out)) : held.get(p)!;
    // what's declared can't be built here: the decision refuses it by name
    if (!some(h)) { k.decide(p.name, candidates(p, p.possible)); return k.refuse(why); }
    const fits = meet(p.limits ? meet(p.possible, p.limits(out)) : p.possible, one(p, leftOf([room, room], waiting.map(x => all(x, held.get(x)!)))));
    if (!some(meet(h, fits))) return k.refuse(why);
    let v: number;
    if (!open.includes(p)) k.left(p.name, v = p.possible[0], candidates(p, p.possible));
    else {
      const own = toward(meet(h, fits), p.within?.(room, out) ?? p.usual), left = one(p, leftOf([room, room], waiting.map(x => all(x, usually(x, held.get(x)!)))));
      const usual = onSteps(toward(own, left), p.step), base = candidates(p, fits) as Extract<Candidates, { min: number }>;
      const stays = p.follows?.(room);
      const c = { ...base, min: Math.min(base.min, usual[0]), max: Math.max(base.max, usual[1]), usual, ...(stays ? { follows: [...stays] as [number, number] } : {}), ...(p.fallback ? { fallback: Math.min(usual[1], Math.max(usual[0], Math.round(p.fallback(room, out) / p.step) * p.step)) } : {}) };
      v = Number(k.decide(p.name, c, candidates(p, could(p))));
    }
    out[p.name] = v;
    room = Number((room - v * (p.times ?? 1)).toFixed(6));
  }
  const h = held.get(last)!;
  if (!some(h)) { k.decide(last.name, candidates(last, last.possible)); return k.refuse(why); }
  room = Number((room / (last.times ?? 1)).toFixed(6));
  if (room < h[0] - 0.01 || room > h[1] + 0.01) return k.refuse(why);
  k.left(last.name, room, candidates(last, could(last)));
  out[last.name] = room;
  return out;
}
