// layout: the lot layout stage's level (2026-12-06-structures-catalog-design.md). A lot is divided into
// its building's footprint (a compound for L and T plans), a garage, fences along lot lines, and ground
// pieces (yards, gardens, a drive, paths, parking), each building handed its context: what each side
// faces beyond the yards, how far, and the entrances where paths, the drive and parking meet it.
// There are no forms (the owner: a row house is mandated party walls, a "pad" mandated parking): what a
// lot looks like comes from its decisions, each among candidates its zone and the lot allow, any of
// them made above (a block's rows). The start is `lot`, whose one decision, `lot.empty`, is the fallback
// that always works: the layout's refusals climb to it once its own configurations are spent. Buildings are
// massing boxes until the buildings stage. Pure.

import { group, openSpans } from './compound.js';
import { checkConvexFootprint } from './footprint.js';
import { area, clip, inset, isEmpty, sideAxes, splitHeight } from './shape.js';
import { choice, number, yesNo } from './entries.js';
import { none } from './decide.js';
import { houseRoof, STYLES } from './house.js';
import { buildsToPark, heightsWithin, leastParking, parkingPer, reaching, SPACE, spacesFor, spacesPer, spanDeclared, storiesPossible, usualCounts, usualStory } from './amounts.js';
import { goesWith, heightIn, heightNeeds, partsFor, settleStories, withStories, type SeesDeclared, type Span, type StoryLimit, type Use } from './stories.js';
import { adds, heldTo, settle, type Part } from './sum.js';
import type { Candidates, EntranceKind, Entry, Level, P2, Rule, RuleKit, Shape, Side, Start } from './types.js';

/** The level the main building and the garage are handed to: boxes until the buildings stage. */
const BUILDING = 'massing';
const FENCE = 0.6, BARRIER_HEIGHT = 2.2;
const DRIVE = 3.6, PATH = 1.2, DOOR = 1.0, GARAGE_DOOR = 2.6;
// tall enough for a story under its house's roof (the buildings stage gives it the house's style)
/** how much of a house's front must be before the street, for its door and path, m */
const DOOR_ROOM = 2;
/** the least yard beside a building without a party wall there */
const YARD_MIN = 1;
const GARAGES = ['house', 'none', 'detached'];
const GARAGE = { depth: 6.5, height: 5.4, gap: 1 };
/** a parking lot: a row of stalls and its aisle, deep (front, rear) or wide (beside) */
const PARK = 12;
const MIN_WIDE = 6, BACK_MIN = 3, STEM_MIN = 4.5, NOTCH_MIN = 2.5, BAR_MIN = 6;
const RANK: Record<string, number> = { 'street-A': 3, 'street-C': 2, 'street-L': 1 };

/** The blocks stage's zones (docs/notes/zoningBlocks.md): a density letter, then uses. */
export const ZONE_CODES = ['LR', 'LC', 'LO', 'HR', 'HC', 'HO', 'HCR', 'HCO', 'MR', 'MC', 'MO', 'MCR', 'UR', 'UO', 'UCR', 'UCO', 'UCOR'] as const;
export const PARTY_WALLS = ['none', 'left', 'right', 'both'] as const;
export const PARKING = ['none', 'drive', 'front', 'side', 'rear'] as const;

type Range = { min: number; max: number; fallback: number };
interface Profile {
  /** a single-family house: drive, garage, L and T plans, fences, gardens */
  house: boolean;
  /** the setback before any depth to spare moves the building back (`front`) */
  setback: Range; side: Range; depth: Range; height: Range;
  /** the widest building; the rest widens its yards */
  wide: number;
  /** the shallowest back yard (a town-core store may fill its lot to the back line) */
  back: number;
  /** how much of the depth it has to spare a building usually stands back by, beyond that: a share, [least, most] */
  front: [number, number];
  /** the building's preferred depth as a share of its width (1: square); else the depth's fallback */
  square?: number;
  /** paved grounds instead of lawn, by weight */
  plaza?: { plaza: number; yard: number };
  parking: Partial<Record<typeof PARKING[number], number>>;
}

/** What a zone's lots are like: by density, and whether it's houses. */
export function profileOf(zone: string): Profile {
  const d = zone[0], uses = zone.slice(1), r = uses === 'R';
  // Placement (the owner, 2026-12-08: layouts crowded the front, with long flat buildings): a building sits
  // partway back into the depth it has to spare, centered in the bigger zones, and prefers a square plan.
  if (d === 'L' && r) return { house: true, wide: 20, back: BACK_MIN, front: [0.25, 0.5], square: 0.8, setback: { min: 3, max: 10, fallback: 6 }, side: { min: 1.2, max: 4, fallback: 1.8 }, depth: { min: 8, max: 14, fallback: 11 }, height: { min: 5, max: 10, fallback: 7.5 }, parking: { drive: 1, none: 0.3 } };
  if (d === 'H' && r) return { house: true, wide: 14, back: BACK_MIN, front: [0.1, 0.4], square: 0.8, setback: { min: 1, max: 5, fallback: 3 }, side: { min: 1, max: 3, fallback: 1.2 }, depth: { min: 8, max: 16, fallback: 12 }, height: { min: 6, max: 12, fallback: 9 }, parking: { drive: 1, none: 1 } };
  if (d === 'L') return { house: false, wide: 40, back: BACK_MIN, front: [0.05, 0.35], square: 0.8, setback: { min: 3, max: 10, fallback: 5 }, side: { min: 2, max: 8, fallback: 4 }, depth: { min: 10, max: 30, fallback: 15 }, height: { min: 4, max: 8, fallback: 5 }, parking: { front: 3, side: 1, rear: 1 } };
  if (d === 'H') return { house: false, wide: Infinity, back: 0, front: [0, 0], setback: { min: 0, max: 3, fallback: 0 }, side: { min: 1, max: 4, fallback: 2 }, depth: { min: 9, max: 20, fallback: 14 }, height: { min: 7, max: 14, fallback: 10 }, parking: { none: 3, rear: 1 } };
  // Low-rise apartments (MR) and residential complexes (MCR, shops below) stand in grounds on a
  // block-sized lot: one building at most 60 m long, 3–5 stories.
  if (zone === 'MR' || zone === 'MCR') return { house: false, wide: 60, back: BACK_MIN, front: [0.25, 0.5], square: 0.4, setback: { min: 4, max: 10, fallback: 6 }, side: { min: 4, max: 30, fallback: 10 }, depth: { min: 12, max: 24, fallback: 16 }, height: { min: 10, max: 17, fallback: 13 }, parking: { rear: 1, side: 1, none: 0.5 },
    ...(zone === 'MCR' ? { plaza: { plaza: 1, yard: 1 } } : {}) };
  if (d === 'M') return { house: false, wide: 80, back: BACK_MIN, front: [0.2, 0.5], square: 0.8, setback: { min: 2, max: 8, fallback: 4 }, side: { min: 3, max: 30, fallback: 4 }, depth: { min: 12, max: 60, fallback: 20 }, height: { min: 10, max: 22, fallback: 15 },
    parking: { front: 3, side: 1, rear: 1 }, plaza: { plaza: 1, yard: 2 } };
  return { house: false, wide: 55, back: BACK_MIN, front: [0.25, 0.5], square: 1, setback: { min: 0, max: 6, fallback: 2 }, side: { min: 1, max: 20, fallback: 3 }, depth: { min: 15, max: 60, fallback: 25 }, height: { min: 30, max: 150, fallback: 60 }, parking: { none: 1 }, plaza: { plaza: 3, yard: 1 } };
}

/** What a lot and its layout decide, the widest any zone or scheme goes. */
export const layoutDecisions: Entry[] = [
  yesNo('lot.empty', 'Empty', { help: 'Left empty: a field, no buildings' }),
  choice('layout.front', 'Front', [], { perPiece: true, help: 'The side of the lot its building faces' }),
  choice('layout.party-wall', 'Rows (party walls)', PARTY_WALLS, { labels: { none: 'No', both: 'Yes', left: 'Left side only', right: 'Right side only' }, setAt: 'block', help: 'Every lot of a block built side line to side line (H zones only)' }),
  choice('layout.parking', 'Parking', [...PARKING, 'around'], { labels: { drive: 'A drive', front: 'In front', side: 'Beside', rear: 'Behind', around: 'All around' }, help: 'Where the lot\u2019s cars go' }),
  choice('layout.drive-side', 'Drive side', ['left', 'right'], { help: 'The side of the building its drive runs down, seen from the street' }),
  // A lot's depth is its setback, building and back yard; its width its building and the yards beside it. Each is the real
  // distance, with whatever drive or parking stands in it.
  number('layout.setback', 'Setback', [0, 200], 0.5, 'm', { help: 'From the street to the building\u2019s front (a strip mall\u2019s own, whatever stands in front of it)' }),
  number('layout.building-depth', 'Building depth', [6, 200], 0.5, 'm', { help: 'From the building\u2019s front to its back' }),
  number('layout.back-yard', 'Back yard', [0, 200], 0.5, 'm', { help: 'From the building\u2019s back to the back of the lot' }),
  number('layout.building-width', 'Building width', [6, 200], 0.1, 'm', { help: 'Across the lot, with a garage in the house; on a lot with several buildings, all of them together' }),
  number('layout.left-yard', 'Left yard', [0, 200], 0.1, 'm', { help: 'From the side of the lot to the building, seen from the street' }),
  number('layout.right-yard', 'Right yard', [0, 200], 0.1, 'm', { help: 'From the side of the lot to the building, seen from the street' }),
  // How much is built (2026-12-29-how-much-is-built-design.md)
  number('layout.coverage', 'Coverage', [0, 1], 0.01, undefined, { help: 'The share of the lot under a roof, garages included' }),
  number('layout.floor-area-ratio', 'Floor area ratio', [0, 53], 0.05, undefined, { help: 'The main buildings\u2019 floor area, all stories, over the lot\u2019s area' }),
  number('layout.parking-spaces', 'Parking spaces', [0, 1000], 1, undefined, { help: 'Cars parked on the lot, outside a drive or garage' }),
  number('layout.height', 'Building height', [4, 150], 0.5, 'm', { help: 'The height planned for the main building, roof included; its stories and their heights add up to it' }),
  choice('layout.plan', 'Plan', ['rectangle', 'L', 'T'], { help: 'The outline of a house, seen from above' }),
  choice('layout.garage', 'Garage', ['none', 'house', 'detached'], { labels: { house: 'In the house' }, help: 'Whether a house has a garage, and whether it stands apart' }),
  choice('layout.fence', 'Fence', ['none', 'back', 'back-and-sides'], { help: 'Which of the lot\u2019s lines are fenced or hedged' }),
  choice('layout.garden', 'Garden', ['no', 'by-house', 'back'], { help: 'A garden plot: none, by the house, or on its own in the back yard' }),
  number('layout.garden-size', 'Garden size', [3, 8], 0.5, 'm', { help: 'How long each side of a garden in the back yard is' }),
  yesNo('layout.garden-path', 'Path to the garden', { help: 'A path from the house to a garden in the back yard' }),
  yesNo('layout.rear-path', 'Rear path', { help: 'A path from the back door to a street or open land behind the lot' }),
  choice('layout.grounds', 'Grounds', ['yard', 'plaza'], { help: 'What the open ground round a large building is: grass, or a paved plaza' }),
  choice('layout.fill', 'Fill', ['perimeter', 'bars', 'strip', 'box', 'campus'], { labels: { strip: 'Strip mall', perimeter: 'Round a courtyard' }, help: 'How an M lot is filled' }),
  choice('layout.courtyard', 'Courtyard', ['garden', 'yard', 'plaza'], { help: 'What fills the courtyard of a building that goes round one' }),
  number('layout.building-count', 'Buildings', [2, 6], 1, undefined, { help: 'How many bars, or buildings of a campus' }),
  number('layout.pad-count', 'Pads', [0, 2], 1, undefined, { help: 'Small separate buildings at the street corners of a strip mall' }),
  number('layout.building-spacing', 'Building spacing', [12, 40], 0.5, 'm', { help: 'Between bars, or the buildings of a campus' }),
];

const dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];
const neg = (a: P2): P2 => [-a[0], -a[1]];
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const round3 = (x: number) => Math.round(x * 1000) / 1000;
const meet = (a: Span, b: Span): [number, number] => [Math.max(a[0], b[0]), Math.min(a[1], b[1])];
const down = (x: number) => Math.floor(x * 10 + 1e-9) / 10;
/** A usual range of meters on half-meter steps, its fallback kept within it; null if empty. `possible`:
 *  how far a user may go beyond it, still buildable. */
const range = (min: number, max: number, fallback: number, step = 0.5, possible?: [number, number]): Candidates | null => {
  if (max < min - 1e-9) return null;
  // the steps run from min: the top is the last step at or under max
  const hi = min + Math.floor((max - min) / step + 1e-9) * step;
  if (hi < min - 1e-9) return null;
  const usual = { step, fallback: clamp(Math.round(fallback / step) * step, min, hi) };
  if (!possible) return { min, max: hi, ...usual };
  return { min: Math.min(min, possible[0]), max: Math.max(hi, down(possible[1])), ...usual, usual: [min, hi] };
};

/** A building's height: the zone's usual one, or what the stories declared in it need. `across`: how wide a
 *  house is, for its roof. */
function heightFor(zone: string, usual: Range, top: number, sees: SeesDeclared, across?: number): Candidates | null {
  const c = range(Math.min(usual.min, top), Math.min(usual.max, top), usual.fallback, 0.5, [4, Math.min(150, top)]);
  const out = c && withStories(c, heightNeeds(zone, sees, across === undefined ? undefined : { roof: houseRoof(across, sees) }));
  return out && none(out) ? null : out;
}

export const layoutStart: Start = {
  level: 'lot',
  title: 'Lot layout',
  category: 'lot',
  // a suburban lot: its front along side 0
  sample: { width: 24, depth: 40, height: 12 },
  ranges: { width: [12, 100], depth: [25, 140], height: [6, 150] },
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

/** The sides a lot may face: a street side, the highest category first, then the longest. */
const streetSides = (s: Shape) => s.sides.map((x, i) => ({ i, r: RANK[x.facing] ?? 0, L: sideAxes(s.poly, i).L })).filter(x => x.r > 0)
  .sort((a, b) => b.r - a.r || b.L - a.L);

/** How deep a lot is behind its front (side `f`, else the one it would face), for a row to fit its lots; null if a zone's
 *  building doesn't fit on it anyway. */
export function depthToBuildOn(s: Shape, zone: string, f = streetSides(s)[0]?.i): number | null {
  if (f === undefined) return null;
  const P = profileOf(zone), { a, n } = sideAxes(s.poly, f), D = Math.max(...s.poly.map(p => dot(a, n) - dot(p, n)));
  return D >= P.setback.min + P.depth.min + P.back ? D : null;
}

/** How deep a lot of an area is on average, over its width along its front. */
export function meanDepth(s: Shape, whole: number, f = streetSides(s)[0]?.i): number {
  const { d } = sideAxes(s.poly, f), us = s.poly.map(p => dot(p, d));
  return whole / (Math.max(...us) - Math.min(...us));
}

/** A lot's area: all of it, though a concave one is laid out on part of it (then it's handed down as `lot.area`). */
const lotArea = (s: Shape, k: RuleKit) => Number(k.declared('lot.area') ?? Math.abs(area(s.poly)));

/** Why a yard, a depth or a width can't be what it's declared: it's told with the lot's own size. */
const SMALL = { wide: (W: number) => `too narrow to build on (${W.toFixed(1)} m wide)`, deep: (D: number) => `too shallow to build on (${D.toFixed(1)} m deep)` };
const DEPTH_PARTS = ['layout.setback', 'layout.building-depth', 'layout.back-yard'], WIDTH_PARTS = ['layout.building-width', 'layout.left-yard', 'layout.right-yard'];
/** What a lot's footprint is settled from: declaring one may ask another to give way, a row's above it too. */
export const FOOTPRINT_PARTS = [...DEPTH_PARTS, ...WIDTH_PARTS, 'layout.party-wall', 'layout.parking', 'layout.garage', 'layout.drive-side', 'layout.plan', 'layout.coverage', 'layout.floor-area-ratio', 'layout.parking-spaces'];

/** A lot's layout: fences, then bands across the lot (side yards, the building's, a drive's or
 *  parking's), each cut by depth from the front line; parking may also run across the front or the
 *  back. */
const layout: Rule = (s, k) => {
  const streets = streetSides(s);
  if (!streets.length) k.refuse('no street to face');
  const f = Number(k.decide('layout.front', { values: streets.map((x, j) => ({ value: x.i, weight: j === 0 ? 8 : 1 })) }));
  // The zone is the block's (`block.zone`): given from above in the city; on the bench, where the lot
  // stands in for the levels above it, chosen here.
  const zone = String(k.decide('block.zone', { values: ZONE_CODES.map(z => ({ value: z, weight: z === 'LR' ? 1 : 0 })) }));
  const P = profileOf(zone);
  const { a, d, n } = sideAxes(s.poly, f), vf = dot(a, n);
  /** depth behind the front line */
  const depthOf = (p: P2) => vf - dot(p, n);
  const D = Math.max(...s.poly.map(depthOf));
  /** the depth the lot holds across its width: to its nearest back corner */
  const Dback = Math.min(D, ...s.poly.map(depthOf).filter(t => t > D / 2));
  // Width: what the lot holds all the way across a building, from its front to its back (its depth is settled first).
  const at0 = clamp(D * 0.01, 0.01, 0.5), widthAt = (t: number) => { const c = chord(s.poly, d, n, vf - clamp(t, at0, D - at0)); return c ? c[1] - c[0] : 0; };
  const across = (t0: number, t1: number): Span => {
    const c0 = chord(s.poly, d, n, vf - clamp(t0, at0, D - at0)), c1 = chord(s.poly, d, n, vf - clamp(t1, at0, D - at0));
    return c0 && c1 ? [Math.max(c0[0], c1[0]), Math.min(c0[1], c1[1])] : [0, 0];
  };
  const widestAt = s.poly.map(depthOf).reduce((b, t) => (widthAt(t) > widthAt(b) + 1e-6 ? t : b)), widest = widthAt(widestAt), us = s.poly.map(p => dot(p, d)), at0u = Math.min(...us), at1u = Math.max(...us);
  if (widest < MIN_WIDE) k.refuse(SMALL.wide(widest));
  // The street along the front: a door or a drive comes straight out to it, so they're within it.
  const street: Span = (() => {
    const N = s.poly.length, us = [f];
    for (const step of [1, N - 1]) for (let i = (f + step) % N; i !== f && s.sides[i].facing in RANK && dot(sideAxes(s.poly, i).n, n) > 0.2; i = (i + step) % N) us.push(i);
    const xs = us.flatMap(i => [s.poly[i], s.poly[(i + 1) % N]]).map(p => dot(p, d));
    return [Math.min(...xs), Math.max(...xs)];
  })();
  const byU = (x: Shape, lo: number, hi: number) => { let y = x; if (lo > -Infinity) y = clip(y, neg(d), -lo); if (hi < Infinity) y = clip(y, d, hi); return y; };
  const byDepth = (x: Shape, t0: number, t1: number) => { let y = x; if (t0 > 0) y = clip(y, n, vf - t0); if (t1 < Infinity) y = clip(y, neg(n), -(vf - t1)); return y; };
  const point = (u: number, t: number): P2 => [d[0] * u + n[0] * (vf - t), d[1] * u + n[1] * (vf - t)];
  // M zones fill their lots (2026-12-12-m-zone-fills-design.md).
  if (zone[0] === 'M') {
    const [U0, U1] = across(M_SETBACK, D * 0.5);
    if (U1 - U0 < MIN_WIDE) return k.refuse(SMALL.wide(U1 - U0));
    return fill(s, k, { zone, d, n, vf, D, U0, U1, W: U1 - U0, street, byU, byDepth, point });
  }

  // Party walls: only H zones may have them, and a row's lots must agree, so the block decides. A walled side has no yard.
  const says = (name: string) => k.declared(name), yardGoes = (side: string, w: number) => goesWith(w ? { min: w, max: Infinity } : [0], says(`layout.${side}-yard`));
  const wallsAt = (w: string) => ({ left: w === 'left' || w === 'both', right: w === 'right' || w === 'both' });
  const walls = String(k.decide('layout.party-wall', { values: (zone[0] === 'H' ? ['none', 'left', 'right', 'both'] : ['none'])
    .filter(w => (['left', 'right'] as const).every(x => yardGoes(x, wallsAt(w)[x] ? 0 : YARD_MIN)) || w === 'none').map(value => ({ value, weight: value === 'none' ? 1 : 0 })) }));
  const { left: wallL, right: wallR } = wallsAt(walls);

  // What goes together (a table): where cars go, the garage and the side the drive is on, each needing its room in one of the
  // yards or the house. An answer is offered only where the lot's width and depth still add up with all that's declared.
  type Row = { parking: string; /** null: not a house's to have */ garage: string | null; lane: 'left' | 'right' | null };
  // How much is built, as far as it's declared: areas in m². A house's cars are on its drive, not counted.
  const A = lotArea(s, k), over = (d: Span | null): Span | null => d && [d[0] * A, d[1] * A];
  const cover = over(spanDeclared(says('layout.coverage'))), floors = over(spanDeclared(says('layout.floor-area-ratio'))), cars = P.house ? null : spanDeclared(says('layout.parking-spaces'));
  const asked = cars ? Math.ceil(cars[0] - 1e-6) : 0, parks = (p: string) => P.parking[p as typeof PARKING[number]] !== undefined || (asked > 0 && (p === 'rear' || p === 'side'));
  const carsGo = (p: string) => !cars || (p === 'none' ? asked <= 0 : cars[1] >= 1);
  /** m² of parking those asked for take, and the least a square meter of footprint needs where the building is made to fit it */
  const parkArea = asked * SPACE, needs = !P.house && buildsToPark(zone) && !cars ? 0.8 * leastParking(zone, says) : 0;
  const lanes = (['left', 'right'] as const).filter(x => !(x === 'left' ? wallL : wallR));
  const rows: Row[] = PARKING.filter(p => (p === 'none' || parks(p)) && carsGo(p)).flatMap((parking): Row[] =>
    parking === 'none' || parking === 'front' ? [{ parking, garage: P.house ? 'none' : null, lane: null }]
      : (parking === 'drive' && P.house ? GARAGES : [P.house ? 'none' : null]).flatMap(garage => lanes.map(lane => ({ parking, garage, lane }))));
  /** the depths between which the lot is at least so wide */
  const wideEnough = (w: number): Span => {
    // (its width rises to its widest, then falls: in straight runs between its corners)
    const ts = [...new Set([at0, ...s.poly.map(depthOf), D - at0].map(t => clamp(t, at0, D - at0)))].sort((x, y) => x - y), ws = ts.map(widthAt);
    const i = ws.findIndex(x => x >= w - 1e-6), j = ws.findLastIndex(x => x >= w - 1e-6);
    if (i < 0) return [0, D];
    const cross = (a: number, b: number) => ts[a] + (ts[b] - ts[a]) * (w - ws[a]) / (ws[b] - ws[a]);
    return [i ? cross(i - 1, i) : 0, j < ts.length - 1 ? cross(j, j + 1) : D];
  };
  const planned = says('layout.plan'), stem = goesWith(['rectangle'], planned) ? 0 : goesWith(['L'], planned) ? STEM_MIN + NOTCH_MIN : STEM_MIN + 2 * NOTCH_MIN;
  /** what the drive or parking takes of its side yard */
  const bandOf = (r: Row) => (r.parking === 'side' ? Math.max(PARK, parkArea / Dback) : r.lane && r.garage !== 'house' ? DRIVE : 0);
  /** how deep the cars asked for park, across what's there of the lot: from the street, or from its back */
  const parkDepth = (at: (deep: number) => Span) => (parkArea ? reaching(parkArea, PARK, D, x => { const [a, b] = at(x); return x * Math.max(0, b - a); }) : PARK);
  const inFront = parkDepth(x => meet(across(0, x), street)), inBack = parkDepth(x => across(D - Math.max(x, D - Dback) - 1, Dback - 1));

  // How large a footprint the coverage and floor area declared ask for, under N stories.
  const planLike = stem === 0 ? 'rectangle' : goesWith(['L'], planned) ? 'L' : 'T';
  /** a building's footprint, `wide` with the garage in it */
  const footprintOf = (plan: string, own: number, wide: number, deep: number) => {
    const ahead = aheadOf(plan, deep);
    return wide * (deep - ahead) + (plan === 'rectangle' ? 0 : stemWidth(plan, wide - own) * ahead);
  };
  /** how wide (or deep) a building of a footprint is, given the other */
  const solve = (footprint: number, other: number, of: (x: number) => number): number =>
    (footprint <= 0 ? 0 : !Number.isFinite(footprint) ? 999 : other <= 0 ? 999 : planLike === 'rectangle' ? footprint / other : reaching(footprint, 0.1, 999, of));
  // (a floor area that whole stories may miss is met by the footprint: how many of them is chosen first)
  const exact = !!floors && floors[0] > 0 && floors[1] < 2 * floors[0];
  const maxHeight = spanDeclared(says('layout.height'))?.[1] ?? Infinity, houseSays = says('building.style');
  const houseCounts = [...new Set(Object.entries(STYLES).filter(([name, x]) => !x.flat && goesWith([name], houseSays)).flatMap(([, x]) => x.stories))].filter(n => goesWith([n], says('body.stories'))).sort((x, y) => x - y);
  const counts: Span = !floors ? [1, 1] : P.house ? [houseCounts[0] ?? 1, houseCounts.at(-1) ?? 1] : storiesPossible(zone, says, Math.min(150, s.high, maxHeight));
  // (nearest a building of the usual height and footprint both: taller and larger alike, never a needle)
  const usually = P.house ? 2 : Math.max(1, P.height.fallback / usualStory(zone, says)), base = Math.min(P.wide, widest - 2 * YARD_MIN) * P.depth.fallback, likely = floors ? Math.sqrt(usually * floors[0] / base) : 1;
  const stories: (number | null)[] = exact ? (P.house ? houseCounts : Array.from({ length: Math.max(0, counts[1] - counts[0] + 1) }, (_, i) => counts[0] + i)).sort((x, y) => Math.abs(Math.log(x / likely)) - Math.abs(Math.log(y / likely)) || x - y) : [null];
  const footprintFor = (r: Row, N: number | null): Span | null => {
    if (!cover && !floors) return null;
    const shed = r.garage === 'detached' ? DRIVE * GARAGE.depth : 0, out: [number, number] = [0, Infinity];
    if (cover) { out[0] = cover[0] - shed; out[1] = cover[1] - shed; }
    if (floors) { out[0] = Math.max(out[0], floors[0] / (N ?? counts[1])); out[1] = Math.min(out[1], floors[1] / (N ?? counts[0])); }
    return out;
  };
  /** how much shallower the lot is where a garage behind the house stands, so it's never cut off by a slanted back */
  const slant = (lane: Row['lane'], [U0, U1]: Span) => {
    const us = lane === 'left' ? [U0, U0 + P.side.max + DRIVE] : [U1 - P.side.max - DRIVE, U1];
    return D - Math.min(...us.map(u => { const c = chord(s.poly, n, d, u); return c ? vf - c[0] : 0; }));
  };
  /** the parts of the lot's width, across [U0, U1] */
  /** How wide a building so deep can be, standing so far back: what the yards beside it leave (on an odd shape it differs from
   *  place to place); and where in a stretch of setbacks it can be so wide. */
  // (on the half meters a setback is drawn on)
  const steps = (t0: number, t1: number, n = 24) => (t1 > t0 ? [...new Set(Array.from({ length: n + 1 }, (_, i) => Math.min(t1, Math.ceil((t0 + ((t1 - t0) * i) / n) * 2 - 1e-6) / 2)))] : [t0]);
  const wideAt = (r: Row, t: number, deep: number) => {
    const at = acrossBuilding(t, deep), [body, a, b] = widthOf(r, at).map(p => heldTo(p, says(p.name)));
    return Math.min(body[1], at[1] - at[0] - a[0] - b[0]);
  };
  const roomy = (r: Row, deep: number, t0: number, t1: number, w: number): Span | null => { const ts = steps(t0, t1).filter(t => wideAt(r, t, deep) >= w - 0.01); return ts.length ? [ts[0], ts.at(-1)!] : null; };
  const widthOf = (r: Row, [U0, U1]: Span, N: number | null = null, deep: Span | null = null, parkable = Infinity): Part[] => {
    const W = U1 - U0;
    const own = r.garage === 'house' ? DRIVE : 0, least = Math.max(MIN_WIDE, stem) + own, band = bandOf(r);
    const yard = (side: 'left' | 'right'): Part => {
      const name = `layout.${side}-yard`, b = r.lane === side ? band : 0;
      if (side === 'left' ? wallL : wallR) return { name, possible: [0, 0], usual: [0, 0], step: 0.1 };
      const usual: Span = [P.side.min + b, P.side.max + b];
      // width to spare widens the yard away from the drive, or both alike
      const mid = (usual[0] + usual[1]) / 2, wider = (room: number) => (r.lane || wallL || wallR ? 0 : Math.max(0, room / 2 - mid));
      // the drive (or the garage it leads to) within the street, and enough of the house for its door
      const before = side === 'left' ? street[0] - U0 : U1 - street[1], beyondIt = side === 'left' ? street[1] - U0 : U1 - street[0];
      const drives = r.lane === side, own = drives && r.garage === 'house' ? DRIVE : 0;
      return { name, possible: [Math.max(YARD_MIN, drives ? before : 0) + b, Math.max(YARD_MIN + b, Math.min(W, beyondIt - (drives ? own : 0) - DOOR_ROOM))], usual, within: room => [usual[0] + wider(room), usual[1] + wider(room)], fallback: room => P.side.fallback + b + wider(room), step: 0.1 };
    };
    // as wide as what's built takes, and no wider than its cars can park
    const f = deep && footprintFor(r, N), sized: Span = f && deep ? meet([least, W], [solve(f[0], deep[1], x => footprintOf(planLike, own, x, deep[1])), solve(f[1], deep[0], x => footprintOf(planLike, own, x, deep[0]))]) : [least, W];
    const across: Part = { name: 'layout.building-width', possible: sized, usual: [least, wallL && wallR ? W : Math.max(least, Math.min(P.wide + own, parkable))], fallback: () => P.wide + own, step: 0.1 };
    return r.lane === 'right' || wallL ? [across, yard('right'), yard('left')] : [across, yard('left'), yard('right')];
  };
  const depths = new Map<string, Span>();
  const depthOfLot = (r: Row, N: number | null = null): Part[] => {
    // (a sparse lot's building never stands on the street)
    const front = r.parking === 'front', own = r.garage === 'house' ? DRIVE : 0, room = MIN_WIDE + own + bandOf(r) + (wallL ? 0 : P.side.min) + (wallR ? 0 : P.side.min);
    // It stands where the lot is wide enough for it; and where it has depth to spare, where it's comfortably so.
    const [opens, closes] = wideEnough(Math.min(room, widest)), easy = walls === 'none' && P.front[1] ? wideEnough(Math.min(0.7 * widest, Math.max(room, P.wide + 2 * P.side.fallback)))[0] : opens;
    const least = Math.max(front ? inFront + 2 : P.setback.min, Math.ceil(Math.min(easy, D - P.back - P.depth.min) * 2) / 2), most = front ? inFront + 8 : P.setback.max;
    const behind = r.parking === 'rear' ? inBack + 1 : r.garage === 'detached' ? GARAGE.gap + GARAGE.depth + 1 + slant(r.lane, across(least, D * 0.5)) : 0;
    const back: Span = [Math.max(r.garage === 'detached' ? Math.max(P.back, behind) : P.back + behind, D - closes), Infinity];
    // A building with depth to spare stands back by a share of it; a row lines up on its block's setback.
    const share = walls === 'none' ? P.front : [0, 0], wide = Math.min(P.wide, widthAt(least));
    // Its cars take their part of the depth: enough for a building over most of the width.
    const parked = (deep: number) => (needs && (front || r.parking === 'rear') ? 0.6 * needs * deep : 0), deepest = parked(1) ? (D - (front ? 2 + back[0] : least + P.back + 1)) / (1 + parked(1)) : Infinity;
    const firstBack = Math.max(front ? inFront + 2 : zone[0] === 'L' ? 1 : 0, opens);
    const setbackIn = (room: number): Span => {
      const deep = D - room, from = front ? Math.max(least, 2 + parked(deep)) : least, spare = Math.max(from, room - Math.max(back[0], front ? 0 : parked(deep) + P.back + 1)), hi = clamp(most, from, spare);
      const usual: Span = [from + share[0] * (spare - from), hi + share[1] * (spare - hi)];
      // (where the lot is wide enough for what's declared of its area)
      const at = f && f[0] > 0 ? roomy(r, deep, firstBack, room - behind, solve(f[0], deep, x => footprintOf(planLike, own, x, deep))) : null;
      if (!at) return usual;
      const both = meet(usual, at);
      return both[0] <= both[1] ? both : usual[1] < at[0] ? [at[0], at[0]] : [at[1], at[1]];
    };
    // As deep as what's built takes, at some width.
    const f = footprintFor(r, N);
    const key = `${r.parking} ${r.garage} ${r.lane} ${N}`, sized: Span = depths.get(key) ?? (() => {
      if (!f) return [stem ? 3 + BAR_MIN : 6, 200];
      const parts = widthOf(r, across(widestAt, widestAt)), held = parts.map(p => heldTo(p, says(p.name))), W = widthAt(widestAt);
      const w0 = Math.max(held[0][0], W - held[1][1] - held[2][1]), w1 = Math.min(held[0][1], W - held[1][0] - held[2][0]);
      let [lo, hi] = meet([stem ? 3 + BAR_MIN : 6, 200], [solve(f[0], w1, x => footprintOf(planLike, own, w1, x)), solve(f[1], w0, x => footprintOf(planLike, own, w0, x))]);
      const enough = (deep: number) => !f[0] || f[0] < 0 || steps(firstBack, D - deep - behind, 8).some(t => footprintOf(planLike, own, wideAt(r, t, deep), deep) >= f[0] - 0.05);
      // (on a half meter where it needn't be exact)
      if (w1 - w0 > 0.01) lo = Math.min(hi, Math.ceil(lo * 2 - 1e-6) / 2);
      while (lo < hi && !enough(lo)) lo = Math.floor(lo * 2 + 1) / 2;
      while (hi > lo && !enough(Math.min(hi, D))) hi = Math.ceil(Math.min(hi, D) * 2 - 1) / 2;
      return [lo, hi];
    })();
    depths.set(key, sized);
    return [
      { name: 'layout.building-depth', possible: sized, usual: [Math.max(P.depth.min, stem ? 3 + BAR_MIN : 0), Math.max(P.depth.min, Math.min(P.depth.max, deepest))], fallback: () => (P.square ? clamp(P.square * wide, P.depth.min, P.depth.max) : P.depth.fallback), step: 0.5 },
      { name: 'layout.setback', possible: [Math.max(front ? inFront + 2 : zone[0] === 'L' ? 1 : 0, opens), 200], usual: [least, Infinity], within: setbackIn,
        fallback: room => { const spare = Math.max(least, room - back[0]), sb = clamp(front ? inFront + 3 : P.setback.fallback, least, spare); return sb + (share[0] + share[1]) / 2 * (spare - sb); }, step: 0.5, follows: !!f },
      { name: 'layout.back-yard', possible: [behind, 200], usual: back, step: 0.5 },
    ];
  };
  /** across a building; a row's fills its lot from line to line, whatever a slanted back takes off it */
  const acrossBuilding = (t: number, deep: number) => across(t, t + (walls === 'none' ? deep : deep / 2));
  /** across where a building would stand, by what's declared of its depth, else at its least */
  const stands = (r: Row, N: number | null): Span => {
    const [body, front] = depthOfLot(r, N), low = (p: Part) => { const x = heldTo(p, says(p.name))[0]; return Number.isFinite(x) && says(p.name) !== undefined ? x : p.usual[0]; };
    const t = low(front), deep = low(body);
    // (what's declared of its area puts it where the lot is wide enough)
    if (!footprintFor(r, N)) return acrossBuilding(t, deep);
    const h = heldTo(front, says(front.name)), ts = steps(h[0], Math.min(h[1], D - deep), 8);
    return acrossBuilding(ts.reduce((b, x) => (wideAt(r, x, deep) > wideAt(r, b, deep) + 1e-6 ? x : b), ts[0]), deep);
  };
  // (under the first number of stories it usually fits, else the first it fits at all)
  const fitting = rows.flatMap(r => {
    let first: { r: Row; N: number | null; usual: boolean } | null = null;
    for (const N of stories) {
      const at = stands(r, N), along = depthOfLot(r, N), t = adds(D, along, says);
      if (!t.possible) continue;
      const w = adds(at[1] - at[0], widthOf(r, at, N, heldTo(along[0], says(along[0].name))), says);
      if (!w.possible) continue;
      if (w.usual && t.usual) return [{ r, N, usual: true }];
      first ??= { r, N, usual: false };
    }
    return first ? [first] : [];
  });
  const plain: Row = { parking: 'none', garage: 'none', lane: null };
  // Smaller than its zone ever builds: only because something was declared.
  if (!fitting.some(x => x.usual) && !FOOTPRINT_PARTS.some(name => says(name) !== undefined)) return k.refuse(adds(D, depthOfLot(plain), says).usual ? SMALL.wide(widest) : SMALL.deep(D));
  /** the answers to one column that still go with what's settled of the others, and what's declared of the rest */
  const column = (name: 'parking' | 'garage' | 'lane', settled: Partial<Row>, weight: (v: string) => number): Candidates => {
    const names = { parking: 'layout.parking', garage: 'layout.garage', lane: 'layout.drive-side' } as const;
    const open = fitting.filter(({ r }) => (Object.keys(names) as (keyof Row)[]).every(c => (c in settled ? r[c] === settled[c] : c === name || r[c] === null || goesWith([r[c]!], says(names[c])))));
    const values = [...new Set(open.map(x => x.r[name]!))];
    return { values: values.map(value => (open.some(x => x.usual && x.r[name] === value) ? { value, weight: weight(value) } : { value, weight: weight(value), unusual: true })) };
  };
  const places = column('parking', {}, p => P.parking[p as typeof PARKING[number]] ?? (p === 'none' ? 0 : 1));
  if (none(places)) return k.refuse(SMALL.wide(widest));
  const parking = String(k.decide('layout.parking', places));
  const garage = parking === 'drive' && P.house ? String(k.decide('layout.garage', column('garage', { parking }, g => (g === 'none' ? 0.5 : 1)))) : P.house ? 'none' : null;
  // A side street (a corner lot) is where parking goes: beside it, or reached from it.
  const middle = (() => { const [a, b] = across(D * 0.25, D * 0.5); return (a + b) / 2; })();
  const sideStreet = (dir: P2) => beyond(s, point(middle, D * 0.5), dir).side.facing in RANK;
  const onStreet: Record<string, boolean> = { left: sideStreet(neg(d)), right: sideStreet(d) };
  const lane = parking === 'none' || parking === 'front' ? null : String(k.decide('layout.drive-side', column('lane', { parking, garage }, x => (onStreet[x] && parking !== 'drive' ? 3 : 1)))) as 'left' | 'right';

  // The two sums, each part the real distance.
  const settled: Row = { parking, garage, lane }, N = fitting.find(x => x.r.parking === parking && x.r.garage === garage && x.r.lane === lane)?.N ?? null;
  const along = settle(k, D, depthOfLot(settled, N), SMALL.deep(D));
  const front = along['layout.setback'], deep = along['layout.building-depth'], end = front + deep;
  const [U0, U1] = acrossBuilding(front, deep), W = U1 - U0;
  // Where cars may park: as much of its yard as there is.
  const byStreet = (x: Shape) => byU(x, street[0] <= at0u ? -Infinity : street[0], street[1] >= at1u ? Infinity : street[1]);
  const yardFor = (x: number): Shape => (parking === 'front' ? byStreet(byDepth(s, 0, x)) : byDepth(s, end, end + x)), size = (x: Shape) => (isEmpty(x) ? 0 : Math.abs(area(x.poly)));
  const holds = parking === 'front' ? size(yardFor(front - 2)) : parking === 'rear' ? size(yardFor(D)) : 0;
  const widths3 = settle(k, W, widthOf(settled, [U0, U1], N, [deep, deep], needs ? (parking === 'side' ? PARK * Dback : holds) / (needs * deep) : Infinity), SMALL.wide(W));
  const left = widths3['layout.left-yard'], right = widths3['layout.right-yard'], own = garage === 'house' ? DRIVE : 0, wide = widths3['layout.building-width'] - own;

  let plan = 'rectangle';
  if (P.house && walls === 'none') {
    const plans = [{ value: 'rectangle', weight: 3 }];
    // (a stem's door must come out to the street)
    const straight = U0 + left >= street[0] - 1e-6 && U1 - right <= street[1] + 1e-6;
    if (straight && deep >= 3 + BAR_MIN && wide >= STEM_MIN + NOTCH_MIN) plans.push({ value: 'L', weight: 1 });
    if (straight && deep >= 3 + BAR_MIN && wide >= STEM_MIN + 2 * NOTCH_MIN) plans.push({ value: 'T', weight: 1 });
    // (one that still covers what's declared)
    const f = footprintFor(settled, N), held = f ? plans.filter(p => { const x = footprintOf(p.value, own, wide + own, deep); return x >= f[0] - 0.004 * A && x <= f[1] + 0.004 * A; }) : plans;
    plan = String(k.decide('layout.plan', { values: held.length ? held : plans }));
  }
  const ahead = aheadOf(plan, deep), footprint = footprintOf(plan, own, wide + own, deep);

  // How many stories a floor area declared leaves it, and its parking, where the building is made to fit that.
  let sees: SeesDeclared = says, storied = 0;
  if (P.house && floors) {
    const fit = houseCounts.filter(x => x * footprint >= floors[0] - 0.01 * A && x * footprint <= floors[1] + 0.01 * A);
    if (!fit.length) return k.refuse(`no number of stories makes that floor area over ${footprint.toFixed(0)} m\u00b2`);
    storied = Number(k.decide('body.stories', { values: fit.map(value => ({ value })), follows: true }));
    sees = name => (name === 'body.stories' ? storied : says(name));
  }
  const limits: StoryLimit[] = [];
  if (!P.house && floors) limits.push({ per: () => footprint, span: [floors[0] - 0.01 * A, floors[1] + 0.01 * A], firm: true });
  if (needs && parking !== 'none') limits.push({ per: use => 0.8 * spacesPer(zone, use) * SPACE * footprint, span: [0, parking === 'side' ? PARK * Dback : holds], firm: false });
  let hc = heightFor(zone, P.height, s.high, sees, P.house ? Math.min(12, Math.max(wide, deep)) : undefined);
  if (!hc) return k.refuse('no room for a building');
  if (limits.length) {
    const span = heightsWithin(zone, says, limits);
    if (span) hc = heightIn(hc, span);
    else if (floors) return k.refuse(`no number of stories makes that floor area over ${footprint.toFixed(0)} m\u00b2`);
  }
  if (none(hc)) return k.refuse('no room for a building');
  const height = Number(k.decide('layout.height', hc));
  // The stories in it, for its parking to match (a house's are its own: its parking is its drive).
  const built = P.house ? null : settleStories(k, zone, height, limits);
  if (built) storied = built.counts.reduce((t, c) => t + c, 0);
  // What it comes to.
  const most = Math.min(1, D * widest / A);
  k.left('layout.coverage', round3((footprint + (garage === 'detached' ? DRIVE * GARAGE.depth : 0)) / A), { min: 0.01, max: round3(most), step: 0.01 }, 0.011);
  if (storied) k.left('layout.floor-area-ratio', round3(footprint * storied / A), { min: 0.01, max: round3(most * (P.house ? 3 : storiesPossible(zone, says, Math.min(150, s.high))[1])), step: 0.05 }, 0.011);
  // Lawn or paving around the building.
  const grounds = P.plaza ? String(k.decide('layout.grounds', { values: [{ value: 'plaza', weight: P.plaza.plaza }, { value: 'yard', weight: P.plaza.yard }] })) : 'yard';

  // Bands across, from the left (seen from the street: low u). The drive or parking stands in its yard, against the building.
  const band = bandOf(settled), strip = band || (lane ? DRIVE : 0);
  const yl = left - (lane === 'left' ? band : 0), yr = right - (lane === 'right' ? band : 0);
  const widths: [string, number][] = [];
  if (yl > 1e-6) widths.push(['yard', yl]);
  if (lane === 'left') widths.push(['lane', strip]);
  widths.push(['house', wide]);
  if (lane === 'right') widths.push(['lane', strip]);
  if (yr > 1e-6) widths.push(['yard', yr]);
  const cuts: number[] = [];
  widths.slice(0, -1).reduce((u, [, w]) => { cuts.push(u + w); return u + w; }, U0);
  const bounds = (j: number) => [j ? cuts[j - 1] : -Infinity, j < cuts.length ? cuts[j] : Infinity] as const;
  const at = (what: string) => bounds(widths.findIndex(([x]) => x === what));

  // Fences along lot lines that aren't streets (houses): the back, and the sides without a party wall.
  let rest = s;
  if (P.house) {
    const lines = s.sides.map((x, i) => ({ i, x, ax: sideAxes(s.poly, i) })).filter(l => !(l.x.facing in RANK) && l.ax.L > 1);
    const backs = lines.filter(l => dot(l.ax.n, n) < -0.5);
    const sides = lines.filter(l => Math.abs(dot(l.ax.n, n)) <= 0.5 && !(dot(l.ax.n, d) < 0 ? wallL : wallR));
    const fences = [{ value: 'none' }, ...(backs.length ? [{ value: 'back' }] : []), ...(backs.length && sides.length ? [{ value: 'back-and-sides' }] : [])];
    const fenced = String(k.decide('layout.fence', { values: fences }));
    for (const l of fenced === 'none' ? [] : fenced === 'back' ? backs : [...backs, ...sides]) {
      const j = toward(rest, l.ax.n);
      if (j < 0) continue;
      const { front: along, back: inner } = inset(rest, j, FENCE);
      fence(k, along, l.ax.n);
      rest = inner;
    }
  }

  // The building's band, and where its door is.
  const [h0, h1] = at('house'), r0 = Number.isFinite(h0) ? h0 : U0, r1 = Number.isFinite(h1) ? h1 : U1;
  const doorU = plan === 'L' ? (lane === 'left' ? r1 - stemWidth(plan, wide) / 2 : r0 + stemWidth(plan, wide) / 2) : clamp((r0 + r1) / 2, Math.min(r1 - DOOR_ROOM / 2, street[0] + PATH), Math.max(r0 + DOOR_ROOM / 2, street[1] - PATH));
  /** pieces across x, of kinds in order, cut at u */
  const lay = (x: Shape, kinds: string[], cuts: number[]) =>
    kinds.forEach((kind, i) => { const lo = i ? cuts[i - 1] : -Infinity, hi = i < cuts.length ? cuts[i] : Infinity; if (hi > lo) k.add(kind, byU(x, lo, hi)); });
  // Parking: as many cars as the building's floor area needs, or as fit, and always reaching the street, itself or by the
  // drive. Its yard is filled a row deep, deeper where that's not enough.
  const room0 = { min: 0, max: Math.max(0, Math.floor((D - 8) * widest / SPACE)), step: 1 };
  const park = (cap: number): number => {
    const want = built!.parts.reduce((t, p, i) => t + footprint * built!.counts[i] * spacesPer(zone, p.use), 0);
    const c = spacesFor(want, cap, !!cars);
    if (none(c) || c.max < asked) return k.refuse(`no room to park ${Math.max(1, asked)} cars`);
    return SPACE * Number(k.decide('layout.parking-spaces', c, room0));
  };
  if (!P.house && parking === 'none') k.left('layout.parking-spaces', 0, room0);
  let core = rest;
  if (parking === 'front') {
    // across the front, centered on the building
    const need = park(holds), fd = reaching(need, Math.min(PARK, front - 2), front - 2, x => size(yardFor(x))), strip = yardFor(fd);
    const s0 = Math.max(at0u, street[0]), s1 = Math.min(at1u, street[1]), c = (r0 + r1) / 2;
    const over = (w: number): [number, number] => { const lo = clamp(c - w / 2, s0, Math.max(s0, s1 - w)); return [lo <= at0u + 0.01 ? -Infinity : lo, lo + w >= at1u - 0.01 ? Infinity : lo + w]; };
    const [p0, p1] = over(reaching(need, Math.min(6, s1 - s0), s1 - s0, w => size(byU(strip, ...over(w)))));
    lay(byDepth(rest, 0, fd), [grounds, 'parking', grounds], [p0, p1]);
    core = byDepth(rest, fd, Infinity);
  }
  // Parking behind a corner lot's building is reached from the side street, running out to it: no
  // drive along the street.
  const [b0, b1] = chord(s.poly, d, n, vf - Math.min(end + PARK / 2, D - at0)) ?? [U0, U1];
  const fromSide = parking === 'rear' && !!lane && beyond(s, point((b0 + b1) / 2, end + PARK / 2), lane === 'left' ? neg(d) : d).side.facing in RANK;
  if (parking === 'rear') {
    // behind the building, from the drive (or the side street) across as far as it needs, past the drive too if it must
    const need = park(holds), rd = reaching(need, PARK, D - end, x => size(yardFor(x))), yard = yardFor(rd), [g0, g1] = at('lane');
    // (the drive must come out in it: a slanted back may leave no lot behind the drive)
    const behindDrive = chord(s.poly, d, n, vf - Math.min(end + 0.1, D - at0));
    if (!fromSide && (!behindDrive || Math.min(behindDrive[1], g1) - Math.max(behindDrive[0], g0) < DRIVE / 2)) return k.refuse('its parking is cut off from its drive');
    const from = fromSide ? null : lane === 'left' ? Math.max(g0, at0u) : Math.min(g1, at1u), wR = at1u - at0u;
    const over = (w: number): [number, number] => {
      const lo = lane === 'left' ? Math.min(from ?? at0u, at1u - w) : Math.max(at0u, (from ?? at1u) - w), hi = lane === 'left' ? lo + w : Math.max(from ?? at1u, at0u + w);
      return [lo <= at0u + 0.01 ? -Infinity : lo, hi >= at1u - 0.01 ? Infinity : hi];
    };
    // (it takes the drive's own width at least)
    const [p0, p1] = over(reaching(need, Math.min(PARK, wR), wR, w => size(byU(yard, ...over(w)))));
    lay(byDepth(core, end, end + rd), [grounds, 'parking', grounds], [p0, p1]);
    k.add(grounds, byDepth(core, end + rd, Infinity));
    core = byDepth(core, 0, end);
  }
  // A rear path only where it leads somewhere: the lot's back faces a street or open land.
  const behind = beyond(s, point(doorU, end), neg(n)).side.facing;
  const rearPath = walls !== 'none' && parking !== 'rear' && Dback - end >= 3 && (behind in RANK || behind === 'open')
    && k.decide('layout.rear-path', { values: [{ value: false, weight: 2 }, { value: true, weight: 1 }] }) === true;
  // A garden (the owner, 2026-12-12): a small plot by the back door beside a path, or a square on its
  // own in the back yard, perhaps with a path to it; never the whole back yard.
  const room = Dback - end, onLeft = doorU - PATH / 2 - r0, onRight = r1 - doorU - PATH / 2;
  let garden = 'no';
  if (zone.includes('R') && parking !== 'rear') {
    const gardens = [{ value: 'no', weight: 2 }];
    if (room >= 4 && Math.max(onLeft, onRight) >= 3) gardens.push({ value: 'by-house', weight: 1 });
    if (!rearPath && room >= 7 && r1 - r0 >= 5) gardens.push({ value: 'back', weight: 1 });
    garden = String(k.decide('layout.garden', { values: gardens }));
  }

  // The building's band: front yard (with the path), the building, the back yard.
  const B = byU(core, h0, h1);
  const walk = (x: Shape, kind: string) => lay(x, [kind, 'path', kind], [doorU - PATH / 2, doorU + PATH / 2]);
  walk(byDepth(B, 0, front), grounds);
  /** where a path leaves the back of the building, if one does */
  let backU: number | null = rearPath || parking === 'rear' ? doorU : null;
  if (garden === 'by-house') {
    const gd = clamp(0.4 * room, 2.5, 5), toLeft = onLeft >= onRight, gw = Math.min(6, Math.max(onLeft, onRight) - 0.5);
    const near = byDepth(B, end, end + gd), p0 = doorU - PATH / 2, p1 = doorU + PATH / 2;
    if (toLeft) lay(near, [grounds, 'garden', 'path', grounds], [p0 - gw, p0, p1]);
    else lay(near, [grounds, 'path', 'garden', grounds], [p0, p1, p1 + gw]);
    if (rearPath) walk(byDepth(B, end + gd, Infinity), grounds);
    else k.add(grounds, byDepth(B, end + gd, Infinity));
    backU = doorU;
  } else if (garden === 'back') {
    const g = Number(k.decide('layout.garden-size', range(3, Math.min(8, room - 3, r1 - r0 - 2), 5)!));
    const gt = end + clamp((room - g) * 0.6, 1.5, room - g - 1.5), gc = clamp(doorU, r0 + 1 + g / 2, r1 - 1 - g / 2);
    const toIt = k.decide('layout.garden-path', { values: [{ value: true, weight: 1 }, { value: false, weight: 1 }] }) === true;
    if (toIt) { lay(byDepth(B, end, gt), [grounds, 'path', grounds], [gc - PATH / 2, gc + PATH / 2]); backU = gc; }
    else k.add(grounds, byDepth(B, end, gt));
    lay(byDepth(B, gt, gt + g), [grounds, 'garden', grounds], [gc - g / 2, gc + g / 2]);
    k.add(grounds, byDepth(B, gt + g, Infinity));
  } else if (rearPath) walk(byDepth(B, end, Infinity), grounds);
  else k.add(grounds, byDepth(B, end, Infinity));
  const parts: Shape[] = [];
  if (plan === 'rectangle') parts.push(byDepth(B, front, end));
  else {
    const ahead0 = byDepth(B, front, front + ahead), sw = stemWidth(plan, wide);
    parts.push(byDepth(B, front + ahead, end));
    const [s0, s1] = plan === 'T' ? [doorU - sw / 2, doorU + sw / 2] : lane === 'left' ? [r1 - sw, r1] : [r0, r0 + sw];
    parts.push(byU(ahead0, s0, s1));
    k.add(grounds, byU(ahead0, -Infinity, s0));
    k.add(grounds, byU(ahead0, s1, Infinity));
  }

  // The lane's band: a drive (to a garage, or to parking behind), or parking beside the building.
  let toHouse: P2 | null = null;
  if (lane) {
    const [g0, g1] = at('lane'), V = byU(core, g0, g1), mid = (g0 + g1) / 2;
    if (parking === 'side') {
      // beside the building from the street, as long as it needs
      const need = park(size(V)), L = reaching(need, Math.min(PARK, D), D, x => size(byDepth(V, 0, x)));
      k.add('parking', byDepth(V, 0, L)); k.add(grounds, byDepth(V, L, Infinity));
    }
    else if (parking === 'rear') k.add(fromSide ? grounds : 'drive', V);
    else if (garage === 'house') {
      k.add('drive', byDepth(V, 0, front + ahead));
      parts.push(byDepth(V, front + ahead, end));
      k.add(grounds, byDepth(V, end, Infinity));
      toHouse = point(mid, front + ahead);
    } else if (garage === 'detached') {
      const g = end + GARAGE.gap;
      k.add('drive', byDepth(V, 0, g));
      const plot = byDepth(V, g, g + GARAGE.depth);
      if (plot.poly.length !== 4 || Math.abs(area(plot.poly)) < 0.99 * DRIVE * GARAGE.depth) k.refuse('the lot is cut off where its garage would stand');
      let box = faced(fresh(plot), s);
      box = withDoor(box, point(mid, g), n, GARAGE_DOOR, 'vehicle', false);
      const [low, high] = splitHeight(box, [k.plinth + GARAGE.height, '1r']);
      k.add(BUILDING, low, { 'layout.role': 'garage' });
      k.add('void', high);
      k.add(grounds, byDepth(V, g + GARAGE.depth, Infinity));
    } else {
      const t = front + deep * 0.6;
      k.add('drive', byDepth(V, 0, t));
      k.add(grounds, byDepth(V, t, Infinity));
    }
  }

  // Side yards.
  for (const [j, [what]] of widths.entries()) if (what === 'yard') k.add(grounds, byU(core, ...bounds(j)));

  // The building: one piece of its parts, facing what lies beyond the yards, with its doors.
  let house = faced(group(parts.filter(p => !isEmpty(p)).map(fresh)), s);
  house = withDoor(house, point(doorU, front), n, DOOR, 'pedestrian', true);
  if (toHouse) house = withDoor(house, toHouse, n, GARAGE_DOOR, 'vehicle', false);
  if (backU !== null) house = withDoor(house, point(backU, end), neg(n), DOOR, 'pedestrian', false);
  const [low, high] = splitHeight(house, [k.plinth + height, '1r']);
  k.add(BUILDING, low, { 'layout.role': 'main' });
  k.add('void', high);
};

/** How an M lot is filled (2026-12-12-m-zone-fills-design.md): a decision like any other. */
export const FILLS = ['perimeter', 'bars', 'strip', 'box', 'campus'] as const;
type Fill = typeof FILLS[number];
const M_FILLS: Record<string, Partial<Record<Fill, number>>> = {
  MR: { perimeter: 2, bars: 2, campus: 1 },
  MCR: { perimeter: 3, box: 1 },
  MC: { strip: 3, box: 2, campus: 1 },
  MO: { box: 2, campus: 2, bars: 1 },
};
/** heights, m: apartments 3–6 stories, offices 2–6, a mall 1–3; strip malls, pads and small shops 1–2 */
const M_HEIGHT: Record<string, Range> = {
  MR: { min: 10, max: 20, fallback: 14 }, MCR: { min: 10, max: 20, fallback: 14 },
  MC: { min: 5, max: 14, fallback: 8 }, MO: { min: 7, max: 20, fallback: 12 },
};
/** an M building's setback before any depth to spare, and the planted strip between the street and parking, m */
const M_SETBACK = 4;
const LOW: Range = { min: 4, max: 8, fallback: 5 };
const M_PARKING: Record<string, Record<string, number>> = {
  MR: { rear: 1, side: 1, around: 1, front: 1, none: 1 }, MCR: { rear: 1, front: 1, none: 1 },
  MC: { front: 3, rear: 1, around: 2, none: 0.5 }, MO: { front: 2, rear: 1, side: 1, around: 2, none: 1 },
};
/** an apartment or office slab's depth, m */
const SLAB = { min: 12, max: 18, fallback: 14 };
/** a pad building at a strip mall's street corner, a courtyard's least width, a campus building's least
 *  width, m */
const PAD = 14, COURT = 12, CAMPUS_MIN = 15, GAP_MIN = 12;
/** a two-way drive, and a driveway through the front strip, m */
const LANE = 6.5, ENTRY = 7;
/** campus grids by count: rows × columns, the first that fits */
const GRIDS: Record<number, [number, number][]> = { 2: [[1, 2], [2, 1]], 3: [[1, 3]], 4: [[2, 2]], 6: [[2, 3]] };

/** The lot in its front's frame: u along the front, t back from it. */
interface Frame {
  zone: string; d: P2; n: P2; vf: number; D: number; U0: number; U1: number; W: number;
  /** where the street runs along the front */
  street: Span;
  byU(x: Shape, lo: number, hi: number): Shape;
  byDepth(x: Shape, t0: number, t1: number): Shape;
  point(u: number, t: number): P2;
}
/** A piece of building b: across [u0, u1], over [t0, t1] back from the front line. */
interface Piece { u0: number; u1: number; t0: number; t1: number; b: number }

/** An M lot filled by one of the schemes: buildings as rectangles in the lot's frame, and the ground
 *  labeled around them; the lot is cut on every line they make, row by row, so the pieces tile it. */
function fill(s: Shape, k: RuleKit, F: Frame): void {
  const { zone, n, vf, U0, U1, W, byU, byDepth, point } = F;
  // the depth the lot holds across its width: to its nearest back corner
  const Dfull = Math.min(F.D, ...s.poly.map(p => vf - dot(p, n)).filter(t => t > F.D / 2));
  const says = (name: string) => k.declared(name);
  // A drive to parking behind runs down the side of the lot, the left if it reaches there: a lot narrowing at the back cuts it off.
  const back = chord(s.poly, F.d, n, vf - (Dfull - BACK_MIN)), reachesOn = { left: !!back && back[0] <= U0 + 0.5 && F.street[0] <= U0 + 0.5, right: !!back && back[1] >= U1 - 0.5 && F.street[1] >= U1 - 0.5 };
  const laneReaches = reachesOn.left || reachesOn.right, laneOn = reachesOn.left || !reachesOn.right ? 'left' : 'right', laneYard = `layout.${laneOn}-yard`;
  /** the least of a part, usually `usual`, with what's declared of it */
  const low = (name: string, usual: number) => { const h = heldTo({ name, possible: [0, 200], usual: [0, 0], step: 1 }, says(name)); return says(name) === undefined || h[0] > h[1] ? usual : h[0]; };
  /** parking stands in a yard: whether what's declared of it leaves the room, and how much more depth that takes */
  const holds = (name: string, least: number) => { const h = heldTo({ name, possible: [least, 200], usual: [0, 0], step: 1 }, says(name)); return h[0] <= h[1]; };
  const costs = (name: string, least: number) => (says(name) === undefined ? least : Math.max(0, least - low(name, 0)));
  // Parking (2026-12-29-how-much-is-built-design.md): the cars asked for, or room for what the usual building needs.
  const cars = spanDeclared(says('layout.parking-spaces')), asked = cars ? Math.ceil(cars[0] - 1e-6) : 0, parkArea = asked * SPACE, A = lotArea(s, k);
  const inFront = Math.max(2 * PARK, (parkArea + (zone === 'MC' ? 2 * PAD * PAD : 0)) / W), inBack = Math.max(PARK, parkArea / (0.95 * W)), beside = Math.max(PARK, parkArea / (0.6 * Dfull));
  const before = costs('layout.setback', inFront), behindIt = costs('layout.back-yard', inBack + 1);
  const canBe = { front: holds('layout.setback', inFront), rear: holds('layout.back-yard', inBack + 1) && holds(laneYard, LANE + 2), side: holds('layout.left-yard', beside + YARD_MIN) };
  const yards = low('layout.left-yard', 3) + low('layout.right-yard', 3), wLow = Math.max(0, LANE + 2 - low(laneYard, 3));
  /** how wide and deep what's built may be, with the least yards round it (they're settled once its scheme is) */
  const most = Math.min(W - yards, heldTo({ name: '', possible: [0, W], usual: [0, 0], step: 1 }, says('layout.building-width'))[1]);
  if (most < 14) return k.refuse(SMALL.wide(W));
  // and a drive to parking behind must reach it: a lot narrowing at the back on the left would cut it off
  /** where driveways cross the front strip (centers), and how far back the side lane runs */
  let entries: number[] = [], laneTo: number | null = null;
  const spread = (m: number) => { const a = Math.max(U0, F.street[0]), b = Math.min(U1, F.street[1]); return Array.from({ length: m }, (_, i) => a + (b - a) * (i + 1) / (m + 1)); };
  /** the depth buildings and parking may take, between the least setback and back yard */
  const Db = Dfull - low('layout.setback', M_SETBACK) - low('layout.back-yard', BACK_MIN);
  if (Db < SLAB.min) return k.refuse(SMALL.deep(Dfull));

  /** with both declared, what's built takes all that's between them: one building's to do, not several's */
  const filled = ['layout.setback', 'layout.back-yard'].every(name => typeof says(name) === 'number');
  const wideCampus = Db >= 2 * CAMPUS_MIN + GAP_MIN ? CAMPUS_MIN : 2 * CAMPUS_MIN + GAP_MIN;
  /** the least width each scheme takes */
  const takes: Record<Fill, number> = { box: Math.min(20, most), perimeter: 2 * SLAB.min + COURT, bars: 30, strip: 40, campus: wideCampus };
  const fits: Record<Fill, boolean> = {
    box: true,
    perimeter: most >= takes.perimeter && Db >= SLAB.min + COURT,
    bars: !filled && most >= takes.bars && Db >= 2 * SLAB.min + GAP_MIN,
    strip: canBe.front && most >= takes.strip && Db >= 15 + before,
    campus: !filled && most >= takes.campus && Db >= CAMPUS_MIN,
  };
  // Where each can park: apartments mostly take one that does.
  const rear: Record<string, boolean> = { box: canBe.rear && laneReaches && Db - behindIt >= SLAB.min && most - wLow >= 20, bars: canBe.rear && laneReaches && Db - 2 * SLAB.min - GAP_MIN >= behindIt && most - wLow >= 30, perimeter: canBe.rear && laneReaches && Db - SLAB.min - COURT >= behindIt && most - wLow >= 2 * SLAB.min + COURT };
  const front = canBe.front && Db - before >= SLAB.min, fw = M_FILLS[zone] ?? { box: 1 }, homes = zone.includes('R');
  const parksAt = (x: Fill) => rear[x] || x === 'campus' || (x === 'box' && front) || (x === 'bars' && canBe.side && most - PARK >= 30);
  const could = FILLS.filter(x => fits[x] && (fw[x] || x === 'box')), someParks = homes && could.some(x => fw[x] && parksAt(x));
  const scheme = String(k.decide('layout.fill', { values: could.map(x => ({ value: x, weight: (fw[x] ?? 0) * (someParks && !parksAt(x) ? 0.1 : 1) })) })) as Fill;
  const H = scheme === 'strip' || (scheme === 'campus' && zone === 'MC') ? LOW : M_HEIGHT[zone] ?? M_HEIGHT.MO;
  /** m² of parking a square meter of footprint needs, under a building of the usual height */
  const needs = cars ? 0 : 0.8 * parkingPer(zone, partsFor(zone, says), usualCounts(zone, says, H.fallback));
  /** how deep a yard across the lot parks a footprint's cars */
  const yardOf = (footprint: number) => (needs * footprint) / (0.95 * W);
  /** The height and its stories: no more than the parking there is allows, where there is any. */
  let height = 0, floor: number[] = [], under: ReturnType<typeof settleStories>['parts'] = [];
  const rise = (footprint: number, room: number) => {
    const limits: StoryLimit[] = room && !cars ? [{ per: use => 0.8 * spacesPer(zone, use) * SPACE * footprint, span: [0, room], firm: false }] : [];
    let hc = heightFor(zone, H, s.high, says);
    const span = hc && limits.length ? heightsWithin(zone, says, limits) : null;
    if (hc && span) hc = heightIn(hc, span);
    if (!hc || none(hc)) return k.refuse('no room for a building');
    height = Number(k.decide('layout.height', hc));
    ({ parts: under, counts: floor } = settleStories(k, zone, height, limits));
  };
  const grounds = String(k.decide('layout.grounds', { values: zone === 'MR' ? [{ value: 'yard', weight: 2 }, { value: 'plaza', weight: 1 }] : [{ value: 'plaza', weight: 1 }, { value: 'yard', weight: 1 }] }));
  /** parking among what the scheme allows, the lot fits and the zone weighs */
  const parkingOf = (allowed: Record<string, boolean>) => {
    const w = M_PARKING[zone] ?? { none: 1 };
    const some = Object.keys(allowed).filter(p => p !== 'none' && allowed[p] && (w[p] !== undefined || asked) && (!cars || cars[1] >= 1)).map(p => ({ value: p, weight: w[p] ?? 1 }));
    // (apartments go without about one time in ten)
    const v = asked ? some : [...some, { value: 'none', weight: zone.includes('R') ? some.reduce((t, x) => t + x.weight, 0) / 9 : w.none ?? 0 }];
    if (!v.length) return k.refuse(`no room to park ${asked} cars`);
    return String(k.decide('layout.parking', { values: v }));
  };

  const pieces: Piece[] = [], heights: number[] = [], extraU: number[] = [], extraT: number[] = [];
  let label: (u: number, t: number) => string = () => grounds;
  let u0 = U0, u1 = U1, Wb = W;
  // Beside, a band as wide as two slabs' cars take over the depth they reach.
  const slabs = 2 * SLAB.fallback * needs, sideBand = Math.max(beside, Math.min(slabs * (W - 6) / (0.75 * Dfull + slabs), most - 30));
  /** the parking: its area up to a line `at`, from the street's or the building's side of its yard */
  interface Yard { from: number; to: number; least: number; area(at: number): number }
  let park = null as Yard | null, cutAt = Infinity;
  const parkable = () => { const y = park as Yard | null; return y ? y.area(y.to) : 0; };
  const size = (t0: number, t1: number, a = -Infinity, b = Infinity) => { const x = byU(byDepth(s, t0, t1), a, b); return isEmpty(x) ? 0 : Math.abs(area(x.poly)); };
  /** what buildings take of a stretch of depth */
  const taken = (t0: number, t1: number) => pieces.reduce((t, p) => t + Math.max(0, Math.min(t1, p.t1) - Math.max(t0, p.t0)) * (p.u1 - p.u0), 0);
  /** The width: what's built, and the yards beside it, one with the drive to parking behind (the left with parking beside). */
  const across = (parking: string) => {
    const by = parking === 'rear' ? laneOn : 'left';
    const lane = parking === 'rear' ? LANE + 2 : parking === 'side' ? beside + YARD_MIN : YARD_MIN, need = takes[scheme];
    const usual: Span = parking === 'rear' ? [LANE + 2, 12] : parking === 'side' ? [sideBand + 3, sideBand + 12] : [3, 12];
    const r = settle(k, W, [
      { name: 'layout.building-width', possible: [need, W], usual: [need, W], fallback: () => W - usual[0] - 5, step: 0.5 },
      { name: `layout.${by}-yard`, possible: [lane, W], usual, fallback: () => usual[0] + 1, step: 0.5 },
      { name: `layout.${by === 'left' ? 'right' : 'left'}-yard`, possible: [YARD_MIN, W], usual: [3, 12], step: 0.5 },
    ], SMALL.wide(W));
    u0 = U0 + r['layout.left-yard']; Wb = r['layout.building-width']; u1 = u0 + Wb;
  };
  /** The depth: that of the buildings (`T`, or the part of the sum it is), their setback (with `ahead` of parking in it), and the back yard with any parking behind.
   *  With depth to spare they stand back by a share of it. Returns where they start and how deep they are. */
  const along = (T: number | Part, parking: string, ahead: number, [lo, hi]: Span, atBack = false, footprint = (deep: number) => deep * Wb) => {
    const behind = parking === 'rear' ? inBack + 1 : 0, yard = behind + BACK_MIN;
    // what its cars take of the depth, in front or behind
    const cars = (room: number) => yardOf(footprint(typeof T === 'number' ? T : Dfull - room)), front = (room: number) => (ahead ? Math.max(ahead, cars(room)) : 0), least = (room: number) => M_SETBACK + front(room);
    const spare = (room: number) => Math.max(0, room - least(room) - (behind ? Math.max(behind, cars(room) + 1) : BACK_MIN));
    const setback: Part = { name: 'layout.setback', possible: [ahead, 200], usual: [Math.min(2, M_SETBACK) + ahead, Infinity],
      within: room => (hi ? [least(room) + lo * spare(room), least(room) + hi * spare(room)] : [2 + front(room), Math.max(2, Math.min(8, 4 + spare(room))) + front(room)]), fallback: room => least(room) + (lo + hi) / 2 * spare(room), step: 0.5 };
    const rear: Part = { name: 'layout.back-yard', possible: [behind, 200], usual: [behind ? behind : BACK_MIN, atBack ? yard + 3 : Infinity], fallback: () => yard, step: 0.5 };
    const round = atBack ? [rear, setback] : [setback, rear];
    const r = typeof T === 'number' ? settle(k, Dfull - T, round, SMALL.deep(Dfull)) : settle(k, Dfull, [T, ...round], SMALL.deep(Dfull));
    return { t0: r['layout.setback'], deep: r['layout.building-depth'] };
  };

  /** parking behind the buildings, or before them */
  const behind = (t: number) => { park = { from: t, to: F.D, least: t + PARK, area: x => size(t, x) }; };
  const ahead0 = (t: number) => { const edge = Math.min(M_SETBACK, t); park = { from: t, to: edge, least: Math.max(edge, t - PARK), area: x => size(x, t) - taken(x, t) }; };

  if (scheme === 'box') {
    // One big building over 35–60% of the lot, centered in the depth it has to spare.
    const parking = parkingOf({ front: front && !(homes && rear.box), rear: rear.box, none: true });
    across(parking);
    if (parking === 'front') entries = spread(W > 90 ? 2 : 1);
    const ahead = parking === 'front' ? inFront : 0, hi = Math.min(Db - (parking === 'front' ? before : parking === 'rear' ? behindIt : 0), parking === 'none' ? Infinity : Math.max(SLAB.min, Db / (1 + yardOf(Wb))));
    const across0 = Math.abs(area(s.poly)) / Wb, lo = clamp(0.35 * across0, SLAB.min, hi), top = clamp(0.6 * across0, lo, hi);
    const { t0, deep } = along({ name: 'layout.building-depth', possible: [6, 200], usual: [lo, top], fallback: () => 0.45 * across0, step: 0.5 }, parking, ahead, parking === 'front' ? [0, 0.5] : [0.3, 0.7]), t1 = t0 + deep;
    pieces.push({ u0, u1, t0, t1, b: 0 });
    if (parking === 'rear') { laneTo = t1; behind(t1); }
    if (parking === 'front') ahead0(t0);
    rise(deep * Wb, parkable()); heights.push(height);
    label = (_u, t) => t < M_SETBACK ? grounds : t < t0 ? (parking === 'front' ? 'parking' : grounds) : t > t1 && parking === 'rear' ? 'parking' : grounds;
  } else if (scheme === 'strip') {
    // A strip mall along the back, parking in front, pads at the street corners.
    across('front');
    const { t0, deep } = along({ name: 'layout.building-depth', possible: [6, 200], usual: [15, Math.max(15, Math.min(30, Db - before, Db / (1 + yardOf(Wb))))], fallback: () => 20, step: 0.5 }, 'front', inFront, [1, 1], true), t1 = t0 + deep, edge = M_SETBACK;
    pieces.push({ u0, u1, t0, t1, b: 0 });
    const padsFit = t0 - edge >= PAD + 2 * PARK && Wb >= 2 * PAD + 2 * PARK;
    const pads = padsFit ? Number(k.decide('layout.pad-count', { values: [{ value: 0, weight: 1 }, { value: 1, weight: 1 }, { value: 2, weight: 2 }].filter(x => size(edge, t0) - x.value * PAD * PAD >= parkArea) })) : 0;
    if (pads >= 1) pieces.push({ u0, u1: u0 + PAD, t0: edge, t1: edge + PAD, b: 1 });
    if (pads >= 2) pieces.push({ u0: u1 - PAD, u1, t0: edge, t1: edge + PAD, b: 2 });
    ahead0(t0);
    rise(deep * Wb, parkable()); heights.push(height);
    const padHeight = heightNeeds(zone, k.declared)?.fills ? height : Math.min(height, 6);
    for (let i = 0; i < pads; i++) heights.push(padHeight);
    entries = spread(W > 120 ? 2 : 1);
    label = (_u, t) => t < edge || t > t0 ? grounds : 'parking';
  } else if (scheme === 'bars') {
    // Parallel slabs across the lot, spaced by their height.
    const parking = parkingOf({ rear: rear.bars, side: canBe.side && most - PARK >= 30, none: true });
    across(parking);
    const lane = parking === 'side' ? Math.max(PARK, Math.min(sideBand, u0 - U0 - YARD_MIN)) : 0;
    // (their height first, for how far apart they stand: what two of them can park)
    rise(2 * SLAB.fallback * Wb, parking === 'rear' ? W * Math.max(behindIt, Db - 2 * SLAB.fallback - GAP_MIN) : lane * 0.75 * Dfull);
    const room = Db - (parking === 'rear' ? behindIt : 0);
    const deep = Number(k.decide('layout.building-depth', range(SLAB.min, Math.min(SLAB.max, (room - GAP_MIN) / 2), SLAB.fallback, 0.5, [6, (room - GAP_MIN) / 2])!));
    const gHi = room - 2 * deep, gLo = Math.min(Math.max(GAP_MIN, 0.8 * height), gHi);
    const gap = Number(k.decide('layout.building-spacing', range(gLo, Math.min(Math.max(gLo, 2 * height), gHi), Math.min(Math.max(gLo, height), gHi))!));
    const counts = [2, 3, 4].filter(c => c * deep + (c - 1) * gap <= room + 1e-9);
    // (as many as can park behind, or the fewest)
    const roomy = (x: number) => parking !== 'rear' || x === counts[0] || x * deep + (x - 1) * gap + yardOf(x * deep * Wb) <= Db + 1e-9;
    const c = Number(k.decide('layout.building-count', { values: counts.map(x => (roomy(x) ? { value: x, weight: x } : { value: x, weight: x, unusual: true })) }));
    const T = c * deep + (c - 1) * gap, { t0 } = along(T, parking, 0, [0.2, 0.6], false, () => c * deep * Wb);
    for (let i = 0; i < c; i++) { const t = t0 + i * (deep + gap); pieces.push({ u0, u1, t0: t, t1: t + deep, b: i }); heights.push(height); }
    if (lane) { extraU.push(u0 - lane); extraT.push(t0 + T); }
    if (parking === 'rear') { laneTo = t0 + T; behind(t0 + T); }
    if (lane) park = { from: 0, to: F.D, least: PARK, area: x => size(0, x, u0 - lane, u0) };
    // side parking runs from the street along the bars, no further
    label = (u, t) => lane && u > u0 - lane && u < u0 ? 'parking' : t > t0 + T && parking === 'rear' ? 'parking' : grounds;
  } else if (scheme === 'campus') {
    // A grid of separate buildings, parking around them or grounds.
    const parking = parkingOf({ around: !cars || cars[1] >= 1, none: true });
    across(parking);
    // the spacing first, then a depth at which two buildings fit, side by side or one behind the other
    const gap = Number(k.decide('layout.building-spacing', range(GAP_MIN, Math.max(GAP_MIN, Math.min(30, Wb - 2 * CAMPUS_MIN, Db - 2 * CAMPUS_MIN)), 16)!));
    const deep = Number(k.decide('layout.building-depth', range(CAMPUS_MIN, Math.min(40, Wb >= 2 * CAMPUS_MIN + gap ? Db : (Db - gap) / 2), 24, 0.5, [6, Wb >= 2 * CAMPUS_MIN + gap ? Db : (Db - gap) / 2])!));
    const gridOf = (count: number) => GRIDS[count].find(([r, c]) => (Wb - (c - 1) * gap) / c >= CAMPUS_MIN && r * deep + (r - 1) * gap <= Db + 1e-9);
    const counts = [2, 3, 4, 6].filter(x => gridOf(x));
    if (!counts.length) return k.refuse('no room for a campus');
    const [r, c] = gridOf(Number(k.decide('layout.building-count', { values: counts.map(x => ({ value: x, weight: 1 })) })))!;
    // (buildings at most 60 m wide: more than that widens the gaps between them)
    const bw = Math.min(c > 1 ? 60 : Infinity, (Wb - (c - 1) * gap) / c), gu = c > 1 ? (Wb - c * bw) / (c - 1) : gap;
    const T = r * deep + (r - 1) * gap, { t0 } = along(T, parking, 0, [0.1, 0.5]), edge = Math.min(M_SETBACK, t0);
    for (let i = 0; i < r; i++) for (let j = 0; j < c; j++) {
      const t = t0 + i * (deep + gap), u = u0 + j * (bw + gu);
      pieces.push({ u0: u, u1: u + bw, t0: t, t1: t + deep, b: i * c + j });
    }
    if (parking === 'around') park = { from: edge, to: F.D, least: edge + PARK, area: x => size(edge, x) - taken(edge, x) };
    rise(r * c * bw * deep, parkable()); heights.push(...Array.from({ length: r * c }, () => height));
    // driveways into the gaps between the columns, or beside the grid
    if (parking === 'around') entries = c > 1 ? Array.from({ length: c - 1 }, (_, j) => u0 + (j + 1) * bw + j * gu + gu / 2) : [u0 - U0 >= ENTRY ? (U0 + u0) / 2 : (u1 + U1) / 2];
    label = (_u, t) => t >= edge && parking === 'around' ? 'parking' : grounds;
  } else {
    // Perimeter: buildings line the street and wrap the corners round a courtyard, open at the back.
    const parking = parkingOf({ rear: rear.perimeter, none: true });
    across(parking);
    const room = Db - (parking === 'rear' ? behindIt : 0);
    const deep = Number(k.decide('layout.building-depth', range(SLAB.min, Math.min(SLAB.max, (Wb - COURT) / 2, room - COURT), SLAB.fallback, 0.5, [6, Math.min((Wb - COURT) / 2, room - COURT)])!));
    const ring = (x: number) => deep * Wb + 2 * deep * (x - deep), full = Math.min(room, Math.max(Wb, deep + COURT));
    // (its wings only as long as leaves its cars their room behind)
    const L = filled || parking !== 'rear' ? (filled ? room : full) : Math.max(deep + COURT, Math.min(full, (Db + needs * deep * (2 * deep - Wb) / (0.95 * W)) / (1 + 2 * needs * deep / (0.95 * W))));
    const { t0 } = along(L, parking, 0, [0, 0], false, () => ring(L)), tb = t0 + deep, te = t0 + L;
    pieces.push({ u0, u1, t0, t1: tb, b: 0 }, { u0, u1: u0 + deep, t0: tb, t1: te, b: 0 }, { u0: u1 - deep, u1, t0: tb, t1: te, b: 0 });
    if (parking === 'rear') behind(te);
    rise(ring(L), parkable()); heights.push(height);
    const court = String(k.decide('layout.courtyard', { values: [{ value: 'garden', weight: 1 }, { value: grounds, weight: 1 }] }));
    if (parking === 'rear') laneTo = te;
    label = (u, t) => u > u0 + deep && u < u1 - deep && t > tb && t < te ? court : t > te && parking === 'rear' ? 'parking' : grounds;
  }

  // The cars: as many as its floors need, or as fit, in as much of its yard as they take, from the building out.
  const footprint = pieces.reduce((t, p) => t + (p.u1 - p.u0) * (p.t1 - p.t0), 0);
  /** a building's stories, by use (a strip mall's low pads have one) */
  const over = (b: number) => (heights[b] >= Math.max(...heights) - 1e-6 ? floor : floor.map((_, i) => (i ? 0 : 1)));
  const each = (of: (use: Use) => number) => pieces.reduce((t, p) => t + (p.u1 - p.u0) * (p.t1 - p.t0) * under.reduce((n, x, i) => n + over(p.b)[i] * of(x.use), 0), 0);
  const roomFor = { min: 0, max: Math.max(0, Math.floor((A - SLAB.min * 20) / SPACE)), step: 1 };
  const yardCars = park as Yard | null;
  if (yardCars) {
    const c = spacesFor(each(use => spacesPer(zone, use)), yardCars.area(yardCars.to), !!cars);
    if (none(c) || c.max < asked) return k.refuse(`no room to park ${Math.max(1, asked)} cars`);
    const need = SPACE * Number(k.decide('layout.parking-spaces', c, roomFor)), way = yardCars.to > yardCars.from ? 1 : -1;
    cutAt = way * reaching(need, way * yardCars.least, way * yardCars.to, x => yardCars.area(way * x));
    extraT.push(cutAt);
    const all = label;
    label = (u, t) => { const x = all(u, t); return x === 'parking' && way * t > way * cutAt ? grounds : x; };
  } else k.left('layout.parking-spaces', 0, roomFor);
  // What it comes to (not yet something to declare: how several buildings share a lot is its own design).
  const note = (name: string, value: number) => { const d = spanDeclared(says(name)); if (!d || (value >= d[0] - 0.011 && value <= d[1] + 0.011)) k.left(name, value, { min: value, max: value, step: 0.01 }, 0.011); };
  note('layout.coverage', round3(footprint / A));
  note('layout.floor-area-ratio', round3(each(() => 1) / A));

  // Parking always reaches the street: driveways through the front strip (and any lawn before the cars), a lane down the side.
  const ground = label, strip = Math.min(M_SETBACK, ...pieces.map(p => p.t0)), reach = yardCars && yardCars.to < yardCars.from ? Math.max(strip, cutAt) : strip;
  label = (u, t) => {
    if (t < reach && !pieces.some(p => u > p.u0 && u < p.u1 && t > p.t0 && t < p.t1) && entries.some(c => Math.abs(u - c) < ENTRY / 2)) return 'drive';
    if (laneTo !== null && (laneOn === 'left' ? u < U0 + LANE : u > U1 - LANE) && t < laneTo) return 'drive';
    return ground(u, t);
  };
  extraU.push(...entries.flatMap(c => [c - ENTRY / 2, c + ENTRY / 2]));
  if (laneTo !== null) { extraU.push(laneOn === 'left' ? U0 + LANE : U1 - LANE); extraT.push(laneTo); }

  // Cut the lot on every line, row by row; runs of one kind of ground join up.
  const sorted = (xs: number[]) => [...new Set(xs)].sort((x, y) => x - y);
  const Us = sorted([...pieces.flatMap(p => [p.u0, p.u1]), ...extraU]);
  const Ts = sorted([strip, ...pieces.flatMap(p => [p.t0, p.t1]), ...extraT]).filter(t => t > 1e-6);
  const mid = (lo: number, hi: number) => lo === -Infinity ? hi - 1 : hi === Infinity ? lo + 1 : (lo + hi) / 2;
  const parts: Shape[][] = heights.map(() => []);
  for (let i = 0; i <= Ts.length; i++) {
    const ta = i ? Ts[i - 1] : -Infinity, tb = i < Ts.length ? Ts[i] : Infinity, row = byDepth(s, ta, tb);
    if (isEmpty(row)) continue;
    const tm = mid(ta, tb);
    let run: { kind: string; lo: number } | null = null;
    const flush = (hi: number) => {
      if (run) { const p = byU(row, run.lo, hi); if (!isEmpty(p)) k.add(run.kind, p); }
      run = null;
    };
    for (let j = 0; j <= Us.length; j++) {
      const ua = j ? Us[j - 1] : -Infinity, ub = j < Us.length ? Us[j] : Infinity, um = mid(ua, ub);
      const hit = pieces.find(p => um > p.u0 && um < p.u1 && tm > p.t0 && tm < p.t1);
      if (hit) {
        flush(ua);
        const p = byU(row, ua, ub);
        if (!isEmpty(p)) parts[hit.b].push(p);
        continue;
      }
      const kind = label(um, tm);
      if (run && run.kind !== kind) flush(ua);
      run ??= { kind, lo: ua };
    }
    flush(Infinity);
  }

  // Each building one piece of its parts, facing what lies beyond, its main door to the front.
  parts.forEach((ps, b) => {
    if (!ps.length) return;
    const p = pieces.find(x => x.b === b)!;
    let bld = faced(group(ps.map(fresh)), s);
    bld = withDoor(bld, point((p.u0 + p.u1) / 2, p.t0), n, 2 * DOOR, 'pedestrian', true);
    const [low, high] = splitHeight(bld, [k.plinth + heights[b], '1r']);
    k.add(BUILDING, low, { 'layout.role': 'main' });
    k.add('void', high);
  });
}

/** How deep the stem of an L or a T is, in front of its bar. */
const aheadOf = (plan: string, deep: number) => (plan === 'rectangle' ? 0 : clamp(0.4 * deep, 3, deep - BAR_MIN));
/** How wide the stem of an L or a T is. */
function stemWidth(plan: string, wide: number) {
  return plan === 'T' ? clamp(0.4 * wide, STEM_MIN, wide - 2 * NOTCH_MIN) : clamp(0.5 * wide, STEM_MIN, wide - NOTCH_MIN);
}

/** Ground pieces draw nothing into the model: the city paints them, the bench tints its ground. */
const ground: Rule = () => {};

export const GROUND_LEVELS = ['yard', 'garden', 'plaza', 'drive', 'path', 'parking'] as const;
export type GroundLevel = typeof GROUND_LEVELS[number];

/** A derivation's ground pieces, for painting: each piece's outline. */
export function groundOf(tree: { rule: string; shape: Shape; children: unknown[] }): { level: GroundLevel; poly: P2[] }[] {
  const out: { level: GroundLevel; poly: P2[] }[] = [];
  const visit = (x: { rule: string; shape: Shape; children: unknown[] }) => {
    if ((GROUND_LEVELS as readonly string[]).includes(x.rule)) for (const p of x.shape.parts ?? [x.shape]) out.push({ level: x.rule as GroundLevel, poly: p.poly });
    for (const c of x.children) visit(c as typeof x);
  };
  visit(tree);
  return out;
}

/** The start: a lot, built on or left empty. Empty is what a vacant lot mandates, and the last resort:
 *  the layout below tries its own decisions first, and only when none works does its refusal reach here. */
const lot: Rule = (s, k) => {
  k.add(k.decide('lot.empty', { values: [{ value: false, weight: 1 }, { value: true, weight: 0 }] }) === true ? 'yard' : 'layout', s);
};

export const layoutLevels: Record<string, Level> = { lot, layout, ...Object.fromEntries(GROUND_LEVELS.map(g => [g, ground])) };
