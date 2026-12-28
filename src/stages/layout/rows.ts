// A block's row (2026-12-06-structures-catalog-design.md; 2026-12-13-one-grammar-design.md, step 4):
// the decisions a block makes for its lots, what they must agree on. Only H zones may have party walls
// (the owner, 2026-12-08: HC, HCR and HCO blocks mostly, HO and HR some); a row block decides the party
// walls, setback, building depth and height once, so every lot of it builds the same row. It also
// decides how alike its buildings are (`building.row`, 2026-12-12-buildings-stage-design.md): uniform
// (one style and its colors, one terrace), one style (each building its own colors) or eclectic (each
// its own style). Named `level.value`, they reach each lot's layout as decisions made above it.
//
// It's the block's level running first in the layout stage, so a row its lots refuse is retried before
// any lot falls back to empty: a shallower building, a shallower setback, then no row. Each decision is
// the kernel's, from the block's own stream; one a user set (no rows in this block) holds.

import type { Decisions } from '../../levels/types.js';
import { rowStyles } from '../../levels/building.js';
import { houseRoof, STYLES } from '../../levels/house.js';
import { none } from '../../levels/decide.js';
import { heightNeeds, withStories } from '../../levels/stories.js';
import type { Candidates } from '../../levels/types.js';
import type { CityKernel, Piece } from '../types.js';

export interface RowShares { storefront: number; other: number }

/** A row's numbers by zone: setback, building depth, height (m), each [min, max] on half meters. */
const ROW: Record<string, { setback: [number, number]; depth: [number, number]; height: [number, number] }> = {
  storefront: { setback: [0, 0], depth: [12, 16], height: [8, 13] },
  HO: { setback: [0, 3], depth: [11, 15], height: [8, 12] },
  HR: { setback: [2, 4], depth: [9, 12], height: [8, 11] },
};
/** How alike a row's buildings are, by weight. */
const ROWS: Record<string, number> = { uniform: 0.3, 'one-style': 0.4, eclectic: 0.3 };
/** The tries after the first: shallower, then no row. */
export const ROW_TRIES = 4;

const weighted = (w: Record<string, number>): Candidates => ({ values: Object.entries(w).map(([value, weight]) => ({ value, weight })) });
/** The usual range on half meters, and how far beyond it a user may go. */
const halfMeters = (usual: [number, number], [min, max]: [number, number]): Candidates => ({ min: Math.min(min, usual[0]), max: Math.max(max, usual[1]), step: 0.5, usual });

/** A stable stream from a seed and a piece's id (each lot's layout draws from one). */
export function blockStream(seed: number, id: string): () => number {
  let h = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  let x = h >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 2 ** 32; };
}

/** Whether a block may be a row: only H zones. */
export const rowCandidates = (zone: string, share = 0.5): Candidates =>
  (zone[0] === 'H' ? { values: [{ value: 'both', weight: share }, { value: 'none', weight: 1 - share }] } : { values: [{ value: 'none' }] });

/** The row a block of this zone decides at try `k` (0 the first; later tries shallower, the last no
 *  row), with whether it was declared (then it's retried shallower, never given up for
 *  the whole block). Outside the H zones: no row. */
export function blockRow(zone: string, block: Piece, kernel: CityKernel, shares: RowShares, k = 0): { row: Decisions; mandated: boolean } {
  const h = zone[0] === 'H', storefront = zone === 'HC' || zone === 'HCR' || zone === 'HCO';
  const share = !h ? 0 : storefront ? shares.storefront : shares.other;
  const party = rowCandidates(zone, share);
  const mandated = kernel.given(block, 'layout.party-wall', party) !== undefined;
  if (!h) return { row: {}, mandated };
  const wall = kernel.decide(block, 'layout.party-wall', party);
  if (wall !== 'both' || (k >= ROW_TRIES - 1 && !mandated)) return { row: { 'layout.party-wall': 'none' }, mandated };
  const t = ROW[storefront ? 'storefront' : zone];
  // what a user declared holds through the retries
  const held = (name: string, c: Candidates) => kernel.given(block, name, c) !== undefined;
  const setback = kernel.decide(block, 'layout.setback', halfMeters(t.setback, [0, 20]));
  const depth = kernel.decide(block, 'layout.building-depth', halfMeters(t.depth, [6, 60]));
  // High enough for the stories declared above, unless the height is declared too: then each lot says which gives way.
  const usual = halfMeters(t.height, [4, 40]), sees = (name: string) => kernel.declared(block, name);
  const needs = sees('layout.height') === undefined ? heightNeeds(zone, sees, zone === 'HR' ? { roof: houseRoof(t.depth[0], sees) } : undefined) : null;
  const tall = withStories(usual, needs), height = kernel.decide(block, 'layout.height', none(tall) ? usual : tall);
  const alike = String(kernel.decide(block, 'building.row', weighted(ROWS)));
  const row: Decisions = {
    'layout.party-wall': 'both',
    // retries: the shallowest building, then the shallowest setback too
    'layout.setback': k >= 2 && !held('layout.setback', halfMeters(t.setback, [0, 20])) ? t.setback[0] : setback,
    'layout.building-depth': k >= 1 && !held('layout.building-depth', halfMeters(t.depth, [6, 60])) ? t.depth[0] : depth,
    'layout.height': height,
    'building.row': alike,
  };
  if (alike !== 'eclectic') {
    const style = String(kernel.decide(block, 'building.style', rowStyles(zone)));
    row['building.style'] = style;
    if (alike === 'uniform' && STYLES[style]) {
      row['wall.color'] = kernel.decide(block, 'wall.color', weighted(STYLES[style].walls));
      row['roof.color'] = kernel.decide(block, 'roof.color', weighted(STYLES[style].roofColors));
    }
  }
  return { row, mandated };
}
