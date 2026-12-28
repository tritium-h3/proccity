// A building's whole description, for deriving it: what's stored on it, and what's found on the way down
// to it (docs/architecture.md, "What's saved"): its lot's declarations, what the lot's buildings share,
// its role.

import type { RegionNode } from '../../doc/types.js';
import type { Decisions, Given, Shape } from '../../levels/types.js';
import { HEIGHT_PARTS } from '../../levels/stories.js';
import { chained, ownOf } from '../declared.js';
import { givenOn, without } from '../layout/stage.js';

/** What a lot declares for one of its buildings: a garage takes none of its stories. */
export const forRole = (given: Given, role: unknown): Given =>
  (role === 'garage' && HEIGHT_PARTS.some(n => n in given) ? Object.fromEntries(Object.entries(given).filter(([n]) => !HEIGHT_PARTS.includes(n))) : given);

export interface Described { origin: [number, number]; shape: Shape; given: Given; decisions: Decisions }

/** `declared`: everything declared on the way down to a piece (`declared.ts`). Null if the building has
 *  no description (it refused everything). */
export function describe(b: RegionNode, lot: RegionNode, declared: (node: RegionNode) => Given): Described | null {
  const d = b.data?.building;
  if (!d) return null;
  const given = without(chained(forRole(givenOn(declared, lot), b.attrs.role), ownOf(declared(b), b.id)), b.data?.gaveWay ?? []);
  return { origin: d.origin, shape: d.shape, given: { ...given, 'building.role': String(b.attrs.role ?? 'main') }, decisions: { ...lot.data?.alike, ...d.decisions } };
}
