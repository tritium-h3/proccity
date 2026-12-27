// Messages to and from the paint worker (worker.ts).

import type { LevelPlace } from '../cascade/layout.js';
import type { PackedPolys } from './index.js';

export type PaintRequest =
  | { type: 'polys'; view: number; polys: PackedPolys }
  /** more footprints, over those already there */
  | { type: 'over'; view: number; polys: PackedPolys }
  | { type: 'paint'; view: number; level: number; place: LevelPlace; px: number; ss: number };

export interface PaintReply { view: number; level: number; place: LevelPlace; pixels: Uint8Array; ms: number }
