// Messages to and from the paint worker (worker.ts).

import type { LevelPlace } from '../cascade/layout.js';
import type { PackedPolys } from './index.js';
import type { PaintMesh } from './mesh.js';
import type { Frame } from './tiles.js';

export type PaintRequest =
  | { type: 'polys'; view: number; polys: PackedPolys }
  /** footprints taken away, by number as they came, and others in their place */
  | { type: 'change'; view: number; gone: Uint32Array; made: PackedPolys }
  /** some squares of the site's own picture, again */
  | { type: 'tiles'; view: number; tiles: Uint32Array; frame: Frame }
  /** a window's shapes themselves, those worth drawing at `pixel` (m) */
  | { type: 'mesh'; view: number; place: LevelPlace; pixel: number }
  | { type: 'paint'; view: number; level: number; place: LevelPlace; px: number; ss: number; /** for where the camera is going: how many changes had been sent */ ahead?: number };

export interface MeshReply { type: 'mesh'; view: number; place: LevelPlace; mesh: PaintMesh; ms: number }
export interface TilesReply { type: 'tiles'; view: number; tiles: Uint32Array; pixels: Uint8Array }
export interface PaintReply { type: 'paint'; view: number; level: number; place: LevelPlace; pixels: Uint8Array; ms: number; ahead?: number }
