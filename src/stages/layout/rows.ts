// A block's row (2026-12-06-structures-catalog-design.md; 2026-12-13-one-grammar-design.md, step 4):
// the decisions a block makes for its lots, what they must agree on. Only H zones may have party walls
// (the owner, 2026-12-08: HC, HCR and HCO blocks mostly, HO and HR some); a row block decides the party
// walls, setback, building depth and height once, so every lot of it builds the same row. It also
// decides how alike its buildings are (`building.row`, 2026-12-12-buildings-stage-design.md): uniform
// (one style and its colors, one terrace), one style (each building its own colors) or eclectic (each
// its own style). Named `level.value`, they reach each lot's layout as decisions made above it.
//
// It's the block's level running first in the layout stage. A row's depth is one sum over all its lots: what it draws fits
// the shallowest of them. Where a lot refuses it anyway (too skewed), there's no row. Each decision is the kernel's, from
// the block's own stream; one a user set (no rows in this block) holds. Its look is decided last, once its buildings'
// shapes are known (`rowLook`): never a house style where one of them can't take it.

import type { Decisions } from '../../levels/types.js';
import { rowStyles } from '../../levels/building.js';
import { profileOf } from '../../levels/layout.js';
import { heldTo, type Part } from '../../levels/sum.js';
import { houseRoof, STYLES } from '../../levels/house.js';
import { none } from '../../levels/decide.js';
import { heightsWithin, spanDeclared } from '../../levels/amounts.js';
import { heightIn, heightNeeds, withStories } from '../../levels/stories.js';
import type { Candidates } from '../../levels/types.js';
import type { CityKernel, Piece } from '../types.js';

export interface RowShares { storefront: number; other: number }

/** A row's numbers by zone: setback, building depth, height (m), each [min, max] on half meters. */
const ROW: Record<string, { setback: [number, number]; depth: [number, number]; height: [number, number] }> = {
  storefront: { setback: [0, 0], depth: [12, 16], height: [8, 13] },
  HO: { setback: [0, 3], depth: [11, 15], height: [8, 12] },
  HR: { setback: [2, 4], depth: [9, 12], height: [8, 11] },
};
/** the least back yard behind a row, by zone */
const BACK: Record<string, number> = Object.fromEntries(['HR', 'HC', 'HO', 'HCR', 'HCO'].map(z => [z, profileOf(z).back]));
/** How alike a row's buildings are, by weight. */
const ROWS: Record<string, number> = { uniform: 0.3, 'one-style': 0.4, eclectic: 0.3 };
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

/** How deep a row's lots are: the shallowest; and the area over the width, of the least and the most of them (a row's
 *  building goes from side to side, so its share of the lot is its depth's share of that). */
export interface Depths { least: number; mean: [number, number] }

/** The row a block of this zone decides, for lots so deep, with whether it was declared (then it's
 *  never given up for the whole block). Outside the H zones: no row. */
export function blockRow(zone: string, block: Piece, kernel: CityKernel, shares: RowShares, { least, mean }: Depths = { least: Infinity, mean: [Infinity, Infinity] }): { row: Decisions; mandated: boolean } {
  const h = zone[0] === 'H', storefront = zone === 'HC' || zone === 'HCR' || zone === 'HCO';
  const share = !h ? 0 : storefront ? shares.storefront : shares.other;
  const party = rowCandidates(zone, share);
  const mandated = kernel.given(block, 'layout.party-wall', party) !== undefined;
  if (!h) return { row: {}, mandated };
  const wall = kernel.decide(block, 'layout.party-wall', party);
  if (wall !== 'both') return { row: { 'layout.party-wall': 'none' }, mandated };
  const t = ROW[storefront ? 'storefront' : zone];
  // The lots' depth: the setback, the building and the back yard, whichever are declared leaving room for the rest.
  const says = (name: string) => kernel.declared(block, name), part = (name: string, usual: [number, number], possible: [number, number]): Part => ({ name, possible, usual, step: 0.5 });
  const back = heldTo(part('layout.back-yard', [0, 0], [0, Infinity]), says('layout.back-yard'))[0], room = Math.floor((least - Math.max(back, BACK[zone] ?? 0)) * 2) / 2;
  const front = part('layout.setback', t.setback, [0, 20]), body = part('layout.building-depth', t.depth, [6, 60]);
  // and no more nor less of each lot than what's declared to be covered
  const cover = spanDeclared(says('layout.coverage')), floors = spanDeclared(says('layout.floor-area-ratio')), covered = cover ? cover[1] * mean[0] : Infinity;
  if (cover?.[0]) { const lo = Math.min(60, Math.ceil(cover[0] * mean[1] * 2) / 2); body.usual = [Math.max(body.usual[0], lo), Math.max(body.usual[1], lo)]; }
  /** as usual, or as near as what's left for it allows */
  const within = (p: Part, most: number): Candidates => halfMeters([Math.min(p.usual[0], Math.max(p.possible[0], most)), Math.min(p.usual[1], Math.max(p.possible[0], most))], [p.possible[0], p.possible[1]]);
  const low = (p: Part) => { const d = says(p.name), h = heldTo(p, d); return d === undefined || h[0] > h[1] ? p.usual[0] : h[0]; };
  const depth = Number(kernel.decide(block, 'layout.building-depth', within(body, Math.min(room - low(front), Math.floor(Math.min(covered, floors ? floors[1] * mean[0] : Infinity) * 2) / 2))));
  const setback = Number(kernel.decide(block, 'layout.setback', within(front, room - depth)));
  // High enough for the stories declared above, unless the height is declared too: then each lot says which gives way.
  const usual = halfMeters(t.height, [4, 40]), sees = says;
  const needs = sees('layout.height') === undefined ? heightNeeds(zone, sees, zone === 'HR' ? { roof: houseRoof(t.depth[0], sees) } : undefined) : null;
  let tall = withStories(usual, needs);
  const span = floors && zone !== 'HR' && says('layout.height') === undefined ? heightsWithin(zone, sees, [{ per: () => depth, span: [floors[0] * mean[1], floors[1] * mean[0]], firm: true }]) : null;
  if (span) tall = heightIn(tall, span);
  const height = kernel.decide(block, 'layout.height', none(tall) ? usual : tall);
  const alike = String(kernel.decide(block, 'building.row', weighted(ROWS)));
  const row: Decisions = {
    'layout.party-wall': 'both',
    'layout.setback': setback,
    'layout.building-depth': depth,
    'layout.height': height,
    'building.row': alike,
  };
  return { row, mandated };
}

/** What a row's buildings share of their look, as `building.row` has it. `houses`: the house styles every one of
 *  them can take; without any, the row is one of flat roofs. */
export function rowLook(zone: string, block: Piece, kernel: CityKernel, row: Decisions, houses: string[]): Decisions {
  if (row['building.row'] === undefined || row['building.row'] === 'eclectic') return {};
  const style = String(kernel.decide(block, 'building.style', rowStyles(zone, houses))), look: Decisions = { 'building.style': style };
  if (row['building.row'] === 'uniform' && STYLES[style]) {
    look['wall.color'] = kernel.decide(block, 'wall.color', weighted(STYLES[style].walls));
    look['roof.color'] = kernel.decide(block, 'roof.color', weighted(STYLES[style].roofColors));
  }
  return look;
}
