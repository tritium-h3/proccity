import { arterials } from './arterials/stage.js';
import { blocks } from './blocks/stage.js';
import { buildings } from './buildings/stage.js';
import { districts } from './districts/stage.js';
import { furniture } from './furniture/stage.js';
import { layout } from './layout/stage.js';
import { lots } from './lots/stage.js';
import { streets } from './streets/stage.js';
import { subdistricts } from './subdistricts/stage.js';
import { terrain } from './terrain/stage.js';
import type { Stage } from './types.js';

/** Every stage, in pipeline order. Adding a stage: one module + one line here + a renderer. */
export const STAGES: Stage[] = [terrain, districts, arterials, subdistricts, blocks, lots, layout, buildings, streets, furniture];
