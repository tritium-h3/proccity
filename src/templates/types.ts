// The template contract (docs/superpowers/specs/2026-12-05-building-grammar-design.md).
// A template is a shape grammar: rules that divide a structure's volume into pieces, each piece
// carrying the part of the context it needs, down to terminals that emit triangles. The same
// input always gives the same triangles. What a city stores is the description (template,
// version, parameters, footprint, context), never a seed. Pure: no DOM, no Three.js.

import type { Settings } from '../doc/types.js';
import type { ModelBuilder } from './mesh.js';
import type { Param } from './params.js';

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

export interface BuildInput {
  footprint: Footprint;
  context: Context;
  params: Settings;
  /** how far (m, ≥ 0) the ground falls below the ground floor at the footprint's lowest corner;
   *  the template fills it. It comes from the ground, so it isn't part of the description. */
  plinth: number;
}

/** A value a rule hands down the derivation. Per-side values are arrays as long as the shape's
 *  sides. */
export type AttrValue = number | string | boolean | number[];
export type Attrs = Record<string, AttrValue>;

/** What a rule is given: its shape's inputs, and a way to make children or draw. A rule either
 *  adds children (pieces that tile its shape) or draws within its shape, never both. */
export interface RuleKit {
  /** the description's parameters (the active ones) */
  params: Settings;
  plinth: number;
  /** an attribute: set on this piece, else on the nearest ancestor that set it, else the
   *  parameter of that name (the city's resolveAttr order) */
  attr(key: string): AttrValue | undefined;
  /** hand a piece to a rule (`void` draws nothing), setting attributes on it */
  add(rule: string, shape: Shape, attrs?: Attrs): void;
  /** draw a terminal's geometry, within the shape */
  m: ModelBuilder;
}
export type Rule = (shape: Shape, kit: RuleKit) => void;
/** A choice: the shape goes, unchanged, to the rule a choice parameter names. */
export interface ChoiceRule { choose: string }

export type Category = 'building' | 'barrier' | 'surface';

export interface Template {
  /** stable; stored in descriptions */
  id: string;
  /** goes up whenever the output for the same parameters changes (the fingerprint test) */
  version: number;
  title: string;
  category: Category;
  /** a tree: a choice's alternatives are rules, with parameters of their own */
  params: Param[];
  /** a footprint to show it on, for the bench */
  sample: { width: number; depth: number };
  /** the rectangles it can be built on, `width` along side 0 and `depth` across it (the
   *  bench's sliders follow it); `validate` may still refuse some combinations within */
  size(params: Settings): { width: [number, number]; depth: [number, number] };
  /** why these parameters can't be built on this footprint, or null */
  validate?(params: Settings, footprint: Footprint, context: Context): string | null;
  /** the top of the structure's volume above the ground floor, m: nothing is built higher */
  height(input: BuildInput): number;
  /** the rule the derivation starts from, given the whole volume */
  start: string;
  rules: Record<string, Rule | ChoiceRule>;
}

/** What a later stage stores: everything needed to rebuild the thing, nothing random. */
export interface Description {
  template: string;
  version: number;
  params: Settings;
  footprint: Footprint;
  context: Context;
}
