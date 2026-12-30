import { LOT_SIZE } from '../lots/settings.js';
import type { Names } from '../settings.js';

/** This stage's settings under the names they go by (`level.value`: the level that uses each), the
 *  per-step table's included (`depth5` is `subdistrict.block-depth-5`). */
export const BLOCKS_NAMES: Names = {
  collectorWidth: 'subdistrict.collector-width',
  localWidth: 'subdistrict.local-width',
  blockSize: 'subdistrict.block-size',
  localGrade: 'subdistrict.max-grade',
  lotSize: LOT_SIZE,
  ...Object.fromEntries(Array.from({ length: 9 }, (_, i) => i + 1).flatMap(k => [
    [`depth${k}`, `subdistrict.block-depth-${k}`], [`length${k}`, `subdistrict.block-length-${k}`], [`collectors${k}`, `subdistrict.collector-spacing-${k}`],
  ])),
};
