// Roofs that slope: their measures and how each form is drawn, over walls whose faces stand in from an
// outline (`WingPlan`). A roof's height at any point depends only on how far it is from the eaves, at one
// pitch all round, so two wings' roofs meet level along a line at 45° from their corner
// (docs/superpowers/specs/2026-12-30-wings-design.md). Pure.

import { at, mid } from './footprint.js';
import { fbox, frame, type ModelBuilder } from './mesh.js';
import { setback } from './shape.js';
import type { Style } from './house.js';
import type { P2, V3, WingPlan } from './types.js';

/** roof thickness (a gable's slabs; a hip's or mansard's fascia) */
export const SLAB = 0.18;
export const HIP_MAX = 40;
export const MANSARD = { lower: [55, 80], break: [1.6, 3.4], upper: [10, 35] } as const;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dist = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const rad = (deg: number) => (deg * Math.PI) / 180;
export const deg = (r: number) => (r * 180) / Math.PI;

/** A polygon moved in by a depth per side. */
export const faces = (poly: P2[], ins: number | number[]) => setback({ poly, low: 0, high: 1, sides: poly.map(() => ({ facing: 'inside' as const, distance: 0, entrances: [] })) }, ins).core.poly;
/** The corners turned so side 0 runs along the ridge (`across`: side 1 does). */
export const turned = (q: P2[], ridge: string) => [0, 1, 2, 3].map(k => q[((ridge === 'across' ? 1 : 0) + k) % 4]);
export const halfSpan = (q: P2[], ridge: string) => { const c = turned(q, ridge); return dist(mid(c[0], c[1]), mid(c[2], c[3])) / 2; };

/** The gable's layout over the walls' faces `W`. The eaves line sits at the top of the walls; the
 *  walls rise a little above it (a knee) so the roof's underside meets them. */
export function layout(W: P2[], ridge: string, pitchDeg: number, o: number, low: number) {
  const c = turned(W, ridge), pitch = rad(pitchDeg), half = halfSpan(W, ridge);
  const knee = o * Math.tan(pitch), plate = low + knee, Hr = plate + half * Math.tan(pitch);
  return { c, pitch, plate, Hr, top: Hr + SLAB / Math.cos(pitch) + 0.04 };
}

/** The steepest pitch (degrees) whose top stays within `room` above the walls, by bisection. */
export function steepest(rise: (pitchDeg: number) => number, room: number): number {
  let lo = 0, hi = 89;
  if (rise(hi) <= room) return hi;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (rise(m) <= room) lo = m; else hi = m; }
  return lo;
}

/** A hipped roof over a quad from height y: corners turned so side 0 is along the ridge, and the
 *  ridge's ends (one apex when it's no longer than it is wide). Every slope is at `pitch`. */
export function hipped(E: P2[], ridge: string, pitchDeg: number, y: number) {
  const c = turned(E, ridge), half = halfSpan(E, ridge), m3 = mid(c[3], c[0]), m1 = mid(c[1], c[2]), L = dist(m3, m1);
  const H = y + half * Math.tan(rad(pitchDeg)), apex = L <= 2 * half + 1e-3;
  const along = (p: P2, k: number): V3 => [p[0] + ((m1[0] - m3[0]) / L) * k, H, p[1] + ((m1[1] - m3[1]) / L) * k];
  const R3 = apex ? at(mid(m3, m1), H) : along(m3, half), R1 = apex ? R3 : along(m1, -half);
  return { c, R1, R3, H, apex };
}

/** The faces of a hipped roof's slopes, from its eaves ring at height y. */
export function hipFaces(h: ReturnType<typeof hipped>, y: number): V3[][] {
  const t = h.c.map(p => at(p, y)), { R1, R3 } = h;
  return h.apex
    ? [[t[0], t[1], R3], [t[1], t[2], R3], [t[2], t[3], R3], [t[3], t[0], R3]]
    : [[t[0], t[1], R1, R3], [t[1], t[2], R1], [t[2], t[3], R3, R1], [t[3], t[0], R3]];
}

/** The eaves outline of a hip or mansard roof: the walls' faces out by each side's overhang. */
export const eavesOf = (poly: P2[], wallLine: number[], oh: number[]) => faces(poly, wallLine.map((w, i) => w - oh[i]));
export const least = (E: P2[]) => Math.min(dist(mid(E[0], E[1]), mid(E[2], E[3])), dist(mid(E[1], E[2]), mid(E[3], E[0]))) / 2;

/** The highest a mansard's break may be at a lower pitch, leaving room above it in `room` for the
 *  upper roof at its least pitch (and an upper roof at all on a narrow house). */
export function highestBreak(E: P2[], ridge: string, lowerDeg: number, room: number): number {
  const reach = (b: number) => b / Math.tan(rad(lowerDeg));
  const fitsAt = (b: number) => b <= 0.7 * least(E) * Math.tan(rad(lowerDeg)) && SLAB + b + halfSpan(faces(E, reach(b)), ridge) * Math.tan(rad(MANSARD.upper[0])) <= room;
  let lo = 0, hi: number = MANSARD.break[1];
  if (fitsAt(hi)) return hi;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (fitsAt(m)) lo = m; else hi = m; }
  return lo;
}

/** The least height each roof form needs over the walls, at the style's least pitch. */
export function roofNeeds(form: string, poly: P2[], wallLine: number[], oh: number[], ridge: string, style: Style): number {
  const o = Math.max(...oh);
  if (form === 'gable') return layout(faces(poly, wallLine), ridge, style.pitch[0], o, 0).top;
  const E = eavesOf(poly, wallLine, oh);
  if (form === 'hip') return SLAB + halfSpan(E, ridge) * Math.tan(rad(style.pitch[0]));
  const b = MANSARD.break[0], B = faces(E, b / Math.tan(rad(MANSARD.lower[1])));
  return b <= 0.7 * least(E) * Math.tan(rad(MANSARD.lower[1])) ? SLAB + b + halfSpan(B, ridge) * Math.tan(rad(MANSARD.upper[0])) : Infinity;
}

/** The most height each roof form can take up over the walls, at the style's steepest. */
export function roofReaches(form: string, poly: P2[], wallLine: number[], oh: number[], ridge: string, style: Style): number {
  if (form === 'gable') return layout(faces(poly, wallLine), ridge, style.pitch[1], Math.max(...oh), 0).top;
  const E = eavesOf(poly, wallLine, oh);
  if (form === 'hip') return SLAB + halfSpan(E, ridge) * Math.tan(rad(Math.min(style.pitch[1], HIP_MAX)));
  const lower = MANSARD.lower[1], b = highestBreak(E, ridge, lower, Infinity), B = faces(E, b / Math.tan(rad(lower)));
  return SLAB + b + halfSpan(B, ridge) * Math.tan(rad(MANSARD.upper[1]));
}

/** What a roof's forms decide: how steep it is, and a mansard's break. */
export interface Slopes { form: string; pitch: number; lower: number; rise: number; upper: number }

/** How high a roof reaches over the walls. */
export function roofTop({ poly, line, over, ridge }: { poly: P2[]; line: number[]; over: number[]; ridge: string }, s: Slopes): number {
  if (s.form === 'gable') return layout(faces(poly, line), ridge, s.pitch, Math.max(...over), 0).top;
  const E = eavesOf(poly, line, over);
  if (s.form === 'hip') return SLAB + halfSpan(E, ridge) * Math.tan(rad(s.pitch));
  return SLAB + s.rise + halfSpan(faces(E, s.rise / Math.tan(rad(s.lower))), ridge) * Math.tan(rad(s.upper));
}

/** Draws a sloped roof from the top of the walls up: over a wing's outline, or one carried on past where it meets another. */
export function drawRoof(m: ModelBuilder, w: WingPlan, slopes: Slopes, wall: number, roof: number) {
  if (slopes.form === 'gable') gable(m, w, slopes.pitch, wall, roof);
  else if (slopes.form === 'hip') hip(m, w, slopes.pitch, roof);
  else mansard(m, w, slopes, roof);
}

// The roof's forms. Walls rising to the gable ends, the roof planes, and slabs out over the eaves: within the roof
// space, which reaches to the footprint; above the ridge it's left void.
function gable(m: ModelBuilder, { poly, line, over: oh, ridge, top: low }: WingPlan, pitchDeg: number, wall: number, roof: number) {
  const W = faces(poly, line), o = Math.max(...oh), e = ridge === 'across' ? 1 : 0;
  const { c, pitch, plate, Hr } = layout(W, ridge, pitchDeg, o, low);
  const M1 = at(mid(c[1], c[2]), Hr), M3 = at(mid(c[3], c[0]), Hr);
  const g = c.map(p => at(p, low)), t = c.map(p => at(p, plate));
  // With no overhang there's no knee: the gable ends rise straight from the body.
  m.shell(plate - low > 1e-6
    ? [g, [g[0], g[1], t[1], t[0]], [g[1], g[2], t[2], M1, t[1]], [g[2], g[3], t[3], t[2]], [g[3], g[0], t[0], M3, t[3]], [t[0], t[1], M1, M3], [t[2], t[3], M3, M1]]
    : [t, [t[1], t[2], M1], [t[3], t[0], M3], [t[0], t[1], M1, M3], [t[2], t[3], M3, M1]],
  plate - low > 1e-6 ? [wall, wall, wall, wall, wall, roof, roof] : [wall, wall, wall, roof, roof]);
  // Slabs out past the walls by each side's overhang: at the eaves (down to the body's top)
  // and the gable ends. Corners in the same order along the ridge for both slopes (A and D at
  // the M3 end), or the overhang pulls one slope's gable ends inwards.
  const r = norm(sub(M1, M3)), o3 = oh[(e + 3) % 4], o1 = oh[(e + 1) % 4];
  const slab = (A: V3, B: V3, C: V3, D: V3, o: number) => {
    const out = (p: V3, q: V3) => { const v = sub(p, q), h = Math.hypot(v[0], v[2]); return add(p, v, o / h); };
    const bottom = [add(out(A, D), r, -o3), add(out(B, C), r, o1), add(C, r, o1), add(D, r, -o3)];
    let n = norm(cross(sub(B, A), sub(D, A)));
    if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
    m.hexa(bottom, bottom.map(p => add(p, n, SLAB)), roof);
  };
  // An eave with no overhang (over a party wall) starts at the walls' top.
  slab(t[0], t[1], M1, M3, oh[e]);
  slab(t[3], t[2], M1, M3, oh[(e + 2) % 4]);
  // A ridge cap closes the notch where the slabs meet.
  const R0 = add(M3, r, -o3), ridgeLen = Math.hypot(M1[0] - M3[0], M1[2] - M3[2]) + o3 + o1;
  const capW = SLAB * Math.sin(pitch) + 0.05;
  fbox(m, frame(R0, r), 0, ridgeLen, Hr - 0.05, Hr + SLAB / Math.cos(pitch) + 0.04, -capW, capW, roof);
}

// One closed solid out to the eaves: a soffit, a fascia SLAB deep, and four slopes at one
// pitch meeting in a ridge (or an apex).
function hip(m: ModelBuilder, { poly, line, over, ridge, top }: WingPlan, pitch: number, roof: number) {
  const y = top + SLAB, h = hipped(eavesOf(poly, line, over), ridge, pitch, y);
  m.shell([...fascia(h.c, top, y), ...hipFaces(h, y)], roof);
}

// The same, with steep lower slopes up to the break, and a shallow hip above.
function mansard(m: ModelBuilder, { poly, line, over, ridge, top }: WingPlan, { lower, rise, upper }: Slopes, roof: number) {
  const E = eavesOf(poly, line, over), y = top + SLAB, B = faces(E, rise / Math.tan(rad(lower)));
  const h = hipped(B, ridge, upper, y + rise);
  // the eaves in the same rotation as the upper hip's corners
  const c = turned(E, ridge), ce = c.map(p => at(p, y)), b = h.c.map(p => at(p, y + rise));
  const lowerFaces = ce.map((p, i) => [p, ce[(i + 1) % 4], b[(i + 1) % 4], b[i]]);
  m.shell([...fascia(c, top, y), ...lowerFaces, ...hipFaces(h, y + rise)], roof);
}

/** A roof's soffit (its underside, at y0) and its fascia up to y1, round the eaves `c`. */
function fascia(c: P2[], y0: number, y1: number): V3[][] {
  const g = c.map(p => at(p, y0)), t = c.map(p => at(p, y1));
  return [g, ...g.map((p, i) => [p, g[(i + 1) % g.length], t[(i + 1) % t.length], t[i]])];
}

