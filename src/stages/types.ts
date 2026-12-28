// The stage contract. A stage divides the leaves it is given; it is pure
// (no DOM, no Three.js) so it can run in the generation worker. How a stage's
// regions look lives in src/scene/renderers/, keyed by stage id.

import type { MultiPolygon, Override, Point2, RegionData, RegionNode, SettingValue, Settings } from '../doc/types.js';
import type { Candidates, Declaration, Declared, Decision, Decisions, Entry, Given } from '../levels/types.js';

/** A decision with its rule's default, for the stages' own (an `Entry`, plus what it is undeclared). */
export type SettingField =
  | (Extract<Entry, { type: 'number' }> & { default: number })
  | (Extract<Entry, { type: 'choice' }> & { default: string })
  | (Extract<Entry, { type: 'boolean' }> & { default: boolean })
  | (Extract<Entry, { type: 'text' }> & { default: string });

export type SettingsSchema = SettingField[];

export interface StageInput {
  /** read-only: the tree as earlier stages left it */
  tree: RegionNode;
  /** nodes this stage may subdivide */
  leaves: RegionNode[];
  settings: Settings;
  /** seeded per stage */
  rng: () => number;
  /** resolveAttr bound to this tree and these settings */
  attr(node: RegionNode, key: string): SettingValue | undefined;
  /** this stage's overrides, before resolution: for stages whose overrides shape their own output */
  overridesForStage: Override[];
  /** naming: the city's stems and Familiarity, and a random stream of its own (never the
   *  geometry's, so naming moves nothing). Absent in some tests: stages fall back to defaults. */
  naming?: { stems: string[]; familiarity: number; rng: () => number };
  /** the kernel, bound to this stage (`kernel.ts`): absent in some tests, where stages make their own */
  kernel?: CityKernel;
  /** this stage's seed, for the pieces' own streams (absent in some tests: 0) */
  seed?: number;
  /** what it needs of the rest of the city, when `tree` is cut down to a few pieces (`Stage.around`) */
  around?: Around;
}

/** What lots take from the whole city, for their addresses. */
export interface Around {
  arterialHalf: number;
  /** the main center, where numbers count up from */
  origin: Point2;
  /** the country roads, by route */
  rural: string[];
  /** the addresses taken by lots that aren't being made */
  addresses: string[];
}

/** A piece a stage is making, for the kernel: its id (its stream), kind and footprint (where the
 *  user's values on it are found, by their anchors) and the piece it divides (what's set above it). */
export interface Piece { id: string; kind: string; parent: RegionNode; footprint: MultiPolygon }

/** The kernel (`levels/decide.ts`) as the city's stages use it. */
export interface CityKernel {
  /** What's declared on the piece or above it, if it leaves a candidate (a limit: a draw within it). A
   *  user's that doesn't gives way (and is reported); a rule's makes the piece refuse (throws a Refusal). */
  given(piece: Piece, name: string, candidates: Candidates): Decision | undefined;
  /** The decision: given, else drawn from the piece's own stream, else the fallback. */
  decide(piece: Piece, name: string, candidates: Candidates): Decision;
  /** What's declared on a decision, on the piece or above it, as a rule sees it (`RuleKit.declared`). */
  declared(piece: Piece, name: string): Declared | undefined;
  /** everything declared on the way down to a piece already in the tree, itself included (`row`: a row
   *  being tried on its block): what a structure is given */
  declaredOn(node: RegionNode, row?: Decisions): Given;
  /** records whether a user's declaration held on a piece (a structure's, found while deriving it) */
  count(piece: { id: string; kind: string }, name: string, d: Declaration, held: boolean, why?: string): void;
}

export interface StageOutput {
  /** parent id → new children (which may carry their own subtrees) */
  children: Map<string, RegionNode[]>;
  /** node id → bulky data to attach to an existing region (e.g. the site's height map) */
  data?: Map<string, RegionData>;
}

export interface Stage {
  /** stable; used in documents, seeds and node.stage */
  id: string;
  title: string;
  settings: SettingsSchema;
  /** node kind → local settings it accepts as overrides */
  overridable?: Record<string, SettingsSchema>;
  /** the decisions its levels settle a piece at a time (`block.zone`): a user may declare them on a
   *  piece of their level or above it (`values.ts`); the kernel takes them as candidates allow */
  decisions?: Entry[];
  /** Each piece of this kind is made only from the ground, what's declared on the way down to it and what's
   *  in it, on streams of its own: so one can be made again alone, given only its own leaves. */
  local?: 'block' | 'lot';
  /** For a stage that isn't local as a whole: decisions it can settle again on a piece it has already made, which
   *  change nothing but the piece's own attributes. `run` returns them all, and the stage's own `run` uses it too. */
  settles?: { kind: 'block'; names: string[]; run(piece: RegionNode, input: Pick<StageInput, 'attr' | 'kernel' | 'tree' | 'overridesForStage' | 'seed'>, parent: RegionNode): Settings };
  /** the site's data a local stage reads, and what else it needs of the city (`tree` whole, less the pieces `made` again) */
  reads?: (keyof RegionData)[];
  around?(tree: RegionNode, made: string[]): Around;
  /** The stage (by id) it reads the tree through, for one that writes only to the site's data: it's made again
   *  alone, from a tree without anything later, and an edit to what later stages use never reaches it. */
  overlay?: string;
  run(input: StageInput): StageOutput;
  /** Regions with the same scope are one target for overrides (the newest wins across them),
   *  e.g. the pieces of one split terrain flat share a level. Defaults to the node id. */
  overrideScope?(node: RegionNode, keys: string[]): string;
}
