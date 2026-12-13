// The stage contract. A stage divides the leaves it is given; it is pure
// (no DOM, no Three.js) so it can run in the generation worker. How a stage's
// regions look lives in src/scene/renderers/, keyed by stage id.

import type { Override, RegionData, RegionNode, SettingValue, Settings } from '../doc/types.js';

interface FieldBase {
  key: string; label: string; help?: string;
  /** shown, never generated from: changing it regenerates nothing (renames) */
  display?: boolean;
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
  run(input: StageInput): StageOutput;
  /** Per-region override check beyond the schema (e.g. a flat can't go below the river beside
   *  it). Returns a reason fragment if the value is invalid there; null if fine. */
  validateOverride?(node: RegionNode, key: string, value: SettingValue): string | null;
  /** Regions with the same scope are one target for overrides (the newest wins across them),
   *  e.g. the pieces of one split terrain flat share a level. Defaults to the node id. */
  overrideScope?(node: RegionNode, keys: string[]): string;
}
