// The stage contract. A stage divides the leaves it is given; it is pure
// (no DOM, no Three.js) so it can run in the generation worker. How a stage's
// regions look lives in src/scene/renderers/, keyed by stage id.

import type { MultiPolygon, Override, RegionData, RegionNode, SettingValue, Settings } from '../doc/types.js';
import type { Candidates, Declaration, Declarations, Declared, Decision, Decisions, Entry, Given } from '../levels/types.js';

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
  /** by sub-district: what each was handed, and made of it (`Stage.subdistrict`) */
  parts?: Map<string, { handed: unknown; made: Counted }>;
}

/** A piece a stage is making, for the kernel: its id (its stream), kind and footprint (where the
 *  user's values on it are found, by their anchors) and the piece it divides (what's set above it). */
export interface Piece { id: string; kind: string; /** left out for one already in the tree */ parent?: RegionNode; footprint: MultiPolygon }

/** The kernel (`levels/decide.ts`) as the city's stages use it. */
export interface CityKernel {
  /** What's declared on the piece or above it, if it leaves a candidate (a limit: a draw within it). A
   *  user's that doesn't gives way (and is reported); a rule's makes the piece refuse (throws a Refusal). */
  given(piece: Piece, name: string, candidates: Candidates): Decision | undefined;
  /** The decision: given, else drawn from the piece's own stream, else the fallback. */
  decide(piece: Piece, name: string, candidates: Candidates): Decision;
  /** What's declared on a decision, on the piece or above it, as a rule sees it (`RuleKit.declared`). */
  declared(piece: Piece, name: string): Declared | undefined;
  /** what a user declared on the very piece, not above it */
  own(piece: Piece): Declarations;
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
  /** what it counted, for the site's report */
  counts?: Record<string, number>;
}

export interface Stage {
  /** stable; used in documents, seeds and node.stage */
  id: string;
  title: string;
  settings: SettingsSchema;
  /** settings an earlier stage lists, which this one reads too */
  uses?: SettingsSchema;
  /** node kind → local settings it accepts as overrides */
  overridable?: Record<string, SettingsSchema>;
  /** the decisions its levels settle a piece at a time (`block.zone`): a user may declare them on a
   *  piece of their level or above it (`values.ts`); the kernel takes them as candidates allow */
  decisions?: Entry[];
  /** its rule for a sub-district, before its rule for the site */
  subdistrict?: SubdistrictRule;
  /** its rule for a block */
  block?: BlockRule;
  /** its rule for the site, which is handed all of it but what's in the blocks */
  run?(input: StageInput): StageOutput;
  /** Regions with the same scope are one target for overrides (the newest wins across them),
   *  e.g. the pieces of one split terrain flat share a level. Defaults to the node id. */
  overrideScope?(node: RegionNode, keys: string[]): string;
}

/** A stage with a rule for the site. */
export interface SiteStage extends Stage { run(input: StageInput): StageOutput }

/** A stage's rule for one sub-district (2026-12-28-own-rules-design.md). `hand` works out what each is handed, by id, as plain
 *  data; `make` sees only that. One handed the same as before is kept: what was made of it is found in the tree (`made`),
 *  and the stage's rule for the site puts them all together. */
export interface SubdistrictRule<H = unknown, M extends Counted = Counted> {
  hand(input: StageInput): Map<string, H>;
  make(handed: H): M;
  made(tree: RegionNode): Map<string, M>;
}
export interface Counted { counts: Record<string, number> }

/** A stage's rule for one block (2026-12-28-own-rules-design.md). It's handed the block (its shape, sides and ground, and what
 *  the stages before made in it) and what's declared on the way down to it, and nothing else of the city. So a block
 *  is made again only if one of those changed. */
export interface BlockRule {
  /** the decisions it settles, for a stage with a rule for the site too: a change to one doesn't touch the site's */
  settles?: string[];
  /** what it reads of the pieces above, besides the stage's own settings and decisions: anything else isn't there */
  reads: string[];
  make(block: RegionNode, kit: BlockKit): BlockMade;
}
export interface BlockKit {
  kernel: CityKernel;
  /** a setting or an answer that holds on the block: set on it or above it, else the stage's setting */
  attr(name: string): SettingValue | undefined;
  /** the stage's settings, as they are for the whole city */
  settings: Settings;
  /** the stage's stream, from its start: the same for every block, so for a seed to make a piece's own from */
  rng(): number;
}
export interface BlockMade {
  /** the block's own attributes, where the rule settles them */
  attrs?: Settings;
  /** parent id → new children: the block's, or those of pieces in it */
  children?: Map<string, RegionNode[]>;
  /** by the id of the block or a piece in it */
  data?: Map<string, RegionData>;
  counts?: Record<string, number>;
  /** what it couldn't make of what the stages before handed it */
  gaveUp?: Omit<GaveUp, 'stage'>[];
}
/** A piece a stage was handed and couldn't make, with nothing to fall back to: for a log (`pipeline/gaveUp.ts`). */
export interface GaveUp {
  piece: string; stage: string;
  /** what kind of piece ("LR main building") */
  what: string;
  why: string;
  /** what it was handed that bears on it */
  handed: Record<string, unknown>;
}
