// house: stories of walls under a roof, as levels of design decisions
// (docs/superpowers/specs/2026-12-06-levels-design.md). It's given its top-level context (the
// footprint, sides and entrances, the volume's height, how far the ground falls) and divides that
// fixed volume. General decisions are made high and refined lower: the house decides a style and
// the overhang; the body (everything above the plinth) its stories and what all its walls share
// (`wall.color`, `wall.window-style`) and the ridge the roof needs; the roof its form, color and
// pitches. A decision's candidates come from the piece's context and what it inherited, the
// style's table among them. Every piece stays within the footprint and the height, eaves and steps
// included; a roof may leave its space partly void.

import { at, mid } from './footprint.js';
import { fbox, frame } from './mesh.js';
import { DOOR, FOUNDATION, GLASS, TRIM } from './palette.js';
import { openSpans } from './compound.js';
import { inset, outerSide, partsOf, prism, setback, shapeFrame, sideAxes, shell, splitAlong, splitHeight } from './shape.js';
import { choice, number } from './entries.js';
import { DECK, followsHeight, goesWith, PARAPET, spanOf, type SeesDeclared } from './stories.js';
import type { Candidates, Declared, Entry, Level, Opening, P2, RuleKit, Shape, Side, V3, WindowRow } from './types.js';

export const WALLS: Record<string, number> = {
  white: 0xece8df, cream: 0xe6d9b8, sage: 0xa9b59a, blue: 0x8fa3b3, red: 0xa65446, gray: 0x9a9c99,
  brown: 0x8a6a4f, adobe: 0xc9a27e, sand: 0xdcc7a0, terracotta: 0xb8664a,
  // the styles that aren't houses
  brick: 0x9e5740, 'dark-brick': 0x70402f, 'tan-brick': 0xb58c69, pink: 0xd8b6a7,
  concrete: 0xb4b2ac, 'dark-concrete': 0x868789, 'blue-glass': 0x41596a, 'green-glass': 0x4a625f,
};
export const ROOFS: Record<string, number> = {
  charcoal: 0x45474b, brown: 0x6e5444, slate: 0x56636d, red: 0x8e4637, green: 0x4f6450,
  tar: 0x4d4e51, gravel: 0x8c8983, pale: 0xd4d3ce,
};
const GARAGE = 0xdedcd6, SERVICE = 0x6b6f75;
const SLAB = 0.18; // roof thickness (a gable's slabs; a hip's or mansard's fascia)
// The widest span under the ridge: about the deepest a real gable house gets (the owner raised it
// from 16 m, 2026-12-05).
const MAX_SPAN = 24, MIN_SPAN = 3;
/** the layer in front of a wall's face that trims, glass and doors stand out into */
const AIR = 0.06;
const WALL = 0.2;
const RISE = 0.18, RUN = 0.28, MAX_STEPS = 4;
export { AIR };
const DOOR_MARGIN = 0.25;
const STORY: [number, number] = [2.6, 3.6];
const HIP_MAX = 40;
/** a flat roof's parapet's thickness */
const PARAPET_W = 0.25;
/** a storefront's bays and the piers between them */
const SHOP_BAY = 3.6, SHOP_PIER = 0.5;
const MANSARD = { lower: [55, 80], break: [1.6, 3.4], upper: [10, 35] } as const;

export type Weights = Record<string, number>;
/** A style: what it allows each decision below the building (the owner's example, 2026-12-06:
 *  "southwestern style" refined into a range of wall colors and of roof types). A house style
 *  divides through `house`; one with a flat roof (`flat`) through `stack`, by use. */
export interface Style { weight: number; walls: Weights; roofs: Weights; roofColors: Weights; windows: Weights; pitch: [number, number]; overhang: [number, number]; stories: number[]; flat?: boolean }
export const HOUSE_STYLES = ['colonial', 'craftsman', 'second-empire', 'southwestern'];
export const STYLES: Record<string, Style> = {
  colonial: { weight: 3, walls: { white: 3, cream: 2, blue: 1, gray: 1 }, roofs: { gable: 4, hip: 1 }, roofColors: { charcoal: 2, slate: 2 }, windows: { narrow: 3, wide: 1 }, pitch: [35, 45], overhang: [0.2, 0.4], stories: [2, 3] },
  craftsman: { weight: 3, walls: { sage: 2, brown: 1, cream: 1 }, roofs: { gable: 2, hip: 1 }, roofColors: { brown: 2, green: 1, charcoal: 1 }, windows: { wide: 2, narrow: 1 }, pitch: [25, 35], overhang: [0.5, 0.8], stories: [1, 2] },
  'second-empire': { weight: 1, walls: { gray: 1, cream: 1, red: 1 }, roofs: { mansard: 1 }, roofColors: { slate: 2, charcoal: 1 }, windows: { narrow: 1 }, pitch: [25, 35], overhang: [0.2, 0.4], stories: [2, 3] },
  // It really wants a flat roof with a parapet: a fourth form, after the MVP.
  southwestern: { weight: 2, walls: { adobe: 2, sand: 2, terracotta: 1 }, roofs: { hip: 3, gable: 1 }, roofColors: { red: 3, brown: 1 }, windows: { narrow: 1, wide: 1 }, pitch: [12, 20], overhang: [0.1, 0.3], stories: [1, 2] },
  // Buildings that aren't houses (2026-12-12-buildings-stage-design.md): stories by use under a flat
  // roof. Their weights by density and use are the building's (`building.ts`).
  brick: { weight: 1, flat: true, walls: { brick: 3, 'dark-brick': 2, 'tan-brick': 1 }, roofs: { flat: 1 }, roofColors: { tar: 2, gravel: 1 }, windows: { tall: 3, narrow: 1 }, pitch: [0, 0], overhang: [0, 0], stories: [] },
  stucco: { weight: 1, flat: true, walls: { white: 2, cream: 2, sand: 1, pink: 1 }, roofs: { flat: 1 }, roofColors: { pale: 2, gravel: 1 }, windows: { wide: 2, narrow: 1 }, pitch: [0, 0], overhang: [0, 0], stories: [] },
  concrete: { weight: 1, flat: true, walls: { concrete: 2, 'dark-concrete': 1, sand: 1 }, roofs: { flat: 1 }, roofColors: { gravel: 2, tar: 1 }, windows: { ribbon: 2, wide: 1 }, pitch: [0, 0], overhang: [0, 0], stories: [] },
  glass: { weight: 1, flat: true, walls: { 'blue-glass': 2, 'green-glass': 1, 'dark-concrete': 1 }, roofs: { flat: 1 }, roofColors: { gravel: 1, pale: 1 }, windows: { curtain: 1 }, pitch: [0, 0], overhang: [0, 0], stories: [] },
};
/** Window styles: the bay's width, the glass's, and the spacing along a wall; the glass 1.3 m tall
 *  from 0.9 m up, or from `sill` to `head` below the story's top. */
const WINDOWS: Record<string, { bay: number; glass: number; spacing: number; sill?: number; head?: number }> = {
  narrow: { bay: 1.5, glass: 1.1, spacing: 2.6 },
  wide: { bay: 2.1, glass: 1.7, spacing: 3.4 },
  tall: { bay: 1.5, glass: 1.1, spacing: 2.5, sill: 0.7, head: 0.5 },
  ribbon: { bay: 3, glass: 2.84, spacing: 3, sill: 0.9, head: 0.45 },
  curtain: { bay: 1.6, glass: 1.44, spacing: 1.6, sill: 0.12, head: 0.12 },
};

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dist = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
export const choices = (w: Weights, keep: (v: string) => boolean = () => true): Candidates =>
  ({ values: Object.entries(w).filter(([v]) => keep(v)).map(([value, weight]) => ({ value, weight })) });
export const range = (min: number, max: number, step: number, fallback?: number): Candidates => ({ min, max: Number(max.toFixed(6)), step, fallback });

/** Steps up to a ground-floor entrance, if the ground falls far enough to need them. */
const steps = (plinth: number) => (plinth > 0.05 ? Math.min(MAX_STEPS, Math.max(1, Math.ceil(plinth / RISE))) : 0);
const stepped = (e: Opening) => e.kind !== 'vehicle' && e.low < 0.05;
export const party = (s: { facing: string; distance: number }) => s.facing === 'neighbor' && s.distance < 0.01;
const hasParty = (sides: Side[]) => sides.some(party);

/** How far the walls' line stands in from each side of the footprint: room for the eaves (a
 *  gable's slabs reach past the overhang by their thickness; a hip's edge leaves that as void), or
 *  for steps where the side has a ground-floor entrance and the ground falls. Against a party wall
 *  (always a gable end) the house is built to the line. */
export function margins(sides: Side[], overhang: number, plinth: number): number[] {
  const eaves = Math.max(0, overhang + SLAB + 0.02 - AIR), n = steps(plinth);
  return sides.map(s => (party(s) ? 0 : Math.max(eaves, n && s.entrances.some(stepped) ? n * RUN : 0)));
}
/** The overhang over each side: none over a party wall. */
const overhangs = (sides: Side[], o: number) => sides.map(s => (party(s) ? 0 : o));

/** A polygon moved in by a depth per side. */
const faces = (poly: P2[], ins: number | number[]) => setback({ poly, low: 0, high: 1, sides: poly.map(() => ({ facing: 'inside' as const, distance: 0, entrances: [] })) }, ins).core.poly;
/** The corners turned so side 0 runs along the ridge (`across`: side 1 does). */
const turned = (q: P2[], ridge: string) => [0, 1, 2, 3].map(k => q[((ridge === 'across' ? 1 : 0) + k) % 4]);
const halfSpan = (q: P2[], ridge: string) => { const c = turned(q, ridge); return dist(mid(c[0], c[1]), mid(c[2], c[3])) / 2; };

/** The gable's layout over the walls' faces `W`. The eaves line sits at the top of the walls; the
 *  walls rise a little above it (a knee) so the roof's underside meets them. */
function layout(W: P2[], ridge: string, pitchDeg: number, o: number, low: number) {
  const c = turned(W, ridge), pitch = rad(pitchDeg), half = halfSpan(W, ridge);
  const knee = o * Math.tan(pitch), plate = low + knee, Hr = plate + half * Math.tan(pitch);
  return { c, pitch, plate, Hr, top: Hr + SLAB / Math.cos(pitch) + 0.04 };
}

/** The steepest pitch (degrees) whose top stays within `room` above the walls, by bisection. */
function steepest(rise: (pitchDeg: number) => number, room: number): number {
  let lo = 0, hi = 89;
  if (rise(hi) <= room) return hi;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (rise(m) <= room) lo = m; else hi = m; }
  return lo;
}

/** A hipped roof over a quad from height y: corners turned so side 0 is along the ridge, and the
 *  ridge's ends (one apex when it's no longer than it is wide). Every slope is at `pitch`. */
function hipped(E: P2[], ridge: string, pitchDeg: number, y: number) {
  const c = turned(E, ridge), half = halfSpan(E, ridge), m3 = mid(c[3], c[0]), m1 = mid(c[1], c[2]), L = dist(m3, m1);
  const H = y + half * Math.tan(rad(pitchDeg)), apex = L <= 2 * half + 1e-3;
  const along = (p: P2, k: number): V3 => [p[0] + ((m1[0] - m3[0]) / L) * k, H, p[1] + ((m1[1] - m3[1]) / L) * k];
  const R3 = apex ? at(mid(m3, m1), H) : along(m3, half), R1 = apex ? R3 : along(m1, -half);
  return { c, R1, R3, H, apex };
}

/** The faces of a hipped roof's slopes, from its eaves ring at height y. */
function hipFaces(h: ReturnType<typeof hipped>, y: number): V3[][] {
  const t = h.c.map(p => at(p, y)), { R1, R3 } = h;
  return h.apex
    ? [[t[0], t[1], R3], [t[1], t[2], R3], [t[2], t[3], R3], [t[3], t[0], R3]]
    : [[t[0], t[1], R1, R3], [t[1], t[2], R1], [t[2], t[3], R3, R1], [t[3], t[0], R3]];
}

/** The eaves outline of a hip or mansard roof: the walls' faces out by each side's overhang. */
const eavesOf = (poly: P2[], wallLine: number[], oh: number[]) => faces(poly, wallLine.map((w, i) => w - oh[i]));
const least = (E: P2[]) => Math.min(dist(mid(E[0], E[1]), mid(E[2], E[3])), dist(mid(E[1], E[2]), mid(E[3], E[0]))) / 2;

/** The highest a mansard's break may be at a lower pitch, leaving room above it in `room` for the
 *  upper roof at its least pitch (and an upper roof at all on a narrow house). */
function highestBreak(E: P2[], ridge: string, lowerDeg: number, room: number): number {
  const reach = (b: number) => b / Math.tan(rad(lowerDeg));
  const fitsAt = (b: number) => b <= 0.7 * least(E) * Math.tan(rad(lowerDeg)) && SLAB + b + halfSpan(faces(E, reach(b)), ridge) * Math.tan(rad(MANSARD.upper[0])) <= room;
  let lo = 0, hi: number = MANSARD.break[1];
  if (fitsAt(hi)) return hi;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (fitsAt(m)) lo = m; else hi = m; }
  return lo;
}

/** The least height each roof form needs over the walls, at the style's least pitch. */
function roofNeeds(form: string, poly: P2[], wallLine: number[], oh: number[], ridge: string, style: Style): number {
  const o = Math.max(...oh);
  if (form === 'gable') return layout(faces(poly, wallLine), ridge, style.pitch[0], o, 0).top;
  const E = eavesOf(poly, wallLine, oh);
  if (form === 'hip') return SLAB + halfSpan(E, ridge) * Math.tan(rad(style.pitch[0]));
  const b = MANSARD.break[0], B = faces(E, b / Math.tan(rad(MANSARD.lower[1])));
  return b <= 0.7 * least(E) * Math.tan(rad(MANSARD.lower[1])) ? SLAB + b + halfSpan(B, ridge) * Math.tan(rad(MANSARD.upper[0])) : Infinity;
}

/** The most height each roof form can take up over the walls, at the style's steepest. */
function roofReaches(form: string, poly: P2[], wallLine: number[], oh: number[], ridge: string, style: Style): number {
  if (form === 'gable') return layout(faces(poly, wallLine), ridge, style.pitch[1], Math.max(...oh), 0).top;
  const E = eavesOf(poly, wallLine, oh);
  if (form === 'hip') return SLAB + halfSpan(E, ridge) * Math.tan(rad(Math.min(style.pitch[1], HIP_MAX)));
  const lower = MANSARD.lower[1], b = highestBreak(E, ridge, lower, Infinity), B = faces(E, b / Math.tan(rad(lower)));
  return SLAB + b + halfSpan(B, ridge) * Math.tan(rad(MANSARD.upper[1]));
}

/** The roof forms a roof space allows: the style's, but only a gable against a party wall. */
const formsFor = (style: Style, sides: Side[]) => Object.keys(style.roofs).filter(f => f === 'gable' || !hasParty(sides));

/** The ridges a body allows: gable ends on its party walls, and a span a gable can cover. */
function ridgesFor(sides: Side[], W: P2[]): string[] {
  return ['along', 'across'].filter(r => {
    const e = r === 'across' ? 1 : 0, span = 2 * halfSpan(W, r);
    return !party(sides[e]) && !party(sides[e + 2]) && span >= MIN_SPAN && span <= MAX_SPAN;
  });
}

/** The lowest roof a style can put over these walls with this ridge (Infinity: none). */
const lowestRoof = (style: Style, sides: Side[], poly: P2[], wallLine: number[], oh: number[], ridge: string) =>
  Math.min(...formsFor(style, sides).map(f => roofNeeds(f, poly, wallLine, oh, ridge, style)));

/** Whether a style goes with what's declared of the decisions it restricts. */
export function suits(style: Style, declared: SeesDeclared, garage = false): boolean {
  const pitch = { min: style.pitch[0], max: style.pitch[1] }, overhang = { min: style.overhang[0], max: style.overhang[1] };
  return goesWith(Object.keys(style.walls), declared('wall.color')) && goesWith(Object.keys(style.windows), declared('wall.window-style'))
    && goesWith(Object.keys(style.roofs), declared('roof.form')) && goesWith(Object.keys(style.roofColors), declared('roof.color'))
    && (!!style.flat || ((garage || goesWith(style.stories, declared('body.stories'))) && goesWith(pitch, declared('roof.pitch')) && goesWith(overhang, declared('house.overhang'))));
}

/** Whether a style can stand in this volume: its least overhang, a ridge, its fewest stories (of those
 *  declared, `stories`) at the least story height and its lowest roof, within `height`. */
export function standsIn(style: Style, sides: Side[], poly: P2[], height: number, plinth: number, garage = false, stories?: Declared): boolean {
  if (style.flat) return false;
  if (sides.some(party) && !('gable' in style.roofs)) return false;
  const o = style.overhang[0], wallLine = margins(sides, o, plinth).map(m => m + AIR), oh = overhangs(sides, o);
  const W = faces(poly, wallLine), walls = Math.min(...storiesOf(style, garage, stories)) * STORY[0];
  return ridgesFor(sides, W).some(r => walls + lowestRoof(style, sides, poly, wallLine, oh, r) <= height + 1e-9);
}

/** A style's numbers of stories: a garage has one, whatever its house's. */
const storiesOf = (style: Style, garage: boolean, declared?: Declared) => {
  if (garage) return [1];
  const some = style.stories.filter(n => goesWith([n], declared));
  return some.length ? some : style.stories;
};
const isGarage = (k: RuleKit) => k.attr('building.role') === 'garage';
const styleOf = (k: RuleKit) => STYLES[String(k.attr('building.style'))] ?? STYLES.colonial;
const wallColor = (k: RuleKit) => WALLS[String(k.attr('wall.color'))] ?? WALLS.white;
const roofColor = (k: RuleKit) => ROOFS[String(k.attr('roof.color'))] ?? ROOFS.charcoal;
const windowsOf = (k: RuleKit) => WINDOWS[String(k.attr('wall.window-style'))] ?? WINDOWS.narrow;
const ridgeOf = (k: RuleKit) => String(k.attr('roof.ridge'));
const nums = (k: RuleKit, key: string) => k.attr(key) as number[];

/** The solid part of a bay behind its air layer. */
export function body(s: Shape, k: RuleKit) {
  const o = outerSide(s);
  // a sliver of wall with no face of its own (at a sharp corner of an odd footprint): solid
  if (o < 0) { prism(k.m, s, wallColor(k)); return; }
  prism(k.m, inset(s, o, AIR).back, wallColor(k));
}

/** The widest any style goes, for the catalog. */
const widest = (f: (s: Style) => readonly number[]): [number, number] => { const all = Object.values(STYLES).filter(s => !s.flat).flatMap(f); return [Math.min(...all), Math.max(...all)]; };

/** What the house, its body, walls and roof decide (a flat roof's too, whatever stands under it). */
export const houseDecisions: Entry[] = [
  number('house.overhang', 'Eaves overhang', widest(s => s.overhang), 0.05, 'm', { help: 'How far the eaves reach past the walls' }),
  number('body.stories', 'Stories', widest(s => s.stories), 1, undefined, { setAt: 'layout', help: 'How many stories a house has below its roof' }),
  number('body.story-height', 'Story height', STORY, 0.1, 'm', { setAt: 'layout', help: 'Floor to floor, in a house' }),
  choice('wall.color', 'Wall color', Object.keys(WALLS), { help: 'The color of the outside walls' }),
  choice('wall.window-style', 'Windows', Object.keys(WINDOWS), { help: 'How large the windows are, and how close together' }),
  choice('roof.form', 'Roof form', ['gable', 'hip', 'mansard', 'flat'], { help: 'The shape of the roof' }),
  choice('roof.color', 'Roof color', Object.keys(ROOFS), { help: 'The color of the roof' }),
  choice('roof.ridge', 'Ridge', ['along', 'across'], { labels: { along: 'Along the front', across: 'Front to back' }, help: 'Which way the top of the roof runs' }),
  number('roof.pitch', 'Roof pitch', widest(s => s.pitch), 1, '°', { help: 'How steep a gable or hip roof is' }),
  number('roof.lower-pitch', 'Mansard lower pitch', MANSARD.lower, 1, '°', { help: 'How steep a mansard roof is below its break' }),
  number('roof.break', 'Mansard break', MANSARD.break, 0.1, 'm', { help: 'How far up a mansard roof turns from steep to shallow' }),
  number('roof.upper-pitch', 'Mansard upper pitch', MANSARD.upper, 1, '°', { help: 'How steep a mansard roof is above its break' }),
  number('roof.parapet', 'Parapet', PARAPET, 0.1, 'm', { help: 'How high the wall round a flat roof stands above it' }),
];

export const houseLevels: Record<string, Level> = {
  // A house in its style (the building decided it, among those that stand here): what base and body
  // share, how far the walls stand in.
  house(s, k) {
    const p = s.sides.map(party);
    if (p.some((x, i) => x && p[(i + 1) % p.length])) k.refuse('party walls on two adjacent sides leave no way to set a ridge');
    const style = styleOf(k);
    if (!standsIn(style, s.sides, s.poly, s.high, k.plinth, isGarage(k))) k.refuse(`a ${String(k.attr('building.style'))} house doesn't fit a story and a roof in ${s.high.toFixed(1)} m on this footprint`);
    const [o0, o1] = style.overhang, o = Number(k.decide('house.overhang', range(o0, o1, 0.05)));
    const ms = margins(s.sides, o, k.plinth);
    const pieces = splitHeight(s, k.plinth > 0 ? [k.plinth, '1r'] : ['1r']);
    if (k.plinth > 0) k.add('base', pieces.shift()!, { 'house.setback': ms });
    k.add('body', pieces[0], { 'house.setback': ms, 'house.wall-line': ms.map(m => m + AIR), 'house.overhangs': overhangs(s.sides, o) });
  },
  // Below the ground floor: a foundation under the walls, and steps up to the entrances.
  base(s, k) {
    const { ring, core } = setback(s, nums(k, 'house.setback'));
    ring.forEach(r => k.add('steps', r));
    k.add('foundation', core);
  },
  foundation: (s, k) => prism(k.m, s, FOUNDATION),
  steps(s, k) {
    const n = steps(k.plinth), { F, L } = shapeFrame(s, 0), { a, d, n: out } = sideAxes(s.poly, 0);
    // The ring piece's inner side: how deep it is, and its extent along the side.
    const q = [s.poly[2], s.poly[3]], depth = -((q[0][0] - a[0]) * out[0] + (q[0][1] - a[1]) * out[1]);
    const us = q.map(p => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]), lo = Math.max(0, Math.min(...us)), hi = Math.min(L, Math.max(...us));
    const run = Math.min(RUN, depth / Math.max(1, n));
    for (const e of s.sides[0].entrances) {
      if (!n || !stepped(e) || Math.abs(e.low - s.high) > 1e-6) continue;
      const u0 = Math.max(lo, e.left - 0.2), u1 = Math.min(hi, e.right + 0.2);
      for (let j = 0; j < n; j++) fbox(k.m, F, u0, u1, s.low, s.low + ((s.high - s.low) * (n - j)) / n, -depth + j * run, -depth + (j + 1) * run, FOUNDATION);
    }
  },
  // Everything above the plinth: what all its walls and its roof share, then the stories and the
  // roof space over them.
  body(s, k) {
    const style = styleOf(k), wallLine = nums(k, 'house.wall-line'), oh = nums(k, 'house.overhangs');
    const W = faces(s.poly, wallLine);
    // The ridge: party walls must be gable ends; a span a gable can cover; eaves facing a street,
    // and along the longer side, weigh more.
    const counts = storiesOf(style, isGarage(k), k.declared('body.stories')), least = Math.min(...counts) * STORY[0];
    const ridges = ridgesFor(s.sides, W).filter(r => least + lowestRoof(style, s.sides, s.poly, wallLine, oh, r) <= s.high - s.low + 1e-9).map(r => {
      const e = r === 'across' ? 1 : 0, street = [s.sides[e], s.sides[e + 2]].some(x => x.facing.startsWith('street'));
      const longer = sideAxes(s.poly, e).L >= sideAxes(s.poly, e + 1).L;
      return { value: r, weight: 1 + (street ? 2 : 0) + (longer ? 1 : 0) };
    });
    if (!ridges.length) k.refuse(`no ridge has a span of ${MIN_SPAN}–${MAX_SPAN} m, gable ends on the party walls, and room for a story and a roof`);
    // Used by the roof, made here: the stories need the roof's room.
    const ridge = String(k.decide('roof.ridge', { values: ridges }));
    // Stories: as many as the style allows whose height leaves the roof space room for the
    // lowest roof the style can make here.
    const room = s.high - s.low - lowestRoof(style, s.sides, s.poly, wallLine, oh, ridge);
    // They fill the height with the roof, where the style's numbers of them can.
    const reach = Math.max(...formsFor(style, s.sides).filter((f, _, all) => goesWith([f], k.declared('roof.form')) || !all.some(x => goesWith([x], k.declared('roof.form')))).map(f => roofReaches(f, s.poly, wallLine, oh, ridge, style)));
    const follows = followsHeight(k.declared), total = s.high - s.low, hs = spanOf(STORY, k.declared('body.story-height'));
    const fit = counts.filter(c => c * STORY[0] <= room + 1e-9), filling = fit.filter(c => c * hs[0] <= room + 1e-9 && c * hs[1] + reach >= total - 1e-9), most = filling.length ? filling : fit.slice(-1);
    const n = Number(k.decide('body.stories', { values: fit.map(value => (most.includes(value) ? { value } : { value, unusual: true })), follows }));
    const top = Math.floor(Math.min(STORY[1], room / n) * 10 + 1e-6) / 10, low = Math.min(top, Math.max(STORY[0], Math.ceil(((total - reach) / n) * 10 - 1e-6) / 10));
    const h = Number(k.decide('body.story-height', { ...range(STORY[0], Math.min(STORY[1], room / n), 0.1, 3), usual: [low, top], follows } as Candidates));
    // What every wall shares, so made here.
    k.decide('wall.color', choices(style.walls));
    k.decide('wall.window-style', choices(style.windows));
    const over = total - n * h;
    const [walls, space, air] = over - reach > 0.01 ? splitHeight(s, [n * h, reach, '1r']) : splitHeight(s, [n * h, '1r']);
    const { ring, core } = setback(walls, nums(k, 'house.setback'));
    ring.forEach(r => k.add('void', r));
    splitHeight(core, Array(n).fill(h)).forEach(st => k.add('story', st));
    k.add('roof', space);
    if (air) k.add('airspace', air);
  },
  // A ring of walls round the story's room; each part of a compound its own (its walls where it
  // meets another part are inside the building).
  story(s, k) {
    for (const part of partsOf(s)) {
      const { walls, inner } = shell(part, AIR + WALL);
      walls.forEach(w => k.add('wall', w));
      k.add('void', inner);
    }
  },
  // A wall divides into bays by what it faces: windows spaced evenly along it (the same on
  // every story), fewer facing a close neighbor, none against one; a door bay at each
  // entrance that starts on this story, replacing any window in its way.
  wall(s, k) {
    const side = s.sides[0], L = sideAxes(s.poly, 0).L;
    // against another part of the building: inside it, so nothing to draw
    if (side.facing === 'inside') { k.add('void', s); return; }
    // coarse: the wall whole, its windows a facade panel the shader draws
    if (k.detail === 'coarse') { coarseWall(s, k, L); return; }
    // a shop's street wall is a storefront
    if (k.attr('stack.use') === 'shop' && side.facing.startsWith('street')) { k.add('storefront', s); return; }
    const joins = (side.joins ?? []).map(j => [j.left - 0.5, j.right + 0.5] as [number, number]);
    // No windows within a meter of a neighbor (a party wall), half as many within 2.5 m.
    const win = windowsOf(k), n = windowCount(side, L, win.spacing);
    const doors = side.entrances.filter(e => e.low >= s.low - 1e-6 && e.low < s.high - 1e-6)
      .map(e => [Math.max(0, e.left - DOOR_MARGIN), Math.min(L, e.right + DOOR_MARGIN)] as [number, number]);
    const features: { span: [number, number]; rule: string }[] = [];
    for (const span of doors) {
      const last = features.at(-1);
      if (last && span[0] < last.span[1]) last.span[1] = Math.max(last.span[1], span[1]);
      else features.push({ span, rule: 'door-bay' });
    }
    for (let j = 0; j < n; j++) {
      const c = (L * (j + 0.5)) / n, span: [number, number] = [c - win.bay / 2, c + win.bay / 2];
      if (span[0] < 0 || span[1] > L || [...doors, ...joins].some(([l, r]) => span[0] < r && l < span[1])) continue;
      features.push({ span, rule: 'window-bay' });
    }
    features.sort((x, y) => x.span[0] - y.span[0]);
    const sizes: number[] = [], rules: string[] = [];
    let cursor = 0;
    for (const f of features) {
      if (f.span[0] > cursor + 1e-6) { sizes.push(f.span[0] - cursor); rules.push('plain-bay'); }
      sizes.push(f.span[1] - Math.max(cursor, f.span[0])); rules.push(f.rule);
      cursor = f.span[1];
    }
    if (L > cursor + 1e-6 || !sizes.length) { sizes.push(L - cursor); rules.push('plain-bay'); }
    splitAlong(s, 0, sizes).forEach((b, i) => k.add(rules[i], b));
  },
  'plain-bay': body,
  'window-bay'(s, k) {
    body(s, k);
    if (outerSide(s) < 0) return;
    const { F, L } = shapeFrame(s, outerSide(s)), c = L / 2, win = windowsOf(k), g = win.glass / 2;
    const v = s.low + (win.sill ?? 0.9), h = win.sill === undefined ? 1.3 : s.high - s.low - win.sill - (win.head ?? 0);
    fbox(k.m, F, c - g - 0.07, c + g + 0.07, v - 0.07, v + h + 0.07, -AIR, -AIR + 0.03, TRIM);
    fbox(k.m, F, c - g, c + g, v, v + h, -AIR, -AIR + 0.05, GLASS, 'glass');
  },
  // Each entrance's door, by kind: a main entrance gets a wider surround and a transom.
  'door-bay'(s, k) {
    body(s, k);
    if (outerSide(s) >= 0) doors(s, k);
  },
  // A shop's street wall: glass between piers above a low sill, under a band for its sign, with the
  // doors at its entrances.
  storefront(s, k) {
    body(s, k);
    if (outerSide(s) < 0) return;
    const o = outerSide(s), { F, L } = shapeFrame(s, o), ds = doors(s, k);
    const n = Math.max(1, Math.round(L / SHOP_BAY)), w = L / n, v0 = s.low + 0.45, v1 = Math.max(v0 + 1.5, s.high - 0.9);
    for (let j = 0; j < n; j++) {
      let spans: [number, number][] = [[j * w + SHOP_PIER / 2, (j + 1) * w - SHOP_PIER / 2]];
      for (const [l, r] of ds) spans = spans.flatMap(([a, b]): [number, number][] => (r <= a || l >= b ? [[a, b]] : [[a, l], [r, b]].filter(([x, y]) => y - x > 0.3) as [number, number][]));
      for (const [a, b] of spans) fbox(k.m, F, a, b, v0, v1, -AIR, -AIR + 0.05, GLASS, 'glass');
    }
  },
  // The roof space: a color all its parts share, and a form among the style's that fit (only a
  // gable against a party wall). The forms' decisions are the roof's: `roof.pitch` whichever form.
  roof: {
    choose(s, k) {
      const style = styleOf(k);
      if (style.flat) { k.decide('roof.color', choices(style.roofColors)); return { values: [{ value: 'flat' }] }; }
      const wallLine = nums(k, 'house.wall-line'), oh = nums(k, 'house.overhangs'), ridge = ridgeOf(k);
      k.decide('roof.color', choices(style.roofColors));
      return { values: formsFor(style, s.sides).filter(f => roofNeeds(f, s.poly, wallLine, oh, ridge, style) <= s.high - s.low + 1e-9).map(value => ({ value, weight: style.roofs[value] })) };
    },
    forms: { gable, hip, mansard, flat },
  },
};

/** How many windows a wall takes along its length: spaced evenly, none within a meter of a neighbor
 *  (a party wall), half as many within 2.5 m. */
function windowCount(side: Side, L: number, spacing: number): number {
  const near = side.facing === 'neighbor' ? side.distance : Infinity;
  const n = near < 1 ? 0 : Math.max(0, Math.floor((L - 0.8) / spacing));
  return near < 2.5 ? Math.floor(n / 2) : n;
}

/** A wall drawn coarse: its body whole, and a facade panel over its face with its windows (or a
 *  storefront's glass) laid out as the full wall lays them, for the shader to draw. */
function coarseWall(s: Shape, k: RuleKit, L: number) {
  body(s, k);
  const o = outerSide(s);
  if (o < 0) return;
  const side = s.sides[0], { F } = shapeFrame(s, o), h = s.high - s.low;
  let row: WindowRow;
  if (k.attr('stack.use') === 'shop' && side.facing.startsWith('street')) {
    const n = Math.max(1, Math.round(L / SHOP_BAY));
    row = { L, h, n, glass: L / n - SHOP_PIER, sill: 0.45, head: Math.max(0, Math.min(0.9, h - 1.95)) };
  } else {
    const win = windowsOf(k), sill = win.sill ?? 0.9;
    row = { L, h, n: windowCount(side, L, win.spacing), glass: win.glass, sill, head: win.sill === undefined ? h - sill - 1.3 : (win.head ?? 0) };
  }
  // a little in from the corners, which the neighboring walls' miters take
  k.m.facade(F, 0.06, L - 0.06, s.low, s.high, -AIR + 0.02, wallColor(k), row);
}

/** The doors of a bay's entrances that start on its story, by kind (a main entrance gets a wider
 *  surround and a transom): the spans they take, surrounds included. */
function doors(s: Shape, k: RuleKit): [number, number][] {
  const o = outerSide(s), { F, L } = shapeFrame(s, o), out: [number, number][] = [];
  for (const e of s.sides[o].entrances) {
    if (e.low < s.low - 1e-6 || e.low >= s.high - 1e-6) continue;
    const top = Math.min(e.high, s.high - 0.12);
    const w = e.main ? 0.14 : e.kind === 'service' ? 0.05 : 0.08;
    // the surround stops at the wall's ends (a door by a corner)
    // a mitered corner takes the outermost 0.1 m
    const l = Math.max(0.1, e.left), r = Math.min(L - 0.1, e.right);
    fbox(k.m, F, Math.max(0.1, e.left - w), Math.min(L - 0.1, e.right + w), e.low, top + w, -AIR, -AIR + 0.03, TRIM);
    fbox(k.m, F, l, r, e.low, top, -AIR, -AIR + 0.05, e.kind === 'vehicle' ? GARAGE : e.kind === 'service' ? SERVICE : DOOR);
    if (e.main && e.kind === 'pedestrian' && top + w + 0.45 < s.high)
      fbox(k.m, F, l, r, top + w + 0.04, top + w + 0.36, -AIR, -AIR + 0.05, GLASS, 'glass');
    out.push([e.left - w - 0.1, e.right + w + 0.1]);
  }
  return out;
}

/** A pitch that takes up the room there is: any that fits is possible, and the steepest usual. */
const steep = (k: RuleKit, min: number, max: number): Candidates => ({ min, max, step: 1, follows: followsHeight(k.declared), ...(max >= min ? { usual: [max, max] as [number, number] } : {}) });

// The roof's forms. Walls rising to the gable ends, the roof planes, and slabs out over the eaves: within the roof
// space, which reaches to the footprint; above the ridge it's left void.
function gable(s: Shape, k: RuleKit) {
  const ins = nums(k, 'house.wall-line'), oh = nums(k, 'house.overhangs'), ridge = ridgeOf(k), e = ridge === 'across' ? 1 : 0;
  const W = faces(s.poly, ins), o = Math.max(...oh), style = styleOf(k);
  const most = steepest(p => layout(W, ridge, p, o, 0).top, s.high - s.low);
  const pitchDeg = Number(k.decide('roof.pitch', steep(k, style.pitch[0], Math.min(style.pitch[1], Math.floor(most + 1e-6)))));
  const { c, pitch, plate, Hr } = layout(W, ridge, pitchDeg, o, s.low);
  const wall = wallColor(k), roof = roofColor(k), m = k.m;
  const M1 = at(mid(c[1], c[2]), Hr), M3 = at(mid(c[3], c[0]), Hr);
  const g = c.map(p => at(p, s.low)), t = c.map(p => at(p, plate));
  // With no overhang there's no knee: the gable ends rise straight from the body.
  m.shell(plate - s.low > 1e-6
    ? [g, [g[0], g[1], t[1], t[0]], [g[1], g[2], t[2], M1, t[1]], [g[2], g[3], t[3], t[2]], [g[3], g[0], t[0], M3, t[3]], [t[0], t[1], M1, M3], [t[2], t[3], M3, M1]]
    : [t, [t[1], t[2], M1], [t[3], t[0], M3], [t[0], t[1], M1, M3], [t[2], t[3], M3, M1]],
  plate - s.low > 1e-6 ? [wall, wall, wall, wall, wall, roof, roof] : [wall, wall, wall, roof, roof]);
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
function hip(s: Shape, k: RuleKit) {
  const E = eavesOf(s.poly, nums(k, 'house.wall-line'), nums(k, 'house.overhangs')), y = s.low + SLAB, ridge = ridgeOf(k), style = styleOf(k);
  const most = deg(Math.atan((s.high - y) / halfSpan(E, ridge)));
  const pitch = Number(k.decide('roof.pitch', steep(k, style.pitch[0], Math.min(style.pitch[1], HIP_MAX, Math.floor(most + 1e-6)))));
  const h = hipped(E, ridge, pitch, y);
  k.m.shell([...fascia(h.c, s.low, y), ...hipFaces(h, y)], roofColor(k));
}

// The same, with steep lower slopes up to the break, and a shallow hip above.
function mansard(s: Shape, k: RuleKit) {
  const E = eavesOf(s.poly, nums(k, 'house.wall-line'), nums(k, 'house.overhangs')), y = s.low + SLAB, ridge = ridgeOf(k), room = s.high - s.low;
  const lower = Number(k.decide('roof.lower-pitch', range(MANSARD.lower[0], MANSARD.lower[1], 1, 70)));
  const rise = Number(k.decide('roof.break', range(MANSARD.break[0], Math.min(MANSARD.break[1], Math.floor(highestBreak(E, ridge, lower, room) * 10) / 10), 0.1, 2.6)));
  const B = faces(E, rise / Math.tan(rad(lower)));
  const most = deg(Math.atan((s.high - y - rise) / halfSpan(B, ridge)));
  const upper = Number(k.decide('roof.upper-pitch', steep(k, MANSARD.upper[0], Math.min(MANSARD.upper[1], Math.floor(most + 1e-6)))));
  const h = hipped(B, ridge, upper, y + rise);
  // the eaves in the same rotation as the upper hip's corners
  const c = turned(E, ridge), ce = c.map(p => at(p, y)), b = h.c.map(p => at(p, y + rise));
  const lowerFaces = ce.map((p, i) => [p, ce[(i + 1) % 4], b[(i + 1) % 4], b[i]]);
  k.m.shell([...fascia(c, s.low, y), ...lowerFaces, ...hipFaces(h, y + rise)], roofColor(k));
}

// A flat roof: a deck over each part, and a parapet round its edge where it doesn't meet another part
// (none against a party wall: the neighbor's roof meets it).
function flat(s: Shape, k: RuleKit) {
  const room = s.high - s.low, color = roofColor(k);
  if (room < DECK + PARAPET[0] - 1e-9) k.refuse(`no room for a deck and a parapet in ${room.toFixed(2)} m`);
  // it takes up what the stories left
  const full = Math.min(PARAPET[1], Math.floor((room - DECK) * 10 + 1e-6) / 10);
  const p = Number(k.decide('roof.parapet', { min: PARAPET[0], max: full, step: 0.1, usual: [full, full], follows: followsHeight(k.declared) }));
  for (const part of partsOf(s)) {
    prism(k.m, part, color, 'solid', s.low, s.low + DECK);
    // a mitered ring round the deck, each side's piece kept where it's open
    const { walls } = shell({ ...part, low: s.low + DECK, high: s.low + DECK + p }, PARAPET_W);
    walls.forEach((w, i) => {
      const side = part.sides[i];
      if (side.facing === 'inside' || party(side)) return;
      const L = sideAxes(part.poly, i).L, spans = openSpans(part, i);
      if (spans.length === 1 && spans[0].left < 1e-6 && spans[0].right > L - 1e-6) { prism(k.m, w, wallColor(k)); return; }
      for (const sp of spans) {
        const [, mid] = splitAlong(w, 0, [sp.left, sp.right - sp.left, '1r'], []);
        prism(k.m, mid, wallColor(k));
      }
    });
  }
}

/** A roof's soffit (its underside, at y0) and its fascia up to y1, round the eaves `c`. */
function fascia(c: P2[], y0: number, y1: number): V3[][] {
  const g = c.map(p => at(p, y0)), t = c.map(p => at(p, y1));
  return [g, ...g.map((p, i) => [p, g[(i + 1) % g.length], t[(i + 1) % t.length], t[i]])];
}

/** About the lowest roof over a house this far across, m, with the numbers of stories declared for it: its
 *  style is settled later, in the building. */
export function houseRoof(across: number, declared: SeesDeclared): number {
  const fit = Object.values(STYLES).filter(s => !s.flat && goesWith(s.stories, declared('body.stories')));
  const pitch = Math.min(...(fit.length ? fit : Object.values(STYLES).filter(s => !s.flat)).map(s => s.pitch[0]));
  return 0.6 + (across / 2) * Math.tan((pitch * Math.PI) / 180);
}
