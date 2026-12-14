// The stage contract. A stage divides the leaves it is given; it is pure
// (no DOM, no Three.js) so it can run in the generation worker. How a stage's
// regions look lives in src/scene/renderers/, keyed by stage id.

import type { MultiPolygon, Override, RegionData, RegionNode, SettingValue, Settings } from '../doc/types.js';
import type { Candidates, Decision } from '../levels/types.js';

interface FieldBase {
  key: string; label: string; help?: string;
  /** shown, never generated from: changing it regenerates nothing (renames) */
  display?: boolean;
  /** the kinds of piece at its level it may be set on (`flat` for a region's elevation); any above */
  on?: string[];
  /** fields sharing a group are shown together, folded away in the panel */
  group?: string;
  /** the lowest level a value may be set on, where the stage reads it higher than the level its name
   *  says (a collector's width, shared by two sub-districts, is read for the whole site): `site` keeps it
   *  to the panel. Default: the name's own level. */
  setAt?: string;
}

export type SettingField =
  | (FieldBase & { type: 'number'; min: number; max: number; step: number; default: number; unit?: string })
  | (FieldBase & { type: 'choice'; options: { value: string; label: string }[]; default: string })
  | (FieldBase & { type: 'boolean'; default: boolean })
  | (FieldBase & { type: 'text'; default: string; maxLength?: number });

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
}

/** A piece a stage is making, for the kernel: its id (its stream), kind and footprint (where the
 *  user's values on it are found, by their anchors) and the piece it divides (what's set above it). */
export interface Piece { id: string; kind: string; parent: RegionNode; footprint: MultiPolygon }

/** The kernel (`levels/decide.ts`) as the city's stages use it. */
export interface CityKernel {
  /** A value set on the piece or above it, if it's a candidate. A user's that isn't is dropped (and
   *  reported to the user); a rule's that isn't makes the piece refuse (throws a Refusal). */
  given(piece: Piece, name: string, candidates: Candidates): Decision | undefined;
  /** The decision: given, else drawn from the piece's own stream, else the fallback. */
  decide(piece: Piece, name: string, candidates: Candidates): Decision;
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
  /** the decisions its levels make (`block.zone`), as fields: like settings, a user may set them on a
   *  piece of their level or above it (`values.ts`); the kernel takes them as candidates allow */
  decisions?: SettingsSchema;
  run(input: StageInput): StageOutput;
  /** Regions with the same scope are one target for overrides (the newest wins across them),
   *  e.g. the pieces of one split terrain flat share a level. Defaults to the node id. */
  overrideScope?(node: RegionNode, keys: string[]): string;
}
