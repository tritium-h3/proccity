// Messages to and from the paint worker (worker.ts).

import type { LevelPlace } from '../cascade/layout.js';
import type { PackedPolys } from './index.js';
import type { PaintMesh } from './mesh.js';

export type PaintRequest =
  | { type: 'polys'; view: number; polys: PackedPolys }
  /** more footprints, over those already there */
  | { type: 'over'; view: number; polys: PackedPolys }
  /** a window's shapes themselves, those worth drawing at `pixel` (m) */
  | { type: 'mesh'; view: number; place: LevelPlace; pixel: number }
  | { type: 'paint'; view: number; level: number; place: LevelPlace; px: number; ss: number };

export interface MeshReply { type: 'mesh'; view: number; place: LevelPlace; mesh: PaintMesh; ms: number }
export interface PaintReply { type: 'paint'; view: number; level: number; place: LevelPlace; pixels: Uint8Array; ms: number }
