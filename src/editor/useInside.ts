// What's inside the piece selected, where that isn't pieces of the city: a building's floors, walls and windows, from its
// derivation, and a street's blocks, sides and junctions. Worked out once, for the tree and the inspector.

import { useDeferredValue, useMemo } from 'react';
import { ancestry } from '../doc/tree.js';
import type { CityDoc, RegionNode } from '../doc/types.js';
import type { DerivationNode } from '../levels/derive.js';
import { partsIn, type Part } from '../levels/parts.js';
import { displayNames } from '../naming/display.js';
import { streetParts, type StreetPart, type StreetParts } from '../naming/streetParts.js';
import { declaredIn, type DeclaredOn } from '../pipeline/declaredIn.js';
import { STAGES } from '../stages/index.js';
import { STREET_KINDS } from '../stages/streets/declared.js';
import { blocksOf } from '../stages/streets/links.js';
import { derivationOf } from './decisions.js';
import { buildingPieces, streetPieces, type TreePiece } from './treeRows.js';

export interface Inside {
  node: RegionNode; declared: DeclaredOn;
  /** a building's derivation, all of it: a moment after the building is selected */
  whole: DerivationNode | null; parts: Part[];
  along?: StreetParts;
  pieces: TreePiece[];
}

/** `selected`: none is the whole city. */
export function useInside(doc: CityDoc | null, selected: string | null): Inside | null {
  const tree = doc?.tree, overrides = doc?.overrides, parameters = doc?.parameters;
  const path = useMemo(() => (tree ? ancestry(tree, selected ?? tree.id) : []), [tree, selected]), node = path.at(-1);
  const declared = useMemo(() => (tree ? declaredIn({ tree, overrides: overrides!, parameters: parameters! }, STAGES) : null), [tree, overrides, parameters]);
  // Walls and windows take a while (a tower has thousands), so the levels that decide show first; and they
  // follow the city as generated, so a value just set waits for what it changes.
  const wholeOf = useDeferredValue(node?.kind === 'building' ? node : null, null);
  const derived = useMemo(() => (wholeOf && doc && declared ? derivationOf(doc, ancestry(doc.tree, wholeOf.id), declared) : null), [wholeOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const whole = wholeOf && wholeOf.id === node?.id ? derived : null;
  const parts = useMemo(() => (whole ? partsIn(whole) : []), [whole]);
  const along = useMemo(() => (doc && node && STREET_KINDS.has(node.kind) && blocksOf(doc.tree).answers.size ? streetParts(doc.tree, node, displayNames(doc).route) : undefined), [tree, node, overrides]); // eslint-disable-line react-hooks/exhaustive-deps
  const pieces = useMemo(() => (along ? streetPieces(along) : node ? buildingPieces(node.id, parts) : []), [along, parts, node?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return useMemo(() => (node && declared ? { node, declared, whole, parts, pieces, ...(along ? { along } : {}) } : null), [node, declared, whole, parts, pieces, along]);
}

/** The way down a street to a piece in it: a block, then its side. */
export function inStreet({ blocks, junctions }: StreetParts, node: RegionNode, path: string): StreetPart[] {
  const at = junctions.find(j => j.path === path && j.home === node);
  if (at) return [at];
  const block = blocks.find(b => b.home === node && (path === b.path || path.startsWith(`${b.path}/`))), side = block?.sides.find(s => s.path === path);
  return block ? (side ? [block, side] : [block]) : [];
}
