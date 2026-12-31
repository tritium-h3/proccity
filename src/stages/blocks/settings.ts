import { LOT_SIZE } from '../lots/settings.js';
import type { Names } from '../settings.js';
import { SERVICES, servicesName, type Service } from './services.js';

/** a service's setting, as the code reads it */
export function servicesField(s: Service): string { return `per:${s}`; }
/** The settings a sub-district is divided by: all but the city's services, which it's handed already placed. */
export const forCutting = <T extends object>(s: T): T => Object.fromEntries(Object.entries(s).filter(([k]) => !k.startsWith('per:'))) as T;

/** This stage's settings under the names they go by (`level.value`: the level that uses each), the
 *  per-step table's included (`depth5` is `subdistrict.block-depth-5`). */
export const BLOCKS_NAMES: Names = {
  collectorWidth: 'subdistrict.collector-width',
  localWidth: 'subdistrict.local-width',
  blockSize: 'subdistrict.block-size',
  localGrade: 'subdistrict.max-grade',
  lotSize: LOT_SIZE,
  ...Object.fromEntries((Object.keys(SERVICES) as Service[]).map(s => [servicesField(s), servicesName(s)])),
  ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => i).flatMap(k => [
    [`depth${k}`, `subdistrict.block-depth-${k}`], [`length${k}`, `subdistrict.block-length-${k}`], [`collectors${k}`, `subdistrict.collector-spacing-${k}`],
  ])),
};
