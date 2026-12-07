// lot: lot layout as levels (2026-12-06-lot-layout-design.md). A lot is divided into the main
// building's footprint (a compound for L and T plans), a garage, fences along lot lines, and ground
// pieces (yards, a drive, a path), each building handed its context: what each side faces beyond the
// yards, how far, and the entrances where the path and drive meet it. A choice level: a house lot, or
// `empty`, the fallback that always works. Buildings are massing boxes until houses take wings
// (phase 3). Pure.

import { group, openSpans } from './compound.js';
import { checkConvexFootprint } from './footprint.js';
import { area, clip, inset, isEmpty, sideAxes, splitHeight } from './shape.js';
import type { ChoiceLevel, EntranceKind, Level, P2, Rule, RuleKit, Shape, Side, Start } from './types.js';

/** The level the main building and the garage are handed to: boxes until houses take wings. */
const BUILDING = 'massing';
const FENCE = 0.6, BARRIER_HEIGHT = 2.2;
const DRIVE = 3.6, PATH = 1.2, DOOR = 1.0, GARAGE_DOOR = 2.6;
const GARAGE = { depth: 6.5, height: 3.2, gap: 1 };
const HOUSE = { min: 6, max: 20, deep: [8, 14] as const };
const BACK_MIN = 3, STEM_MIN = 4.5, NOTCH_MIN = 2.5, BAR_MIN = 6;
const RANK: Record<string, number> = { 'street-A': 3, 'street-C': 2, 'street-L': 1 };

const dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];
const neg = (a: P2): P2 => [-a[0], -a[1]];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const down = (x: number) => Math.floor(x * 10 + 1e-9) / 10;

export const lotStart: Start = {
  level: 'lot',
  title: 'Lot',
  category: 'lot',
  // a suburban lot: its front along side 0
  sample: { width: 24, depth: 40, height: 12 },
  ranges: { width: [12, 100], depth: [25, 140], height: [6, 20] },
  check: checkConvexFootprint,
};

/** The side of a shape whose outward normal is nearest `n`. */
function toward(s: Shape, n: P2): number {
  let best = -1, bestDot = -Infinity;
  for (let i = 0; i < s.poly.length; i++) {
    const x = sideAxes(s.poly, i);
    if (x.L > 1e-6 && dot(x.n, n) > bestDot) { best = i; bestDot = dot(x.n, n); }
  }
  return best;
}

/** Where the line p·n = v crosses a convex polygon: its range along d, or null. */
function chord(poly: P2[], d: P2, n: P2, v: number): [number, number] | null {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = dot(a, n) - v, fb = dot(b, n) - v;
    if (Math.abs(fa) < 1e-9) { lo = Math.min(lo, dot(a, d)); hi = Math.max(hi, dot(a, d)); }
    if (fa * fb < 0) { const t = fa / (fa - fb), x: P2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; lo = Math.min(lo, dot(x, d)); hi = Math.max(hi, dot(x, d)); }
  }
  return lo <= hi ? [lo, hi] : null;
}

/** The lot side a ray from p along n leaves the lot by, and how far it goes. */
function beyond(lot: Shape, p: P2, n: P2): { side: Side; t: number } {
  let best = { side: lot.sides[0], t: Infinity };
  for (let i = 0; i < lot.poly.length; i++) {
    const a = lot.poly[i], b = lot.poly[(i + 1) % lot.poly.length], e: P2 = [b[0] - a[0], b[1] - a[1]];
    const den = n[0] * e[1] - n[1] * e[0];
    if (Math.abs(den) < 1e-12) continue;
    const w: P2 = [a[0] - p[0], a[1] - p[1]];
    const t = (w[0] * e[1] - w[1] * e[0]) / den, s = (w[0] * n[1] - w[1] * n[0]) / den;
    if (t > -1e-6 && s > -1e-9 && s < 1 + 1e-9 && t < best.t) best = { side: lot.sides[i], t: Math.max(0, t) };
  }
  return best;
}

/** A piece cut out of the lot as a building's: its cut sides face out again (what they face is
 *  worked out by `faced`, after `group` marks where its parts meet). */
const fresh = (p: Shape): Shape => ({ ...p, sides: p.sides.map((): Side => ({ facing: 'open', distance: 0, entrances: [] })) });

/** A building's sides facing what lies beyond the lot's own ground: each side that isn't against
 *  another part looks out from the middle of its longest open stretch to the lot line. */
function faced(b: Shape, lot: Shape): Shape {
  const one = (p: Shape): Shape => ({
    ...p,
    sides: p.sides.map((x, i): Side => {
      if (x.facing === 'inside') return x;
      const { a, d, n } = sideAxes(p.poly, i), span = openSpans(p, i)[0], u = span ? (span.left + span.right) / 2 : 0;
      const r = beyond(lot, [a[0] + d[0] * u, a[1] + d[1] * u], n);
      return { ...x, facing: r.side.facing === 'inside' ? 'open' : r.side.facing, distance: r.t, entrances: [] };
    }),
  });
  return b.parts ? { ...b, parts: b.parts.map(one) } : one(b);
}

/** An entrance on whichever side of a building faces `n` and passes through p, centered there
 *  (kept within the side's open stretch). */
function withDoor(b: Shape, p: P2, n: P2, width: number, kind: EntranceKind, main: boolean): Shape {
  let done = false;
  const one = (part: Shape): Shape => ({
    ...part,
    sides: part.sides.map((x, i) => {
      if (done || x.facing === 'inside') return x;
      const { a, d, n: out } = sideAxes(part.poly, i), w: P2 = [p[0] - a[0], p[1] - a[1]];
      if (dot(out, n) < 0.999 || Math.abs(dot(w, out)) > 1e-4) return x;
      const span = openSpans(part, i).find(s => dot(w, d) > s.left - 1e-6 && dot(w, d) < s.right + 1e-6);
      if (!span || span.right - span.left < width + 0.2) return x;
      const left = clamp(dot(w, d) - width / 2, span.left + 0.1, span.right - 0.1 - width);
      done = true;
      return { ...x, entrances: [...x.entrances, { left, right: left + width, low: 0, high: kind === 'vehicle' ? 2.4 : 2.2, kind, main }].sort((e, f) => e.left - f.left) };
    }),
  });
  return b.parts ? { ...b, parts: b.parts.map(one) } : one(b);
}

/** A fence strip along a lot line, its slanted ends trimmed off square (the barrier level wants
 *  near-square ends): the barrier, and the ends as yard. */
function fence(k: RuleKit, strip: Shape, n: P2) {
  if (isEmpty(strip)) return;
  const i = toward(strip, n), { d } = sideAxes(strip.poly, i), us = strip.poly.map(p => dot(p, d)).sort((x, y) => x - y);
  const lo = us[1], hi = us[us.length - 2];
  const mid = clip(clip(strip, neg(d), -lo), d, hi);
  if (strip.poly.length !== 4 || mid.poly.length !== 4 || hi - lo < 3 * FENCE + 0.5) { k.add('yard', strip); return; }
  k.add('yard', clip(strip, d, lo));
  k.add('yard', clip(strip, neg(d), -hi));
  const [low, high] = splitHeight(mid, [k.plinth + BARRIER_HEIGHT, '1r']);
  k.add('barrier', low);
  k.add('void', high);
}

/** A single-family house lot: fences, then bands across the lot (side yards, the house's band, the
 *  drive's band), each cut by depth from the front line. */
const houseLot: Rule = (s, k) => {
  // The front: a street side, the highest category first, then the longest.
  const streets = s.sides.map((x, i) => ({ i, r: RANK[x.facing] ?? 0, L: sideAxes(s.poly, i).L })).filter(x => x.r > 0)
    .sort((a, b) => b.r - a.r || b.L - a.L);
  if (!streets.length) k.refuse('no street to face');
  const f = Number(k.decide('lot.front', { values: streets.map((x, j) => ({ value: x.i, weight: j === 0 ? 8 : 1 })) }));
  const { a, d, n } = sideAxes(s.poly, f), vf = dot(a, n);
  /** depth behind the front line */
  const depthOf = (p: P2) => vf - dot(p, n);
  const D = Math.max(...s.poly.map(depthOf));
  // Width: what the lot holds all the way from the front to its middle.
  const c0 = chord(s.poly, d, n, vf - 0.5), c1 = chord(s.poly, d, n, vf - D * 0.5);
  if (!c0 || !c1) return k.refuse('no width to build on');
  const U0 = Math.max(c0[0], c1[0]), U1 = Math.min(c0[1], c1[1]), W = U1 - U0;

  const sbMax = down(Math.min(30, 0.35 * D, D - HOUSE.min - BACK_MIN));
  if (sbMax < 2) k.refuse(`too shallow for a house (${D.toFixed(1)} m deep)`);
  const sbMin = Math.min(3, sbMax);
  const setback = Number(k.decide('lot.setback', { min: sbMin, max: sbMax, step: 0.5, fallback: clamp(sbMin + Math.round((0.18 * D - sbMin) * 2) / 2, sbMin, sbMax) }));

  const syMax = down(Math.min(4, (W - HOUSE.min) / 2));
  if (syMax < 0.9) k.refuse(`too narrow for a house (${W.toFixed(1)} m wide)`);
  const syMin = Math.min(1.2, syMax);
  const side = Number(k.decide('lot.side-yard', { min: syMin, max: syMax, step: 0.1, fallback: clamp(1.8, syMin, syMax) }));

  const room = W - 2 * side;
  const drive = String(k.decide('lot.drive', { values: room - DRIVE >= HOUSE.min
    ? [{ value: 'left', weight: 1 }, { value: 'right', weight: 1 }, { value: 'none', weight: 0.3 }]
    : [{ value: 'none' }] }));
  const band = room - (drive === 'none' ? 0 : DRIVE), wide = Math.min(band, HOUSE.max), extra = band - wide;
  const deep = Math.min(clamp(0.8 * wide, ...HOUSE.deep), D - setback - BACK_MIN);

  const plans = [{ value: 'rectangle', weight: 3 }];
  if (deep >= 3 + BAR_MIN && wide >= STEM_MIN + NOTCH_MIN) plans.push({ value: 'L', weight: 1 });
  if (deep >= 3 + BAR_MIN && wide >= STEM_MIN + 2 * NOTCH_MIN) plans.push({ value: 'T', weight: 1 });
  const plan = String(k.decide('lot.plan', { values: plans }));
  const ahead = plan === 'rectangle' ? 0 : clamp(0.4 * deep, 3, deep - BAR_MIN);

  const cap = s.high;
  const height = Number(k.decide('lot.height', { min: Math.min(5, cap), max: down(Math.min(10, cap)), step: 0.5, fallback: clamp(7.5, Math.min(5, cap), Math.min(10, cap)) }));

  // Bands across, from the left (seen from the street: low u); spare width widens the side yard
  // away from the drive.
  const widths: [string, number][] = drive === 'left' ? [['yard', side], ['drive', DRIVE], ['house', wide], ['yard', side + extra]]
    : drive === 'right' ? [['yard', side + extra], ['house', wide], ['drive', DRIVE], ['yard', side]]
    : [['yard', side + extra / 2], ['house', wide], ['yard', side + extra / 2]];
  const cuts: number[] = [];
  widths.slice(0, -1).reduce((u, [, w]) => { cuts.push(u + w); return u + w; }, U0);
  const at = (what: string) => { const j = widths.findIndex(([x]) => x === what); return [j ? cuts[j - 1] : -Infinity, j < cuts.length ? cuts[j] : Infinity] as const; };
  const byU = (x: Shape, lo: number, hi: number) => { let y = x; if (lo > -Infinity) y = clip(y, neg(d), -lo); if (hi < Infinity) y = clip(y, d, hi); return y; };
  const byDepth = (x: Shape, t0: number, t1: number) => { let y = x; if (t0 > 0) y = clip(y, n, vf - t0); if (t1 < Infinity) y = clip(y, neg(n), -(vf - t1)); return y; };

  // The garage, where the drive leads.
  const garages = [{ value: 'none', weight: 0.5 }];
  if (drive !== 'none') {
    garages.unshift({ value: 'house', weight: 1 });
    const [g0, g1] = at('drive'), g = setback + deep + GARAGE.gap, box = byDepth(byU(s, g0, g1), g, g + GARAGE.depth);
    if (!isEmpty(box) && Math.abs(area(box.poly) - DRIVE * GARAGE.depth) < 0.05 * DRIVE * GARAGE.depth && D - g - GARAGE.depth >= 1) garages.push({ value: 'detached', weight: 1 });
  }
  const garage = String(k.decide('lot.garage', { values: garages }));

  // Fences along lot lines that aren't streets: the back, and the sides.
  const lines = s.sides.map((x, i) => ({ i, x, along: dot(sideAxes(s.poly, i).n, n) })).filter(l => !(l.x.facing in RANK) && sideAxes(s.poly, l.i).L > 1);
  const back = lines.filter(l => l.along < -0.5), sides = lines.filter(l => Math.abs(l.along) <= 0.5);
  const fences = [{ value: 'none' }, ...(back.length ? [{ value: 'back' }] : []), ...(back.length && sides.length ? [{ value: 'back-and-sides' }] : [])];
  const fenced = String(k.decide('lot.fence', { values: fences }));

  let rest = s;
  for (const l of fenced === 'none' ? [] : fenced === 'back' ? back : [...back, ...sides]) {
    const out = sideAxes(s.poly, l.i).n, j = toward(rest, out);
    if (j < 0) continue;
    const { front: strip, back: inner } = inset(rest, j, FENCE);
    fence(k, strip, out);
    rest = inner;
  }

  // The house's band: front yard (with the path), the house, the back yard.
  const [h0, h1] = at('house');
  const B = byU(rest, h0, h1);
  const doorU = plan === 'L' ? (drive === 'left' ? h1 - stemWidth(plan, wide) / 2 : h0 + stemWidth(plan, wide) / 2) : (h0 + h1) / 2;
  const front = byDepth(B, 0, setback);
  k.add('yard', byU(front, -Infinity, doorU - PATH / 2));
  k.add('path', byU(front, doorU - PATH / 2, doorU + PATH / 2));
  k.add('yard', byU(front, doorU + PATH / 2, Infinity));
  k.add('yard', byDepth(B, setback + deep, Infinity));
  const parts: Shape[] = [];
  if (plan === 'rectangle') parts.push(byDepth(B, setback, setback + deep));
  else {
    const ahead0 = byDepth(B, setback, setback + ahead), sw = stemWidth(plan, wide);
    parts.push(byDepth(B, setback + ahead, setback + deep));
    const [s0, s1] = plan === 'T' ? [doorU - sw / 2, doorU + sw / 2] : drive === 'left' ? [h1 - sw, h1] : [h0, h0 + sw];
    parts.push(byU(ahead0, s0, s1));
    k.add('yard', byU(ahead0, -Infinity, s0));
    k.add('yard', byU(ahead0, s1, Infinity));
  }

  // The drive's band: the drive, then the garage it leads to.
  let toHouse: P2 | null = null;
  if (drive !== 'none') {
    const [g0, g1] = at('drive'), V = byU(rest, g0, g1), mid = (g0 + g1) / 2;
    if (garage === 'house') {
      k.add('drive', byDepth(V, 0, setback + ahead));
      parts.push(byDepth(V, setback + ahead, setback + deep));
      k.add('yard', byDepth(V, setback + deep, Infinity));
      toHouse = [d[0] * mid + n[0] * (vf - setback - ahead), d[1] * mid + n[1] * (vf - setback - ahead)];
    } else if (garage === 'detached') {
      const g = setback + deep + GARAGE.gap;
      k.add('drive', byDepth(V, 0, g));
      let box = faced(fresh(byDepth(V, g, g + GARAGE.depth)), s);
      box = withDoor(box, [d[0] * mid + n[0] * (vf - g), d[1] * mid + n[1] * (vf - g)], n, GARAGE_DOOR, 'vehicle', false);
      const [low, high] = splitHeight(box, [k.plinth + GARAGE.height, '1r']);
      k.add(BUILDING, low);
      k.add('void', high);
      k.add('yard', byDepth(V, g + GARAGE.depth, Infinity));
    } else {
      const t = setback + deep * 0.6;
      k.add('drive', byDepth(V, 0, t));
      k.add('yard', byDepth(V, t, Infinity));
    }
  }

  // Side yards.
  for (const [j, [what]] of widths.entries()) if (what === 'yard') {
    const lo = j ? cuts[j - 1] : -Infinity, hi = j < cuts.length ? cuts[j] : Infinity;
    k.add('yard', byU(rest, lo, hi));
  }

  // The house: one piece of its parts, facing what lies beyond the yards, with its doors.
  let house = faced(group(parts.filter(p => !isEmpty(p)).map(fresh)), s);
  house = withDoor(house, [d[0] * doorU + n[0] * (vf - setback), d[1] * doorU + n[1] * (vf - setback)], n, DOOR, 'pedestrian', true);
  if (toHouse) house = withDoor(house, toHouse, n, GARAGE_DOOR, 'vehicle', false);
  const [low, high] = splitHeight(house, [k.plinth + height, '1r']);
  k.add(BUILDING, low);
  k.add('void', high);
};

/** How wide the stem of an L or a T is. */
function stemWidth(plan: string, wide: number) {
  return plan === 'T' ? clamp(0.4 * wide, STEM_MIN, wide - 2 * NOTCH_MIN) : clamp(0.5 * wide, STEM_MIN, wide - NOTCH_MIN);
}

const lot: ChoiceLevel = {
  // A house lot; empty comes last, the fallback that always works (the city's vacant lots mandate it).
  choose: () => ({ values: [{ value: 'house', weight: 1 }, { value: 'empty', weight: 0 }] }),
  forms: {
    house: houseLot,
    empty: (s, k) => k.add('yard', s),
  },
};

/** Ground pieces draw nothing into the model: the city paints them, the bench tints its ground. */
const ground: Rule = () => {};

export const GROUND_LEVELS = ['yard', 'drive', 'path'] as const;
export type GroundLevel = typeof GROUND_LEVELS[number];

/** A derivation's ground pieces, for painting: each yard, drive and path outline. */
export function groundOf(tree: { rule: string; shape: Shape; children: unknown[] }): { level: GroundLevel; poly: P2[] }[] {
  const out: { level: GroundLevel; poly: P2[] }[] = [];
  const visit = (n: { rule: string; shape: Shape; children: unknown[] }) => {
    if ((GROUND_LEVELS as readonly string[]).includes(n.rule)) for (const p of n.shape.parts ?? [n.shape]) out.push({ level: n.rule as GroundLevel, poly: p.poly });
    for (const c of n.children) visit(c as typeof n);
  };
  visit(tree);
  return out;
}

export const lotLevels: Record<string, Level> = { lot, yard: ground, drive: ground, path: ground };
