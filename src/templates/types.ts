// The template contract (docs/superpowers/specs/2026-12-05-building-grammar-design.md, revised by
// 2026-12-06-decisions-design.md). A template is a shape grammar: rules that divide a fixed volume
// into pieces, each carrying the context it needs, down to terminals that emit triangles. Each rule
// decides how to divide what it's given, among candidates computed from its context; decisions are
// attributes, passed down (one channel), general ones high and refined lower. What a city stores is
// the description (template, version, the top-level context, the decisions made), never a seed.
// Pure: no DOM, no Three.js.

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

/** One side of a shape, with the entrances on it (in m along this side). */
export interface Side {
  facing: Facing;
  distance: number;
  entrances: Opening[];
}

/** A volume: a convex polygon (ordered as footprints are) and a height range, with what each
 *  side faces. sides[i] is the side from poly[i] to poly[i + 1]. */
export interface Shape {
  poly: P2[];
  low: number;
  high: number;
  sides: Side[];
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
}

/** A decision's value. */
export type Decision = string | number;
/** What a rule may decide among: weighted values, or a range on steps (drawn evenly). With
 *  nothing stored and nothing to draw from, the first heaviest value, or `fallback` (else the
 *  middle step) of a range. */
export type Candidates =
  | { values: { value: Decision; weight?: number }[] }
  | { min: number; max: number; step: number; fallback?: number };

/** The decisions a description stores, by rule and name (`body.stories`). */
export type Decisions = Record<string, Decision>;

/** The top-level context, which is all a template is given (the owner: "an effective parameter
 *  list"), and how to make its decisions. */
export interface BuildInput {
  footprint: Footprint;
  context: Context;
  /** the total volume's height: ground floor to the top of the envelope, m */
  height: number;
  /** how far (m, ≥ 0) the ground falls below the ground floor at the footprint's lowest corner;
   *  the template fills it. It comes from the ground, so it isn't part of the description. */
  plinth: number;
  /** decisions already made: used where they still fit */
  decisions?: Decisions;
  /** where to draw decisions not stored (generating); without it, each decision's fallback */
  rng?: () => number;
}

/** A value a rule hands down the derivation. Per-side values are arrays as long as the shape's
 *  sides. */
export type AttrValue = number | string | boolean | number[];
export type Attrs = Record<string, AttrValue>;

/** What a rule is given: its shape's inputs, and a way to decide, make children or draw. A rule
 *  either adds children (pieces that tile its shape) or draws within its shape, never both. There
 *  is one channel: attributes. */
export interface RuleKit {
  plinth: number;
  /** an attribute: set on this piece (its decisions included), else on the nearest ancestor
   *  that set it */
  attr(key: string): AttrValue | undefined;
  /** make a decision among candidates computed from the context: the stored value if it still
   *  fits, else drawn, else the fallback. It becomes an attribute of this piece. No candidate:
   *  the rule refuses. */
  decide(key: string, candidates: Candidates): Decision;
  /** this piece can't be built: why */
  refuse(reason: string): never;
  /** hand a piece to a rule (`void` draws nothing), setting attributes on it */
  add(rule: string, shape: Shape, attrs?: Attrs): void;
  /** draw a terminal's geometry, within the shape */
  m: ModelBuilder;
}
export type Rule = (shape: Shape, kit: RuleKit) => void;
/** A choice: the rule decides `form` among other rules (its candidates computed from the context)
 *  and the shape goes, unchanged, to the one chosen. */
export interface ChoiceRule { choose: (shape: Shape, kit: RuleKit) => { values: { value: string; weight?: number }[] } }

export type Category = 'building' | 'barrier' | 'surface';

export interface Template {
  /** stable; stored in descriptions */
  id: string;
  /** goes up whenever the output for the same context and decisions changes (the fingerprints) */
  version: number;
  title: string;
  category: Category;
  /** a lot to show it on, for the bench, and the ranges of its sliders (width along side 0, depth
   *  across it, height of the volume) */
  sample: { width: number; depth: number; height: number };
  ranges: { width: [number, number]; depth: [number, number]; height: [number, number] };
  /** the rule the derivation starts from, given the whole volume */
  start: string;
  rules: Record<string, Rule | ChoiceRule>;
}

/** What a later stage stores: the top-level context and the decisions made, nothing random. */
export interface Description {
  template: string;
  version: number;
  footprint: Footprint;
  context: Context;
  height: number;
  decisions: Decisions;
}
