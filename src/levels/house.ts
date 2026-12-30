// house: stories of walls under a roof, as levels of design decisions
// (docs/superpowers/specs/2026-12-06-levels-design.md). It's given its top-level context (the
// footprint, sides and entrances, the volume's height, how far the ground falls) and divides that
// fixed volume. General decisions are made high and refined lower: the house decides a style and
// the overhang; the body (everything above the plinth) its stories and what all its walls share
// (`wall.color`, `wall.window-style`) and the ridge the roof needs; the roof its form, color and
// pitches. A decision's candidates come from the piece's context and what it inherited, the
// style's table among them. Every piece stays within the footprint and the height, eaves and steps
// included; a roof may leave its space partly void.

import { fbox, frame, type Frame } from './mesh.js';
import { DOOR, FOUNDATION, GLASS, TRIM } from './palette.js';
import { openSpans } from './compound.js';
import { frontOf } from './parts.js';
import { deg, drawRoof, eavesOf, faces, halfSpan, highestBreak, HIP_MAX, layout, MANSARD, rad, roofNeeds, roofReaches, roofTop, SLAB, steepest, type Slopes } from './roofs.js';
import { clip, inset, isEmpty, nearer, partsOf, prism, setback, shapeFrame, sideAxes, splitAlong, splitHeight, wallsOf } from './shape.js';
import { Recorder } from './solids.js';
import { carriedOn, meet, wingsOf, type Wing } from './wings.js';
import { fits } from './decide.js';
import { choice, number } from './entries.js';
import { DECK, followsHeight, goesWith, PARAPET, spanOf, type SeesDeclared } from './stories.js';
import type { Candidates, Decision, Declared, Entry, Join, Level, Opening, P2, RuleKit, Shape, Side, WindowRow, WingPlan } from './types.js';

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
/** a flat roof's parapet's thickness */
const PARAPET_W = 0.25;
/** a storefront's bays and the piers between them */
const SHOP_BAY = 3.6, SHOP_PIER = 0.5;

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

/** A house's wings with this overhang over falling ground, or null where its plan can't have them. */
const wings = (s: Shape, overhang: number, plinth: number) => wingsOf(s, sides => margins(sides, overhang, plinth), sides => overhangs(sides, overhang));

/** What stands on a wing's outline carried on past others, as its roof's measures need it. */
interface Over { poly: P2[]; line: number[]; over: number[]; ridge: string }
const overOf = (w: Wing, ridge = w.ridge ?? 'along'): Over => ({ poly: carriedOn(w.shape), line: w.setback.map(m => m + AIR), over: w.over, ridge });

/** The roof forms a house allows: the style's, but only a gable against a party wall, or where the main wing is too short
 *  for slopes at its ends and others run into it. */
function formsFor(style: Style, ws: Wing[]): string[] {
  const [main] = ws, E = eavesOf(main.shape.poly, main.setback, main.over);
  const short = ws.length > 1 && halfSpan(E, main.ridge === 'across' ? 'along' : 'across') < halfSpan(E, main.ridge!);
  return Object.keys(style.roofs).filter(f => f === 'gable' || (!hasParty(main.shape.sides) && !short));
}

/** The ridges a house allows: gable ends on its party walls, and a span a gable can cover. With wings it follows from the plan. */
function ridgesFor(ws: Wing[]): string[] {
  const covers = (w: Wing, r: string) => { const span = 2 * halfSpan(faces(carriedOn(w.shape), w.setback.map(m => m + AIR)), r); return span >= MIN_SPAN && span <= MAX_SPAN; };
  if (ws.length > 1) return ws.every(w => covers(w, w.ridge!)) ? [ws[0].ridge!] : [];
  const { sides } = ws[0].shape;
  return ['along', 'across'].filter(r => { const e = r === 'across' ? 1 : 0; return !party(sides[e]) && !party(sides[e + 2]) && covers(ws[0], r); });
}

/** The least height a form needs over the walls of every wing, and the most it can take up over one's. */
const needs = (form: string, ws: Wing[], ridge: string, style: Style) => Math.max(...ws.map(w => { const o = overOf(w, w.ridge ?? ridge); return roofNeeds(form, o.poly, o.line, o.over, o.ridge, style); }));
const reachOf = (forms: string[], w: Wing, ridge: string, style: Style) => { const o = overOf(w, w.ridge ?? ridge); return Math.max(...forms.map(f => roofReaches(f, o.poly, o.line, o.over, o.ridge, style))); };

/** The lowest roof a style can put over these walls with this ridge (Infinity: none). */
const lowestRoof = (style: Style, ws: Wing[], ridge: string) => Math.min(...formsFor(style, ws).map(f => needs(f, ws, ridge, style)));

/** Whether a style goes with what's declared of the decisions it restricts. */
export function suits(style: Style, declared: SeesDeclared, garage = false): boolean {
  const pitch = { min: style.pitch[0], max: style.pitch[1] }, overhang = { min: style.overhang[0], max: style.overhang[1] };
  return goesWith(Object.keys(style.walls), declared('wall.color')) && goesWith(Object.keys(style.windows), declared('wall.window-style'))
    && goesWith(Object.keys(style.roofs), declared('roof.form')) && goesWith(Object.keys(style.roofColors), declared('roof.color'))
    && (!!style.flat || ((garage || goesWith(style.stories, declared('body.stories'))) && goesWith(pitch, declared('roof.pitch')) && goesWith(overhang, declared('house.overhang'))));
}

/** Whether a style can stand in this volume: its least overhang, a ridge, its fewest stories (of those
 *  declared, `stories`) at the least story height and its lowest roof, within `height`. */
export function standsIn(style: Style, s: Shape, height: number, plinth: number, garage = false, stories?: Declared): boolean {
  if (style.flat) return false;
  const ws = wings(s, style.overhang[0], plinth);
  if (!ws || (ws[0].shape.sides.some(party) && !('gable' in style.roofs))) return false;
  const walls = Math.min(...storiesOf(style, garage, stories)) * STORY[0];
  return ridgesFor(ws).some(r => walls + lowestRoof(style, ws, r) <= height + 1e-9);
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
const ridgeOf = (k: RuleKit) => String(k.attr('wing.ridge') ?? k.attr('roof.ridge'));
const nums = (k: RuleKit, key: string) => k.attr(key) as number[];

/** Which of a bay's sides its wall faces, or -1: a sliver by a sharp corner has none. */
function outOf(s: Shape, k: RuleKit): number {
  const [x, z] = nums(k, 'wall.out');
  return s.sides.findIndex((side, i) => { const { n } = sideAxes(s.poly, i); return side.facing !== 'inside' && n[0] * x + n[1] * z > 1 - 1e-9; });
}

/** The solid part of a bay, behind the space in front of the wall. */
function body(s: Shape, k: RuleKit) {
  const o = outOf(s, k);
  prism(k.m, o < 0 ? s : inset(s, o, Number(k.attr('wall.depth'))).back, wallColor(k));
}

/** A bay's own stretch of its wall, from corner to corner: a frame along it as far in front of the wall's face as trim reaches, how
 *  long it is, and the entrances on it in its measures. */
function faceOf(s: Shape, k: RuleKit): { F: Frame; L: number; entrances: Opening[] } | null {
  const o = outOf(s, k);
  if (o < 0) return null;
  const { a, d, n, L } = sideAxes(s.poly, o), [from, to] = nums(k, 'wall.span'), u = a[0] * d[0] + a[1] * d[1], off = Number(k.attr('wall.depth')) - AIR;
  // (a bay at a slanted corner may start before its side does)
  const us = s.poly.map(p => p[0] * d[0] + p[1] * d[1] - u), lo = Math.max(Math.min(0, ...us), from - u), hi = Math.min(Math.max(L, ...us), to - u);
  const entrances = s.sides[o].entrances.map(e => ({ ...e, left: e.left - lo, right: e.right - lo })).filter(e => e.left > -1e-6 && e.right < hi - lo + 1e-6);
  return { F: frame([a[0] + d[0] * lo - n[0] * off, 0, a[1] + d[1] * lo - n[1] * off], [d[0], 0, d[1]]), L: hi - lo, entrances };
}

/** The widest any style goes, for the catalog. */
const widest = (f: (s: Style) => readonly number[]): [number, number] => { const all = Object.values(STYLES).filter(s => !s.flat).flatMap(f); return [Math.min(...all), Math.max(...all)]; };

/** What the house, its body, walls and roof decide (a flat roof's too, whatever stands under it). */
export const houseDecisions: Entry[] = [
  number('house.overhang', 'Eaves overhang', widest(s => s.overhang), 0.05, 'm', { help: 'How far the eaves reach past the walls' }),
  number('body.stories', 'Stories', widest(s => s.stories), 1, undefined, { setAt: 'layout', help: 'How many stories a house has below its roof' }),
  number('wing.stories', 'Wing stories', widest(s => s.stories), 1, undefined, { help: 'How many stories the smaller wings of an L- or T-shaped house have: as many as the main one, or fewer' }),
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
    if (!standsIn(style, s, s.high, k.plinth, isGarage(k))) k.refuse(`a ${String(k.attr('building.style'))} house doesn't fit a story and a roof in ${s.high.toFixed(1)} m on this footprint`);
    const [o0, o1] = style.overhang;
    k.decide('house.overhang', range(o0, o1, 0.05));
    const pieces = splitHeight(s, k.plinth > 0 ? [k.plinth, '1r'] : ['1r']);
    if (k.plinth > 0) k.add('base', pieces.shift()!);
    k.add('body', pieces[0]);
  },
  // Below the ground floor: a foundation under each wing's walls, and round it the steps up to the entrances. Where a
  // wing stands against another, its foundation carries on.
  base(s, k) {
    const own = k.attr('stack.setback') as number[] | undefined;
    for (const w of own ? [{ shape: s, setback: own }] : meet(houseWings(s, k), 0, () => ({ top: s.high, high: s.high }))) {
      const { ring, core } = setback(w.shape, w.setback);
      for (const r of ring) alongJoins(r).forEach(({ piece, join }) => (join?.wing ? k.add('join', piece, { 'join.wing': join.wing, 'join.footing': true }) : k.add('steps', piece)));
      k.add('foundation', core);
    }
  },
  foundation: (s, k) => prism(k.m, s, FOUNDATION),
  steps(s, k) {
    const n = steps(k.plinth), { F, L } = shapeFrame(s, 0), { a, d, n: out } = sideAxes(s.poly, 0);
    // How deep the piece is, and its extent along the side at its inner edge.
    const deep = s.poly.map(q => -((q[0] - a[0]) * out[0] + (q[1] - a[1]) * out[1])), depth = Math.max(...deep);
    const us = s.poly.filter((_, i) => deep[i] > depth - 1e-6).map(p => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]), lo = Math.max(0, Math.min(...us)), hi = Math.min(L, Math.max(...us));
    const run = Math.min(RUN, depth / Math.max(1, n));
    for (const e of s.sides[0].entrances) {
      if (!n || !stepped(e) || Math.abs(e.low - s.high) > 1e-6) continue;
      const u0 = Math.max(lo, e.left - 0.2), u1 = Math.min(hi, e.right + 0.2);
      for (let j = 0; j < n; j++) fbox(k.m, F, u0, u1, s.low, s.low + ((s.high - s.low) * (n - j)) / n, -depth + j * run, -depth + (j + 1) * run, FOUNDATION);
    }
  },
  // Everything above the plinth: what all its walls and its roofs share, then its wings, the main one first.
  body(s, k) {
    const style = styleOf(k), ws = houseWings(s, k), [main] = ws, several = ws.length > 1;
    // The ridge: party walls must be gable ends; a span a gable can cover; eaves facing a street,
    // and along the longer side, weigh more. With several wings it runs as the plan has it.
    const counts = storiesOf(style, isGarage(k), k.declared('body.stories')), least = Math.min(...counts) * STORY[0];
    const ridges = ridgesFor(ws).filter(r => least + lowestRoof(style, ws, r) <= s.high - s.low + 1e-9).map(r => {
      const e = r === 'across' ? 1 : 0;
      if (several) { const { d } = sideAxes(main.shape.poly, e), { right } = frontOf(s); return { value: Math.abs(d[0] * right[0] + d[1] * right[1]) > 0.7 ? 'along' : 'across', weight: 1 }; }
      const street = [s.sides[e], s.sides[e + 2]].some(x => x.facing.startsWith('street'));
      const longer = sideAxes(s.poly, e).L >= sideAxes(s.poly, e + 1).L;
      return { value: r, weight: 1 + (street ? 2 : 0) + (longer ? 1 : 0) };
    });
    if (!ridges.length) k.refuse(`no ridge has a span of ${MIN_SPAN}–${MAX_SPAN} m, gable ends on the party walls, and room for a story and a roof`);
    // Used by the roof, made here: the stories need the roof's room.
    const ridge = String(k.decide('roof.ridge', { values: ridges }));
    // Stories: as many as the style allows whose height leaves the roof space room for the
    // lowest roof the style can make here.
    const room = s.high - s.low - lowestRoof(style, ws, ridge);
    // They fill the height with the roof, where the style's numbers of them can.
    const forms = formsFor(style, ws).filter((f, _, all) => goesWith([f], k.declared('roof.form')) || !all.some(x => goesWith([x], k.declared('roof.form')))), reach = reachOf(forms, main, ridge, style);
    const follows = followsHeight(k.declared), total = s.high - s.low, hs = spanOf(STORY, k.declared('body.story-height'));
    const fit = counts.filter(c => c * STORY[0] <= room + 1e-9), filling = fit.filter(c => c * hs[0] <= room + 1e-9 && c * hs[1] + reach >= total - 1e-9), most = filling.length ? filling : fit.slice(-1);
    const n = Number(k.decide('body.stories', { values: fit.map(value => (most.includes(value) ? { value } : { value, unusual: true })), follows }));
    const top = Math.floor(Math.min(STORY[1], room / n) * 10 + 1e-6) / 10, low = Math.min(top, Math.max(STORY[0], Math.ceil(((total - reach) / n) * 10 - 1e-6) / 10));
    const h = Number(k.decide('body.story-height', { ...range(STORY[0], Math.min(STORY[1], room / n), 0.1, 3), usual: [low, top], follows } as Candidates));
    // What every wall shares, so made here.
    k.decide('wall.color', choices(style.walls));
    k.decide('wall.window-style', choices(style.windows));
    if (!several) { k.add('wing', s, { 'wing.setback': main.setback, 'wing.over': main.over, 'wing.stories': n, 'wing.reach': reach }); return; }
    // How many stories the smaller wings have: a lower one's roof stops under the main one's eaves, at the steepest that usually is.
    const under = (w: Wing, x: number, high: (f: string) => number) => x === n || forms.some(f => high(f) <= (n - x) * h + 1e-9);
    const steepestOf = (f: string): Slopes | null => (f === 'mansard' ? null : { form: f, lower: 0, rise: 0, upper: 0, pitch: Math.max(style.pitch[0], Math.min(style.pitch[1], mostPitch(f, [{ ...overOf(main), top: s.low + n * h, high: s.high }]))) });
    const usually = (w: Wing, f: string) => { const at = steepestOf(f); return at ? roofTop(overOf(w), at) : reachOf([f], w, ridge, style); };
    const may = (w: Wing): Candidates => ({ values: Array.from({ length: n }, (_, i) => n - i).filter(x => under(w, x, f => needs(f, [w], ridge, style)))
      .map(value => (under(w, value, f => usually(w, f)) ? { value, weight: value === n ? 7 : 3 / (n - 1) } : { value, unusual: true })) });
    const others = ws.slice(1), each = others.map(may), all = { values: (each[0] as { values: { value: Decision; weight?: number; unusual?: boolean }[] }).values.filter(v => each.every(c => fits(c, v.value))) };
    const lower = Number(k.decide('wing.stories', all));
    const pieces = ws.map(w => ({ rule: 'wing', shape: w.shape })), told = k.inside(pieces), roofs = k.inside(pieces, 'roof');
    const own = ws.map((_, i) => (i ? Number(told[i]['wing.stories'] ?? lower) : n));
    others.forEach((_, i) => { if (!fits(each[i], own[i + 1])) k.refuse(`a wing of ${own[i + 1]} stories doesn't fit under the eaves`); });
    // Roofs that meet are alike: what a roof decides is decided for all of them.
    const spaces = ws.map((w, i): Space => ({ ...overOf(w), top: s.low + own[i] * h, high: own[i] < n ? s.low + n * h : s.high }));
    k.decide('roof.color', choices(style.roofColors));
    const form = String(k.decide('roof.form', roofForms(style, ws, spaces))), slopes = slope(form, k, spaces);
    const colors = (i: number) => { const wall = told[i]['wall.color'], roof = roofs[i]['roof.color'] ?? told[i]['roof.color']; return wall === undefined && roof === undefined ? {} : { colors: { ...(wall ? { wall: String(wall) } : {}), ...(roof ? { roof: String(roof) } : {}) } }; };
    meet(ws, AIR, (_, i) => ({ top: spaces[i].top, high: spaces[i].top + roofTop(spaces[i], slopes), ...colors(i) })).forEach((w, i) => k.add('wing', w.shape, {
      'wing.setback': w.setback, 'wing.over': w.over, 'wing.ridge': w.ridge!, 'wing.stories': own[i], 'wing.reach': roofTop(spaces[i], slopes), 'wing.form': form, 'wing.slopes': [slopes.pitch, slopes.lower, slopes.rise, slopes.upper],
      ...(i ? { 'wing.fits': (each[i - 1] as { values: { value: Decision }[] }).values.map(v => Number(v.value)) } : {}),
    }));
  },
  // One wing: its stories, and the roof space over them.
  wing(s, k) {
    // (settled by the house, which tells the others; shown and set here too)
    const fit = k.attr('wing.fits') as number[] | undefined;
    if (fit) k.decide('wing.stories', { values: fit.map(value => ({ value })) });
    const n = Number(k.attr('wing.stories')), h = Number(k.attr('body.story-height')), reach = Number(k.attr('wing.reach')), over = s.high - s.low - n * h;
    const [walls, space, air] = over - reach > 0.01 ? splitHeight(s, [n * h, reach, '1r']) : splitHeight(s, [n * h, '1r']);
    splitHeight(walls, Array(n).fill(h)).forEach(st => k.add('story', st, { 'story.depth': nums(k, 'wing.setback').map(m => m + AIR) }));
    k.add('roof', space);
    if (air) k.add('airspace', air);
  },
  // Walls round the story's room, each part of a compound its own. They stand back from the outline (`story.depth`, a side at a
  // time), and the space in front of each is the wall's: for trim, steps under the eaves, a balcony. None where a part meets another.
  story(s, k) {
    const depth = k.attr('story.depth') as number[] | undefined;
    for (const part of partsOf(s)) {
      const deep = depth ?? part.sides.map(() => AIR), { walls, inner } = wallsOf(part, deep, WALL);
      for (const { shape, side } of walls) {
        if (isEmpty(shape)) continue;
        const { d, n } = sideAxes(part.poly, side);
        // from corner to corner, as far in front of the faces as trim reaches
        const ends = faces(part.poly, deep.map((x, i) => (part.sides[i].facing === 'inside' ? 0 : x - AIR))), m = ends.length;
        const span = [ends[side], ends[(side + 1) % m]].map(p => p[0] * d[0] + p[1] * d[1]);
        k.add('wall', shape, { 'wall.depth': deep[side], 'wall.out': [n[0], n[1]], 'wall.span': span });
      }
      k.add('void', inner);
    }
  },
  // A wall divides into bays by what it faces: windows spaced evenly along it (the same on
  // every story), fewer facing a close neighbor, none against one; a door bay at each
  // entrance that starts on this story, replacing any window in its way.
  wall(s, k) {
    const out = sideAxes(s.poly, 0), u = out.a[0] * out.d[0] + out.a[1] * out.d[1], [from, to] = nums(k, 'wall.span').map(x => x - u), L = to - from;
    // how far it is to what it faces, from where its trim reaches
    const side: Side = { ...s.sides[0], distance: s.sides[0].distance + Number(k.attr('wall.depth')) - AIR };
    // coarse: the wall whole, its windows a facade panel the shader draws
    if (k.detail === 'coarse') { coarseWall(s, k, side); return; }
    const joins = standing(s);
    // a shop's street wall is a storefront
    if (k.attr('stack.use') === 'shop' && side.facing.startsWith('street')) { alongJoins(s, joins).forEach(({ piece, join }) => (join ? k.add('join', piece, { 'join.wing': join.wing! }) : k.add('storefront', piece))); return; }
    // No windows within a meter of a neighbor (a party wall), half as many within 2.5 m.
    const win = windowsOf(k), n = windowCount(side, L, win.spacing);
    const doors = side.entrances.filter(e => e.low >= s.low - 1e-6 && e.low < s.high - 1e-6 && e.left >= from - 1e-6 && e.right <= to + 1e-6).map(e => ({ ...e, left: e.left - from, right: e.right - from }))
      .map(e => [Math.max(0, e.left - DOOR_MARGIN), Math.min(L, e.right + DOOR_MARGIN)] as [number, number]);
    const features: { span: [number, number]; rule: string; wing?: WingPlan }[] = joins.map(j => ({ span: [j.left - from, j.right - from], rule: 'join', wing: j.wing }));
    for (const span of doors) {
      const last = features.at(-1);
      if (last?.rule === 'door-bay' && span[0] < last.span[1]) last.span[1] = Math.max(last.span[1], span[1]);
      else features.push({ span, rule: 'door-bay' });
    }
    for (let j = 0; j < n; j++) {
      const c = (L * (j + 0.5)) / n, span: [number, number] = [c - win.bay / 2, c + win.bay / 2];
      if (span[0] < 0 || span[1] > L || [...doors, ...joins.map(j => [j.left - from - 0.5, j.right - from + 0.5])].some(([l, r]) => span[0] < r && l < span[1])) continue;
      features.push({ span, rule: 'window-bay' });
    }
    features.sort((x, y) => x.span[0] - y.span[0]);
    // (the bays at its ends take the corners)
    const start = Math.min(...s.poly.map(p => p[0] * out.d[0] + p[1] * out.d[1])) - u - from;
    const sizes: number[] = [], rules: string[] = [], what: (WingPlan | undefined)[] = [];
    let cursor = 0;
    for (const f of features) {
      if (f.span[0] > cursor + 1e-6) { sizes.push(f.span[0] - cursor); rules.push('plain-bay'); what.push(undefined); }
      sizes.push(f.span[1] - Math.max(cursor, f.span[0])); rules.push(f.rule); what.push(f.wing);
      cursor = f.span[1];
    }
    if (L > cursor + 1e-6 || !sizes.length) { rules.push('plain-bay'); what.push(undefined); } else sizes.pop();
    if (sizes.length) sizes[0] -= start;
    splitAlong(s, 0, [...sizes, '1r'], []).forEach((b, i) => k.add(rules[i], b, what[i] ? { 'join.wing': what[i] } : {}));
  },
  'plain-bay': body,
  'window-bay'(s, k) {
    body(s, k);
    const f = faceOf(s, k);
    if (!f) return;
    const { F, L } = f, c = L / 2, win = windowsOf(k), g = win.glass / 2;
    const v = s.low + (win.sill ?? 0.9), h = win.sill === undefined ? 1.3 : s.high - s.low - win.sill - (win.head ?? 0);
    fbox(k.m, F, c - g - 0.07, c + g + 0.07, v - 0.07, v + h + 0.07, -AIR, -AIR + 0.03, TRIM);
    fbox(k.m, F, c - g, c + g, v, v + h, -AIR, -AIR + 0.05, GLASS, 'glass');
  },
  // Each entrance's door, by kind: a main entrance gets a wider surround and a transom.
  'door-bay'(s, k) {
    body(s, k);
    doors(s, k);
  },
  // A shop's street wall: glass between piers above a low sill, under a band for its sign, with the
  // doors at its entrances.
  storefront(s, k) {
    body(s, k);
    const f = faceOf(s, k);
    if (!f) return;
    const { F, L } = f, ds = doors(s, k);
    const n = Math.max(1, Math.round(L / SHOP_BAY)), w = L / n, v0 = s.low + 0.45, v1 = Math.max(v0 + 1.5, s.high - 0.9);
    for (let j = 0; j < n; j++) {
      let spans: [number, number][] = [[j * w + SHOP_PIER / 2, (j + 1) * w - SHOP_PIER / 2]];
      for (const [l, r] of ds) spans = spans.flatMap(([a, b]): [number, number][] => (r <= a || l >= b ? [[a, b]] : [[a, l], [r, b]].filter(([x, y]) => y - x > 0.3) as [number, number][]));
      for (const [a, b] of spans) fbox(k.m, F, a, b, v0, v1, -AIR, -AIR + 0.05, GLASS, 'glass');
    }
  },
  // Where a wing stands against another: what the other one draws there, carried on into this one's space. In a wall, the wall
  // behind it too; under one, its foundation; in a roof, the other's roof up to the valleys.
  join(s, k) {
    const wing = k.attr('join.wing') as WingPlan;
    if (k.attr('wall.depth') !== undefined) body(s, k);
    drawJoin(s, k, wing);
  },
  // The roof space: a color all its parts share, and a form among the style's that fit (only a
  // gable against a party wall). The forms' decisions are the roof's: `roof.pitch` whichever form.
  roof: {
    choose(s, k) {
      const style = styleOf(k);
      k.decide('roof.color', choices(style.roofColors));
      if (style.flat) return { values: [{ value: 'flat' }] };
      // roofs that meet are alike
      const alike = k.attr('wing.form');
      if (alike !== undefined) return { values: [{ value: String(alike) }] };
      const w = wingOf(s, k);
      return roofForms(style, [w], [{ ...overOf(w, ridgeOf(k)), top: s.low, high: s.high }]);
    },
    forms: { gable: sloped('gable'), hip: sloped('hip'), mansard: sloped('mansard'), flat },
  },
  // The rest of a roof others run into, cut along the valleys.
  roofing(s, k) {
    const r = new Recorder();
    drawRoof(r, k.attr('roof.wing') as WingPlan, slopesOf(k), wallColor(k), roofColor(k));
    r.into(k.m, s);
  },
};

const houseWings = (s: Shape, k: RuleKit): Wing[] => wings(s, Number(k.attr('house.overhang')), k.plinth) ?? k.refuse('a house needs wings of four corners near square, meeting along whole sides, with the widest running through');
/** A wing as its own levels see it. */
const wingOf = (s: Shape, k: RuleKit): Wing => ({ shape: s, setback: nums(k, 'wing.setback'), over: nums(k, 'wing.over'), ridge: ridgeOf(k) });

/** What stands against a wall within its height. */
const standing = (s: Shape): Join[] => (s.sides[0].joins ?? []).filter(j => j.wing && j.wing.high > s.low + 1e-6);

/** A piece divided along its side 0 where others stand against it. */
function alongJoins(s: Shape, joins: Join[] = s.sides[0]?.joins ?? []): { piece: Shape; join?: Join }[] {
  if (isEmpty(s)) return [];
  if (!joins.length) return [{ piece: s }];
  const { a, d } = sideAxes(s.poly, 0), sizes: (number | '1r')[] = [], what: (Join | undefined)[] = [];
  let at = Math.min(...s.poly.map(p => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]));
  for (const j of [...joins].sort((x, y) => x.left - y.left)) {
    sizes.push(Math.max(0, j.left - at), j.right - Math.max(at, j.left)); what.push(undefined, j);
    at = j.right;
  }
  return splitAlong(s, 0, [...sizes, '1r'], []).map((piece, i) => ({ piece, join: what[i] })).filter(x => !isEmpty(x.piece));
}

/** Draws in a space what a wing carried on through it has there: its walls (or its foundation), and its roof. */
function drawJoin(s: Shape, k: RuleKit, wing: WingPlan) {
  const r = new Recorder(), poly = faces(wing.poly, wing.line), depth = k.attr('wall.depth'), o = depth === undefined ? -1 : outOf(s, k);
  const space = o < 0 ? s : inset(s, o, Number(depth)).front;
  const wall = WALLS[wing.colors?.wall ?? ''] ?? wallColor(k), roof = ROOFS[wing.colors?.roof ?? ''] ?? roofColor(k);
  if (s.low < wing.top - 1e-6) prism(r, { ...s, poly }, k.attr('join.footing') ? FOUNDATION : wall, 'solid', s.low, Math.min(s.high, wing.top));
  if (wing.high > wing.top + 1e-6 && s.high > wing.top + 1e-6) drawRoof(r, wing, slopesOf(k), wall, roof);
  r.into(k.m, space);
}

const slopesOf = (k: RuleKit): Slopes => ({ form: String(k.attr('roof.form')), pitch: Number(k.attr('roof.pitch')), lower: Number(k.attr('roof.lower-pitch')), rise: Number(k.attr('roof.break')), upper: Number(k.attr('roof.upper-pitch')) });

/** A roof over a wing, from the top of its walls to the top of its space. */
interface Space extends Over { top: number; high: number }

/** The roof forms that fit over a house's wings, each in its space. */
const roofForms = (style: Style, ws: Wing[], spaces: Space[]) =>
  ({ values: formsFor(style, ws).filter(f => ws.every((w, i) => needs(f, [w], spaces[i].ridge, style) <= spaces[i].high - spaces[i].top + 1e-9)).map(value => ({ value, weight: style.roofs[value] })) });

/** The steepest whole degree a gable or a hip may be over every wing at once. */
const mostPitch = (form: string, spaces: Space[]): number => Math.floor(Math.min(...spaces.map(s => {
  if (form === 'hip') return deg(Math.atan((s.high - (s.top + SLAB)) / halfSpan(eavesOf(s.poly, s.line, s.over), s.ridge)));
  const W = faces(s.poly, s.line), o = Math.max(...s.over);
  return steepest(p => layout(W, s.ridge, p, o, 0).top, s.high - s.top);
})) + 1e-6);

/** Settles how steep a form is, over every wing at once. */
function slope(form: string, k: RuleKit, spaces: Space[]): Slopes {
  const style = styleOf(k), out: Slopes = { form, pitch: 0, lower: 0, rise: 0, upper: 0 }, alike = k.attr('wing.slopes') as number[] | undefined;
  // (the house has settled it for roofs that meet)
  const settle = (name: string, i: number, c: () => Candidates) => Number(k.decide(name, alike ? { values: [{ value: alike[i] }] } : c()));
  if (form !== 'mansard') {
    out.pitch = settle('roof.pitch', 0, () => steep(k, style.pitch[0], Math.min(style.pitch[1], ...(form === 'hip' ? [HIP_MAX] : []), mostPitch(form, spaces))));
    return out;
  }
  const eaves = (s: Space) => eavesOf(s.poly, s.line, s.over);
  out.lower = settle('roof.lower-pitch', 1, () => range(MANSARD.lower[0], MANSARD.lower[1], 1, 70));
  out.rise = settle('roof.break', 2, () => range(MANSARD.break[0], Math.min(MANSARD.break[1], Math.floor(Math.min(...spaces.map(s => highestBreak(eaves(s), s.ridge, out.lower, s.high - s.top))) * 10) / 10), 0.1, 2.6));
  out.upper = settle('roof.upper-pitch', 3, () => {
    const most = Math.min(...spaces.map(s => deg(Math.atan((s.high - (s.top + SLAB) - out.rise) / halfSpan(faces(eaves(s), out.rise / Math.tan(rad(out.lower))), s.ridge)))));
    return steep(k, MANSARD.upper[0], Math.min(MANSARD.upper[1], Math.floor(most + 1e-6)));
  });
  return out;
}

/** A sloped roof over one wing. Where another as high runs into it, the space is cut along the valleys, where both are level: between
 *  them it's the other's (`join`), and the rest is its own. */
function sloped(form: string) {
  return (s: Shape, k: RuleKit) => {
    const w = wingOf(s, k), plan: WingPlan = { ...overOf(w), top: s.low, high: s.high }, slopes = slope(form, k, [plan]);
    const joins = s.sides.flatMap((x, side) => (x.joins ?? []).flatMap(j => (j.wing && j.wing.top > s.low - 1e-6 ? [{ side, wing: j.wing }] : [])));
    if (!joins.length) {
      const r = s.sides.some(x => x.facing === 'inside') ? new Recorder() : null;
      drawRoof(r ?? k.m, plan, slopes, wallColor(k), roofColor(k));
      r?.into(k.m, s);
      return;
    }
    // one half of the roof for each side others run into
    const first = joins[0].side, half = inset(s, first, plan.line[first] + halfSpan(faces(plan.poly, plan.line), plan.ridge));
    const halves = joins.some(j => j.side !== first) ? [{ room: half.front, on: joins.filter(j => j.side === first) }, { room: half.back, on: joins.filter(j => j.side !== first) }] : [{ room: s, on: joins }];
    for (const { room, on } of halves) {
      let rooms = [room];
      for (const { side, wing } of on) {
        const e = wing.ridge === 'across' ? 1 : 0;
        rooms = rooms.flatMap(room => {
          const rest: Shape[] = [];
          let own = room;
          for (const l of [e, e + 2]) {
            const [g, c] = nearer(s.poly, side, plan.line[side], wing.poly, l, wing.line[l]);
            rest.push(clip(own, [-g[0], -g[1]], -c));
            own = clip(own, g, c);
          }
          k.add('join', own, { 'join.wing': wing });
          return rest;
        }).filter(r => !isEmpty(r));
      }
      rooms.forEach(r => k.add('roofing', r, { 'roof.wing': plan }));
    }
  };
}

/** A pitch that takes up the room there is: any that fits is possible, and the steepest usual. */
const steep = (k: RuleKit, min: number, max: number): Candidates => ({ min, max, step: 1, follows: followsHeight(k.declared), ...(max >= min ? { usual: [max, max] as [number, number] } : {}) });

/** How many windows a wall takes along its length: spaced evenly, none within a meter of a neighbor
 *  (a party wall), half as many within 2.5 m. */
function windowCount(side: Side, L: number, spacing: number): number {
  const near = side.facing === 'neighbor' ? side.distance : Infinity;
  const n = near < 1 ? 0 : Math.max(0, Math.floor((L - 0.8) / spacing));
  return near < 2.5 ? Math.floor(n / 2) : n;
}

/** A wall drawn coarse: its body whole, and a facade panel over its face with its windows (or a
 *  storefront's glass) laid out as the full wall lays them, for the shader to draw. */
function coarseWall(s: Shape, k: RuleKit, side: Side) {
  body(s, k);
  for (const { piece, join } of alongJoins(s, standing(s))) if (join) drawJoin(piece, k, join.wing!);
  const f = faceOf(s, k);
  if (!f) return;
  const { F, L } = f, h = s.high - s.low;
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
  const f = faceOf(s, k), out: [number, number][] = [];
  if (!f) return out;
  const { F, L } = f;
  for (const e of f.entrances) {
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
    const { walls } = wallsOf({ ...part, low: s.low + DECK, high: s.low + DECK + p }, part.sides.map(() => 0), PARAPET_W);
    walls.forEach(({ shape: w, side: i }) => {
      const side = part.sides[i];
      if (party(side)) return;
      const L = sideAxes(part.poly, i).L, spans = openSpans(part, i);
      if (spans.length === 1 && spans[0].left < 1e-6 && spans[0].right > L - 1e-6) { prism(k.m, w, wallColor(k)); return; }
      for (const sp of spans) {
        // it turns the corner where another part's parapet runs up to it
        const l = sp.left > 1e-6 ? sp.left - PARAPET_W : 0, r = sp.right < L - 1e-6 ? sp.right + PARAPET_W : L;
        const [, mid] = splitAlong(w, 0, [l, r - l, '1r'], []);
        prism(k.m, mid, wallColor(k));
      }
    });
  }
}

/** About the lowest roof over a house this far across, m, with the numbers of stories declared for it: its
 *  style is settled later, in the building. */
export function houseRoof(across: number, declared: SeesDeclared): number {
  const fit = Object.values(STYLES).filter(s => !s.flat && goesWith(s.stories, declared('body.stories')));
  const pitch = Math.min(...(fit.length ? fit : Object.values(STYLES).filter(s => !s.flat)).map(s => s.pitch[0]));
  return 0.6 + (across / 2) * Math.tan((pitch * Math.PI) / 180);
}
