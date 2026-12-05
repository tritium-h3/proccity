// The template contract (docs/superpowers/specs/2026-12-04-templates-bench-design.md).
// A template is a pure function from a small description to a model: the same input always
// gives the same triangles. What a city stores is the description (template, version,
// parameters, footprint, side roles), never a seed. Pure: no DOM, no Three.js.

import type { Settings } from '../doc/types.js';
import type { SettingsSchema } from '../stages/types.js';

/** x, z in metres, in the lot's local plane */
export type P2 = [number, number];
/** x, y (up), z in metres; y = 0 is the ground floor */
export type V3 = [number, number, number];

/** Four corners in order round the outside, such that the side from corner i to i + 1, with
 *  direction (dx, dz), faces outwards along (-dz, dx): a front side at +z runs towards +x.
 *  Corners are 85–95° (rectangular-ish). */
export type Footprint = [P2, P2, P2, P2];

/** What a side faces. One front (the address road, the main door); approaches are other roads
 *  (a driveway, a side entrance, a finished facade); interior sides meet other lots. */
export type SideRole = 'front' | 'approach' | 'interior' | 'rear';
export const SIDE_ROLES: SideRole[] = ['front', 'approach', 'interior', 'rear'];
/** sides[i] is the role of the side from corner i to i + 1 */
export type Sides = [SideRole, SideRole, SideRole, SideRole];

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
  sides: Sides;
  params: Settings;
  /** how far (m, ≥ 0) the ground falls below the ground floor at the footprint's lowest corner;
   *  the template fills it. It comes from the ground, so it isn't part of the description. */
  plinth: number;
}

export type Category = 'building' | 'barrier' | 'surface';

export interface Template {
  /** stable; stored in descriptions */
  id: string;
  /** goes up whenever the output for the same parameters changes (the fingerprint test) */
  version: number;
  title: string;
  category: Category;
  params: SettingsSchema;
  /** a footprint to show it on, for the bench */
  sample: { width: number; depth: number };
  /** the rectangles it can be built on, `width` along the front and `depth` back from it (the
   *  bench's sliders follow it); `validate` may still refuse some combinations within */
  size(params: Settings): { width: [number, number]; depth: [number, number] };
  /** why these parameters can't be built on this footprint, or null */
  validate?(params: Settings, footprint: Footprint, sides: Sides): string | null;
  build(input: BuildInput): Model;
  /** how far the model may reach outside its footprint (eaves, a stoop), m */
  reach(params: Settings, footprint: Footprint, sides: Sides): number;
  /** the model's highest point above the ground floor, m */
  height(params: Settings, footprint: Footprint, sides: Sides): number;
}

/** What a later stage stores: everything needed to rebuild the thing, nothing random. */
export interface Description {
  template: string;
  version: number;
  params: Settings;
  footprint: Footprint;
  sides: Sides;
}
