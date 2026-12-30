// The grammar's contract (docs/superpowers/specs/2026-12-06-levels-design.md). There are no
// templates: one library of levels (house, body, wall, roof, ...), each a rule that divides a fixed
// volume into pieces handed to other levels, down to terminals that draw. Rules decide how to
// divide what they're given, among candidates computed from their context. A decision is named for
// the level that uses it (`roof.pitch`), made by default at the lowest level whose pieces must agree
// on it, and any level above may make it instead: a decision made above always wins. A piece that
// can't be built refuses, and its parent reconsiders. What a city stores is the description (the
// starting level, the top-level context, the decisions made), never a seed. Pure: no DOM, no
// Three.js.

import type { ModelBuilder } from './mesh.js';

/** x, z in meters, in the lot's local plane */
export type P2 = [number, number];
/** x, y (up), z in meters; y = 0 is the ground floor */
export type V3 = [number, number, number];

/** Corners in order round the outside, such that the side from corner i to i + 1, with
 *  direction (dx, dz), faces outwards along (-dz, dx): a side at +z runs towards +x. The
 *  footprint is the structure's envelope: nothing is built outside it. Nothing in the grammar
 *  assumes four sides; for now `checkFootprint` asks for four corners of 85–95° (wings, L and T
 *  shapes are parked: 2026-12-06-grammar-refinements-design.md). */
export type Footprint = P2[];

/** What lies beyond a side. `street-*` names the street's category; a party wall is a
 *  `neighbor` at distance 0; `inside` is another piece of the same structure (only pieces made
 *  by splits have it, never a description). */
export type Facing = 'open' | 'neighbor' | 'street-A' | 'street-C' | 'street-L' | 'inside';
export const FACINGS: Facing[] = ['open', 'neighbor', 'street-A', 'street-C', 'street-L', 'inside'];
export const OUTSIDE_FACINGS: Facing[] = FACINGS.filter(f => f !== 'inside');

export type EntranceKind = 'pedestrian' | 'vehicle' | 'service';
export const ENTRANCE_KINDS: EntranceKind[] = ['pedestrian', 'vehicle', 'service'];

/** A way in: in m along its side from the side's first corner (left to right seen from
 *  outside), and a height range above the ground floor. */
export interface Opening {
  left: number; right: number;
  low: number; high: number;
  kind: EntranceKind;
  main: boolean;
}
export interface Entrance extends Opening {
  side: number;
}

/** A description's context: what each side of its footprint faces and how far, and its entrances. */
export interface Context {
  sides: { facing: Facing; distance: number }[];
  entrances: Entrance[];
}

/** A stretch of a side, in m along it from its first corner. */
export interface Span { left: number; right: number }

/** One wing (or part) of a building as another it runs into sees it: enough to carry its lines on past the
 *  seam (2026-12-30-wings-design.md). */
export interface WingPlan {
  /** its outline, carried on past the sides where it meets others */
  poly: P2[];
  /** how far in from each side its walls' faces are */
  line: number[];
  /** how far its roof reaches past the walls on each side */
  over: number[];
  /** which way its ridge runs along its own outline: beside its first side (`along`), or its second */
  ridge: string;
  /** where its walls end and its roof begins, and the top of that (the same: a flat roof, over all the parts alike) */
  top: number;
  high: number;
  /** its own colors, where they aren't the building's */
  colors?: { wall?: string; roof?: string };
}
/** Where another part stands against a side, and (once it's settled) what stands there. */
export interface Join extends Span { wing?: WingPlan }

/** One side of a shape, with the entrances on it (in m along this side). */
export interface Side {
  facing: Facing;
  distance: number;
  entrances: Opening[];
  /** where another part of the same compound meets this side (the rest faces `facing`); a side
   *  wholly against another part faces `inside` instead */
  joins?: Join[];
}

/** A volume: a convex polygon (ordered as footprints are) and a height range, with what each
 *  side faces. sides[i] is the side from poly[i] to poly[i + 1].
 *
 *  A **compound** (2026-12-06-lot-layout-design.md) is several convex parts meeting edge to edge,
 *  one piece: a T-shaped house is two. Then `parts` holds them (each with the joins on its sides)
 *  and `poly` and `sides` are empty. Lot layout makes compounds (`group`); the level given one takes
 *  it apart (`partsOf`) and hands each part on; every operation that cuts takes a single part. */
export interface Shape {
  poly: P2[];
  low: number;
  high: number;
  sides: Side[];
  parts?: Shape[];
}

export const MATERIALS = ['solid', 'glass', 'clear'] as const;
export type Material = typeof MATERIALS[number];

/** Flat arrays, cheap to build in bulk and to move between threads. */
export interface Model {
  /** 9 numbers a triangle */
  positions: Float32Array;
  /** sRGB 0xRRGGBB, one a triangle */
  colours: Uint32Array;
  /** an index into MATERIALS, one a triangle */
  materials: Uint8Array;
  /** coarse detail only: wall panels whose windows a shader draws */
  facades?: Facades;
}

/** Facade panels (coarse detail): quads over a wall's face, two triangles each, whose windows are drawn
 *  by a shader from the panel's own measures rather than modeled. */
export interface Facades {
  /** 18 numbers a quad (two triangles, facing out) */
  positions: Float32Array;
  /** sRGB, one a quad: the wall's color between the windows */
  colours: Uint32Array;
  /** 8 numbers a vertex: u (m along the wall) and v (m above the story's floor) where it is, then the
   *  wall's length, the story's height, how many windows, the glass's width, the sill's height and the
   *  head's distance below the story's top */
  params: Float32Array;
}

/** How a facade's windows lie: `n` evenly along a wall `L` long, each `glass` wide, from `sill` above
 *  the story's floor to `head` below its top. */
export interface WindowRow { L: number; h: number; n: number; glass: number; sill: number; head: number }

/** A decision's value: a number, a choice, or yes or no. */
export type Decision = string | number | boolean;
/** A limit on a number: low to high. */
export interface NumberRange { min: number; max: number }
/** What may be declared on a decision: an answer, or a limit on it, a selection of a choice's answers
 *  (`['craftsman', 'cape']`) or a number's range. */
export type Declared = Decision | Decision[] | NumberRange;
export type Declarations = Record<string, Declared>;
/** A value declared on a piece or above it, by whom, and (a user's) the edit it came from. */
export interface Declaration {
  value: Declared; by: 'user' | 'rule';
  id?: string;
  /** how far down the tree it was made (0: the parameters), and when: the most distant gives way first */
  depth?: number; at?: string;
  /** the piece inside a building it was made on (`story:2/wall:front`, `parts.ts`): it holds there and below */
  piece?: string;
  /** made on the very piece deciding */
  own?: boolean;
}
/** What a structure is given from above, by name: an answer a rule made, or every declaration on the
 *  way down to it, the most distant first. */
export type Given = Record<string, Decision | Declaration[]>;

interface EntryBase {
  /** the decision's name, `level.value` */
  key: string; label: string;
  /** what it means, in a sentence: its information box (every one in the catalog has one) */
  help?: string;
  /** shown, never generated from: changing it regenerates nothing (renames) */
  display?: boolean;
  /** the kinds of piece at its level it may be declared on (`flat` for a region's elevation); any above */
  on?: string[];
  /** entries sharing a group are shown together, folded away in the panel */
  group?: string;
  /** the lowest level it may be declared on, where it's settled higher than the level its name says (a
   *  collector's width, shared by two sub-districts, is read for the whole site). Default: the name's. */
  setAt?: string;
}
/** A decision as the catalog lists it (`stages/catalog.ts`): its kind and the widest value it can take.
 *  What's usual, and what fits one piece, are its rule's. */
export type Entry =
  | (EntryBase & { type: 'number'; min: number; max: number; step: number; unit?: string })
  | (EntryBase & { type: 'choice'; options: { value: string; label: string }[];
      /** its answers depend on the piece (which side of a lot is its front), so none are listed */
      perPiece?: boolean })
  | (EntryBase & { type: 'boolean' })
  | (EntryBase & { type: 'text'; maxLength?: number });
/** What a rule may decide among: weighted values, or a range on steps (drawn evenly). That's what can be
 *  built; what's usual may be narrower (`unusual` values, a range's `usual` part), and only that is
 *  drawn or retried: the rest is for a user to declare. With nothing stored and nothing to draw from, the first heaviest value, or `fallback` (else the
 *  middle step) of a range. `fixed`: what the piece is rather than a choice it makes (a building's
 *  zone), so a refusal below never makes it try another value. `follows`: something linked to it is
 *  declared, so what it drew before is kept only while it's usual (a height follows the stories declared),
 *  or within a span of its own. */
export type Candidates = { follows?: boolean | [number, number] } & (
  | { values: { value: Decision; weight?: number; unusual?: boolean }[]; fixed?: boolean }
  | { min: number; max: number; step: number; fallback?: number; usual?: [number, number] });

/** The decisions a description stores, by name: `level.value`, the level that uses it and what it
 *  means there (`roof.pitch`, `body.story-height`). */
export type Decisions = Record<string, Decision>;

/** The top-level context, which is all a structure is given (the owner: "an effective parameter
 *  list"), and how to make its decisions. */
export interface BuildInput {
  footprint: Footprint;
  context: Context;
  /** the total volume's height: ground floor to the top of the envelope, m */
  height: number;
  /** how far (m, ≥ 0) the ground falls below the ground floor at the footprint's lowest corner;
   *  the levels fill it. It comes from the ground, so it isn't part of the description. */
  plinth: number;
  /** decisions already made: used where they still fit */
  decisions?: Decisions;
  /** decisions made above the structure (by the city: a sub-district's `building.style`), held like any
   *  made above. Not part of the description: the city provides them, as the ground the plinth. */
  given?: Given;
  /** what it drew before users declared anything on it (`withoutUsers`): kept wherever it still fits, so a
   *  value set moves only what it makes impossible. What doesn't fit is drawn from the decision's own `stream`. */
  keep?: { decisions: Decisions; stream(name: string): () => number };
  /** where to draw decisions not stored (generating); without it, each decision's fallback */
  rng?: () => number;
  /** the first shape, footprint and context together (a compound from lot layout); its heights are
   *  replaced by the plinth and `height`. Then `footprint` and `context` are ignored. */
  shape?: Shape;
  /** false: make the decisions only, drawing nothing (the buildings stage, at generation) */
  draw?: boolean;
  /** how much to draw: everything (the default), or coarse (walls as facade panels, windows by shader) */
  detail?: Detail;
}

export type Detail = 'full' | 'coarse';

/** A value a rule hands down the derivation. Per-side values are arrays as long as the shape's
 *  sides. */
export type AttrValue = number | string | boolean | number[] | WingPlan;
export type Attrs = Record<string, AttrValue>;

/** What a rule is given: its shape's inputs, and a way to decide, make children or draw. A rule
 *  either adds children (pieces that tile its shape) or draws within its shape, never both. There
 *  is one channel: attributes. */
export interface RuleKit {
  plinth: number;
  /** an attribute: set on this piece (its decisions included), else on the nearest ancestor
   *  that set it */
  attr(key: string): AttrValue | undefined;
  /** what's declared on a decision, on this piece or above it: an answer, a range or selection, or nothing.
   *  Not by whom: whose value gives way isn't a rule's to decide. What was only drawn or stored isn't declared. */
  declared(name: string): Declared | undefined;
  /** make the decision `level.value` among candidates computed from the context: one made above
   *  if there is one (refusing if it isn't a candidate), else the stored value if it still fits
   *  (else the nearest), else drawn, else the fallback. `options`: all it could be with what's declared, where
   *  the candidates also depend on what was drawn before it (for the inspector). It becomes an attribute of this piece. No
   *  candidate: the piece refuses. When a piece below refuses, this piece tries its decisions again. */
  decide(name: string, candidates: Candidates, options?: Candidates): Decision;
  /** a decision that's what the others in its sum leave (`sum.ts`): its value, neither drawn nor stored. Refuses if
   *  something else is declared for it (`within`: how near counts as the same, 0.05 unless given). */
  left(name: string, value: number, options: Candidates, within?: number): void;
  /** what users declared on each of the pieces this one is about to hand on, where others must know it too (how many
   *  stories a wing has, for the wing it runs into); `further`: on the piece of that name in it */
  inside(pieces: { rule: string; shape: Shape }[], further?: string): Attrs[];
  /** this piece can't be built: why */
  refuse(reason: string): never;
  /** hand a piece to a rule (`void` draws nothing), setting attributes on it */
  add(rule: string, shape: Shape, attrs?: Attrs): void;
  /** draw a terminal's geometry, within the shape */
  m: ModelBuilder;
  /** how much to draw: a level may draw less when coarse (never decide differently) */
  detail: Detail;
}
export type Rule = (shape: Shape, kit: RuleKit) => void;
/** A level with forms: it decides `<level>.form` among them (its candidates computed from the
 *  context), and the chosen form's rule divides the shape as the level's own. The forms' decisions
 *  are the level's (`roof.pitch` whichever roof). */
export interface ChoiceLevel {
  choose: (shape: Shape, kit: RuleKit) => { values: { value: string; weight?: number }[] };
  forms: Record<string, Rule>;
}
export type Level = Rule | ChoiceLevel;

export type Category = 'building' | 'barrier' | 'surface' | 'lot';

/** A level a structure may start from, until lot layout hands them out: what the bench offers. */
export interface Start {
  level: string;
  title: string;
  category: Category;
  /** a lot to show it on, for the bench, and the ranges of its sliders (width along side 0, depth
   *  across it, height of the volume) */
  sample: { width: number; depth: number; height: number };
  ranges: { width: [number, number]; depth: [number, number]; height: [number, number] };
  /** why a footprint won't do for it, or null (default `checkFootprint`: four corners of 85–95°) */
  check?: (fp: Footprint) => string | null;
}

/** What a later stage stores: the starting level, the top-level context and the decisions made,
 *  nothing random. */
export interface Description {
  start: string;
  footprint: Footprint;
  context: Context;
  height: number;
  decisions: Decisions;
}
