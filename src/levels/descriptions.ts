// What a later stage stores for a structure, and the checks it must pass before it's built.

import { isName } from './derive.js';
import { checkContext, checkFootprint } from './footprint.js';
import { LEVELS, startOf } from './library.js';
import type { Description, Footprint } from './types.js';

/** Why a description can't be built, or null. Its decisions are checked as it's built: one that
 *  no longer fits is replaced by the nearest candidate. */
export function checkDescription(d: unknown): string | null {
  if (!d || typeof d !== 'object') return 'a description must be an object';
  const x = d as Partial<Description>;
  if (typeof x.start !== 'string' || !(x.start in LEVELS)) return `unknown level ${JSON.stringify(x.start)}`;
  if (typeof x.height !== 'number' || !Number.isFinite(x.height) || x.height <= 0) return 'a description gives its volume\'s height, in meters';
  if (!x.decisions || typeof x.decisions !== 'object' || Array.isArray(x.decisions)) return 'a description lists its decisions';
  for (const [k, v] of Object.entries(x.decisions)) {
    if (!isName(k)) return `decision ${JSON.stringify(k)} must be named level.value`;
    if (typeof v !== 'string' && typeof v !== 'boolean' && (typeof v !== 'number' || !Number.isFinite(v))) return `decision ${k} must be text, a number, or yes or no`;
  }
  return (startOf(x.start)?.check ?? checkFootprint)(x.footprint as Footprint) ?? checkContext(x.context, x.footprint as Footprint);
}
