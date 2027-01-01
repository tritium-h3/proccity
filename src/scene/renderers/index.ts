// How each stage's regions look, keyed by stage id. Kept out of the stage
// modules so the generation worker never bundles Three.js.

import type { Pose } from '../controls/frame.js';
import type { Changed } from '../../doc/tree.js';
import type { DeclaredOn } from '../../pipeline/declaredIn.js';
import type * as THREE from 'three/webgpu';
import type { DrawnGround } from '../streets/drape.js';
import type { Cascade } from '../cascade/cascade.js';
import type { MultiPolygon, Point2, RegionNode } from '../../doc/types.js';
import { renderArterials } from './arterials.js';
import { renderBlocks } from './blocks.js';
import { renderDistricts } from './districts.js';
import { renderBuildings } from './buildings.js';
import { renderLayout } from './layout.js';
import { renderLots } from './lots.js';
import { renderSite } from './site.js';
import { renderFurniture, renderStreets } from './streets.js';
import { renderSubdistricts } from './subdistricts.js';
import { renderTerrain } from './terrain.js';

export type { Changed };
export interface RenderContext {
  tree: RegionNode; isCurrent: boolean;
  /** everything declared on the way down to a piece: what a building is derived under */
  declared: DeclaredOn;
  /** painted levels around the camera; tinted stages hand it their footprints */
  cascade?: Cascade;
}
/** `tree` and `declared` move on with the city when a view is updated: read them when they're needed. */
export interface PickableMesh {
  mesh: THREE.Mesh;
  /** face-based lookup (merged slab meshes) */
  nodeIdForFace?(faceIndex: number): string;
  /** point-based lookup (terrain: the region containing the ground point) */
  nodeIdAt?(point: Point2): string | null;
}
export interface Rendered {
  object: THREE.Object3D; pickables: PickableMesh[];
  /** the terrain as drawn (x, y, z positions and triangle indices), for draping things on it */
  ground?: DrawnGround & { material: THREE.Material };
  /** bridge decks: footprint and where you'd stand on one */
  decks?: { footprint: MultiPolygon; topAt(x: number, z: number): number | null }[];
  /** how far what's drawn on the ground stands over it (sidewalks), for walking on */
  raisedAt?(x: number, z: number): number;
  /** after an edit that left the ground as it was, draws again what looks otherwise (`ctx` holds the new tree by then) */
  update?(changed: Changed[]): void;
  /** what's drawn changes with the camera (buildings in detail where they're seen) */
  live?: Live;
}
/** Where the camera is going to be: the rest of the view it's in, if that's known, and the views to come, soonest first. What's drawn near it is
 *  made for all of it ahead of time, and doesn't change during a view that's known (`scene/CLAUDE.md`, "Made ahead"). */
export interface Ahead { now: Pose[]; next: Pose[][] }
export const UNKNOWN: Ahead = { now: [], next: [] };
export interface Live {
  /** each frame: the perspective camera, or null in the map view */
  update(camera: THREE.PerspectiveCamera | null, viewportHeight: number, ahead: Ahead): void;
  /** whether all that's wanted near the camera from these places has been made */
  ready(from: Pose[]): boolean;
  /** called when what's drawn changes (shadows are redrawn) */
  onChange: (() => void) | null;
  dispose(): void;
}
export type StageRenderer = (nodes: RegionNode[], ctx: RenderContext) => Rendered;

export const RENDERERS: Record<string, StageRenderer> = {
  site: renderSite,
  terrain: renderTerrain,
  districts: renderDistricts,
  arterials: renderArterials,
  subdistricts: renderSubdistricts,
  blocks: renderBlocks,
  lots: renderLots,
  layout: renderLayout,
  buildings: (nodes, ctx) => renderBuildings(nodes, ctx),
  streets: renderStreets,
  furniture: renderFurniture,
};
