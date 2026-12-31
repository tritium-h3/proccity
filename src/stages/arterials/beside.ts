// Roads that run beside another (`2026-12-29-roads-beside-design.md`): one that would lie along a road that's there
// joins it where they come together, and leaves it where they part, so they share it in between. Each road is laid by
// a rule of its own, and none knows of every other; this goes over the finished lines, whatever laid them. Pure.

import type { Point2 } from '../../doc/types.js';
import { bounds } from '../../grammar/polygon.js';
import { pointAt, project, slice } from './loops.js';
import { smoothRoad } from './smooth.js';

const STEP = 10; // m
/** roads whose directions are this near each other (the cosine) run beside one another rather than meet: about 25° */
const ALONG = 0.9;
/** m along a border for each it was off it, moving onto it */
const EASE = 4;

export const lengthOf = (l: Point2[]) => l.slice(1).reduce((t, q, i) => t + Math.hypot(q[0] - l[i][0], q[1] - l[i][1]), 0);
export const unitAt = (l: Point2[], t: number): Point2 => { const a = pointAt(l, Math.max(0, t - 2)), b = pointAt(l, t + 2), d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

/** The stretches of a road, m along it, that lie beside any of the others: within `near` of it and the same way, for `least` or more.
 *  (One that carries on from its end doesn't.) */
export function stretchesBeside(line: Point2[], others: Point2[][], near: number, least: number): [from: number, to: number][] {
  const L = lengthOf(line), b = bounds([[line]]);
  const by = others.flatMap(o => { const c = bounds([[o]]); return c.minX > b.maxX + near || c.maxX < b.minX - near || c.minZ > b.maxZ + near || c.maxZ < b.minZ - near ? [] : [{ o, c, L: lengthOf(o) }]; });
  if (!by.length) return [];
  const out: [number, number][] = [];
  for (let t = STEP / 2; t < L; t += STEP) {
    const p = pointAt(line, t);
    let on = false;
    for (const { o, c, L: M } of by) {
      if (p[0] < c.minX - near || p[0] > c.maxX + near || p[1] < c.minZ - near || p[1] > c.maxZ + near) continue;
      const { at, d } = project(o, p);
      if (d >= near || at < 1 || at > M - 1) continue;
      const u = unitAt(line, t), v = unitAt(o, at);
      if (Math.abs(u[0] * v[0] + u[1] * v[1]) >= ALONG) { on = true; break; }
    }
    if (!on) continue;
    const last = out.at(-1), from = t - STEP / 2, to = Math.min(L, t + STEP / 2);
    if (last && from - last[1] <= 3 * STEP) last[1] = to; else out.push([from, to]);
  }
  return out.filter(([from, to]) => to - from >= least);
}

export interface Turn { /** the angle roads meet at, and the radius a road curves with */ angle: number; radius: number }

/** A road up to where it comes beside another, turned to meet it at an angle: `apart` from it when it turns. One that never
 *  gets that far off, where that will do (`short`), goes straight across from where it starts, or is nothing if it starts on the other. */
export function meeting(line: Point2[], until: number, others: Point2[][], apart: number, { angle, radius }: Turn, short: boolean): Point2[] | null {
  const nearest = (p: Point2) => others.map(o => ({ o, ...project(o, p) })).reduce((a, b) => (b.d < a.d ? b : a));
  const { o } = nearest(pointAt(line, until));
  // back to where it's far enough off to turn
  let t = until;
  while (t > 0 && project(o, pointAt(line, t)).d < apart) t -= STEP;
  if (t <= 0 && !short) return null;
  if (t <= 0) t = 0;
  const p = pointAt(line, t), { at, d } = project(o, p), u = unitAt(line, t), v = unitAt(o, at), M = lengthOf(o);
  const onto = pointAt(o, Math.max(0, Math.min(M, at + Math.sign(u[0] * v[0] + u[1] * v[1]) * (d / Math.tan(angle)))));
  if (t === 0) return d < STEP ? [] : [p, onto];
  // (what's left is smooth already: only the turn is rounded)
  const lead = Math.max(0, t - radius), turn = smoothRoad([pointAt(line, lead), p, onto], radius, 0);
  return lead > 0 ? [...slice(line, 0, lead).slice(0, -1), ...turn] : turn;
}

/** What's left of a road that lies beside others from `from` to `to`: what comes before, and after, each meeting them. Null
 *  where there's no room to turn. */
export function without(line: Point2[], [from, to]: [number, number], others: Point2[][], apart: number, turn: Turn, short = false): Point2[][] | null {
  const L = lengthOf(line), out: Point2[][] = [];
  if (from > STEP) { const m = meeting(line, from, others, apart, turn, short); if (!m) return null; if (m.length) out.push(m); }
  if (to < L - STEP) { const m = meeting([...line].reverse(), L - to, others, apart, turn, short); if (!m) return null; if (m.length) out.push(m.reverse()); }
  return out;
}

/** A road laid onto the borders it follows: where it runs beside one it lies on it, so both sides face the road and there's no
 *  strip between them that nothing fits. It eases on and off over a few times how far off it was; its ends stay. Its corners are still to be rounded. */
export function ontoBorders(line: Point2[], borders: Point2[][], near: number, least: number): Point2[] {
  let out = line;
  for (const border of borders) for (const [from, to] of stretchesBeside(out, [border], near, least).reverse()) {
    const a = project(border, pointAt(out, from)), b = project(border, pointAt(out, to)), way = Math.sign(b.at - a.at);
    const on = a.at + way * EASE * a.d, off = b.at - way * EASE * b.d;
    if ((off - on) * way < least / 2) continue;
    const L = lengthOf(out), stretch = way > 0 ? slice(border, on, off) : slice(border, off, on).reverse();
    out = [...slice(out, 0, from), ...stretch, ...slice(out, to, L)].filter((p, i, all) => !i || Math.hypot(p[0] - all[i - 1][0], p[1] - all[i - 1][1]) > 1);
  }
  return out;
}
