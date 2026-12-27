// The bridge from the city to its structures (docs/architecture.md): the decisions a structure is
// given from above. Any attribute named `level.value`, for a known level (the library's or the city's,
// `city.ts`), on a lot or one of its ancestors reaches the structure as a decision made above it; the
// nearest holds.

import { isName, levelOf } from './derive.js';
import { isLevel } from './city.js';
import { LEVELS } from './library.js';
import type { Decisions } from './types.js';

/** From the root down to the lot (as `resolveAttr` takes it). */
export function givenFrom(ancestry: { attrs: Record<string, unknown> }[]): Decisions {
  const out: Decisions = {};
  for (const node of ancestry) for (const [k, v] of Object.entries(node.attrs)) {
    if (!isName(k) || !isLevel(levelOf(k), LEVELS)) continue;
    if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v))) out[k] = v;
  }
  return out;
}
