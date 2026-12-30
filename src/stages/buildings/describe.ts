// A building's whole description, for deriving it: what's stored on it, and what's found on the way down
// to it (docs/architecture.md, "What's saved"): its lot's declarations, what the lot's buildings share,
// its role.

import type { RegionNode } from '../../doc/types.js';
import type { Decisions, Given, Shape } from '../../levels/types.js';
import { HEIGHT_PARTS, STORY_COUNTS } from '../../levels/stories.js';
import { chained, ownOf } from '../declared.js';
import { givenOn, without } from '../layout/stage.js';

/** What a lot declares for one of its buildings: a garage takes none of its stories. */
export const forRole = (given: Given, role: unknown): Given =>
  (role === 'garage' && HEIGHT_PARTS.some(n => n in given) ? Object.fromEntries(Object.entries(given).filter(([n]) => !HEIGHT_PARTS.includes(n))) : given);

/** The stories a lot's layout settled for one of its buildings: a house's in all its wings, since the lot counted its floors whole. (A strip mall's pads are lower than the mall: one story, their own.) */
export const storiesFor = (layout: Decisions, b: { role: unknown; height: number }, all: { role: unknown; height: number }[]): Decisions =>
  (b.role === 'main' && b.height >= Math.max(...all.filter(x => x.role === 'main').map(x => x.height)) - 1e-6
    ? { ...Object.fromEntries(Object.entries(layout).filter(([n]) => STORY_COUNTS.has(n))), ...('body.stories' in layout ? { 'wing.stories': layout['body.stories'] } : {}) } : {});

export interface Described { origin: [number, number]; shape: Shape; given: Given; decisions: Decisions }

const seen = (n: RegionNode) => ({ role: n.attrs.role, height: Number(n.attrs.height) });

/** `declared`: everything declared on the way down to a piece (`declared.ts`). Null if the building has
 *  no description (it refused everything). */
export function describe(b: RegionNode, lot: RegionNode, declared: (node: RegionNode) => Given): Described | null {
  const d = b.data?.building;
  if (!d) return null;
  const given = without(chained({ ...forRole(givenOn(declared, lot), b.attrs.role), ...storiesFor(lot.data?.layout ?? {}, seen(b), lot.children.filter(c => c.kind === 'building').map(seen)) }, ownOf(declared(b), b.id)), b.data?.gaveWay ?? []);
  return { origin: d.origin, shape: d.shape, given: { ...given, 'building.role': String(b.attrs.role ?? 'main') }, decisions: { ...lot.data?.alike, ...d.decisions } };
}
