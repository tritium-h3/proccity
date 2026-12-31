// A block's row (2026-12-06-structures-catalog-design.md; 2026-12-13-one-grammar-design.md, step 4):
// the decisions a block makes for its lots, what they must agree on. Only H zones may have party walls
// (the owner, 2026-12-08: HC, HCR and HCO blocks mostly, HO and HR some); a row block decides the party
// walls, setback, building depth and height once, so every lot of it builds the same row. It also
// decides how alike its buildings are (`building.row`, 2026-12-12-buildings-stage-design.md): uniform
// (one style and its colors, one terrace), one style (each building its own colors) or eclectic (each
// its own style). Named `level.value`, they reach each lot's layout as decisions made above it.
//
// It's the block's level running first in the layout stage. A row decides only what its lots must agree on
// (2026-12-29-rows-design.md): the party walls, the setback, the height, the look. How deep its buildings are is one sum over
// all its lots, fitting the shallowest, unless something declared depends on each lot's own depth: then each lot settles it.
// A lot that can't take the row is built without it. Each decision is the kernel's, from
// the block's own stream; one a user set (no rows in this block) holds. Its look is decided last, once its buildings'
// shapes are known (`rowLook`): never a house style where one of them can't take it.

import type { Decisions } from '../../levels/types.js';
import { rowStyles } from '../../levels/building.js';
import { profileOf, ROOF_SPAN } from '../../levels/layout.js';
import { heldTo, type Part } from '../../levels/sum.js';
import { houseRoof, STYLES } from '../../levels/house.js';
import { none } from '../../levels/decide.js';
import { heightsWithin, spanDeclared, storiesPossible, usualStory } from '../../levels/amounts.js';
import { goesWith, heightIn, heightNeeds, withStories } from '../../levels/stories.js';
import type { Candidates, Decision, Declared } from '../../levels/types.js';
import type { CityKernel, Piece } from '../types.js';

export interface RowShares { storefront: number; other: number }

/** A row's numbers by zone: setback, building depth, height (m), each [min, max] on half meters. */
interface Usual { setback: [number, number]; depth: [number, number]; height: [number, number] }
const ROW: Record<string, Usual> = {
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

/** How deep one of a row's lots is: at most, and its area over its width (a row's building goes from side to side, so its share
 *  of the lot is its depth's share of that). */
export type LotDepth = [deep: number, mean: number];

/** What depends on each lot's own depth: with any of it declared, each lot settles how deep its building is. */
const OWN_DEPTH = ['layout.back-yard', 'layout.coverage', 'layout.floor-area-ratio'];

const half = (x: number) => Math.floor(x * 2) / 2;
const part = (name: string, usual: [number, number], possible: [number, number]): Part => ({ name, possible, usual, step: 0.5 });
const body = (t: Usual) => part('layout.building-depth', t.depth, [6, 60]), front = (t: Usual) => part('layout.setback', t.setback, [0, 20]);
/** as usual, or as near as what's left for it allows */
const within = (p: Part, most: number): Candidates => halfMeters([Math.min(p.usual[0], Math.max(p.possible[0], most)), Math.min(p.usual[1], Math.max(p.possible[0], most))], [p.possible[0], p.possible[1]]);
/** the least of a part: what's declared of it, else what it usually is */
const low = (p: Part, d: Declared | undefined) => { const h = heldTo(p, d); return d === undefined || h[0] > h[1] ? p.usual[0] : h[0]; };

/** What a row's lots share where nothing declared depends on each one's own depth: one sum over them all, which fits the
 *  shallowest. */
function shared(zone: string, t: Usual, block: Piece, kernel: CityKernel, lots: LotDepth[]): Decisions {
  const says = (name: string) => kernel.declared(block, name), deep = says('layout.building-depth');
  const room = half(Math.min(...lots.map(l => l[0])) - (BACK[zone] ?? 0));
  const depth = Number(kernel.decide(block, 'layout.building-depth', within(body(t), room - low(front(t), says('layout.setback')))));
  const setback = kernel.decide(block, 'layout.setback', within(front(t), room - depth));
  // (one declared is each lot's already: a lot it doesn't fit is still one of the row)
  return { 'layout.setback': setback, ...(typeof deep === 'number' ? {} : { 'layout.building-depth': depth }), 'layout.height': heightOf(zone, t, block, kernel) };
}

/** What they share where each settles how deep its building is: the setback and the height, each leaving room for a building
 *  on every lot. */
function leaves(zone: string, t: Usual, block: Piece, kernel: CityKernel, lots: LotDepth[]): Decisions {
  const says = (name: string) => kernel.declared(block, name), declaredBack = says('layout.back-yard');
  const back = declaredBack === undefined ? BACK[zone] ?? 0 : heldTo(part('layout.back-yard', [0, 0], [0, Infinity]), declaredBack)[0];
  const cover = spanDeclared(says('layout.coverage')) ?? [0, 1], floors = spanDeclared(says('layout.floor-area-ratio'));
  const least = low(body(t), says('layout.building-depth')), stands = low(front(t), says('layout.setback'));
  // The stories most of the lots can make that floor area with, over a building that fits them; of those, the nearest to a building
  // of the usual height and depth, taller and deeper alike.
  const takes = (n: number, [deep, mean]: LotDepth) => !floors || Math.max(floors[0] / n, cover[0]) * mean <= deep - back - stands && Math.min(floors[1] / n, cover[1]) * mean >= 6 && floors[0] / n <= cover[1] && floors[1] / n >= cover[0];
  let stories: number | null = null;
  if (floors) {
    const all = zone === 'HR' ? [1, 2, 3].filter(n => goesWith([n], says('body.stories'))) : (([a, b]) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i))(storiesPossible(zone, says, spanDeclared(says('layout.height'))?.[1] ?? 40));
    const fit = all.map(n => lots.filter(l => takes(n, l)).length), most = Math.max(0, ...fit);
    const mean = lots.reduce((s, l) => s + l[1], 0) / lots.length, usually = zone === 'HR' ? 2 : (t.height[0] + t.height[1]) / 2 / usualStory(zone, says), ratio = usually * (t.depth[0] + t.depth[1]) / 2 / mean;
    const likely = usually * Math.sqrt(Math.min(floors[1], Math.max(floors[0], ratio)) / ratio), off = (n: number) => Math.abs(Math.log(n / likely));
    if (most) stories = all.filter((_, i) => fit[i] === most).reduce((a, b) => (off(b) < off(a) ? b : a));
  }
  const need = ([, mean]: LotDepth) => (floors || cover[0] ? Math.max(6, cover[0] * mean, floors && stories ? (floors[0] / stories) * mean : 0) : least);
  const setback = kernel.decide(block, 'layout.setback', within(front(t), half(Math.min(...lots.map(l => l[0] - back - need(l))))));
  // A house's stories follow from its style, so a row of houses says how many; elsewhere they follow from the height.
  const count = zone === 'HR' && stories && says('layout.height') === undefined ? kernel.decide(block, 'body.stories', { values: [{ value: stories }] }) : undefined;
  return { 'layout.setback': setback, ...(count === undefined ? {} : { 'body.stories': count, 'stack.home-stories': count }), 'layout.height': heightOf(zone, t, block, kernel, count, zone === 'HR' ? null : stories) };
}

/** High enough for the stories declared above (or settled here), unless the height is declared too: then each lot says which
 *  gives way. */
function heightOf(zone: string, t: Usual, block: Piece, kernel: CityKernel, count?: Decision, stories: number | null = null): Decision {
  const sees = (name: string) => (name === 'body.stories' && count !== undefined ? count : kernel.declared(block, name)), free = sees('layout.height') === undefined;
  const usual = halfMeters(t.height, [4, 40]);
  let tall = withStories(usual, free ? heightNeeds(zone, sees, zone === 'HR' ? { roof: houseRoof(ROOF_SPAN, sees) } : undefined) : null);
  const span = free && stories ? heightsWithin(zone, sees, [{ per: () => 1, span: [stories, stories], firm: true }]) : null;
  if (span) tall = heightIn(tall, span);
  return kernel.decide(block, 'layout.height', none(tall) ? usual : tall);
}

/** The row a block of this zone decides, for lots so deep, with whether it was declared (then it's
 *  never given up for the whole block). Outside the H zones: no row. */
export function blockRow(zone: string, block: Piece, kernel: CityKernel, shares: RowShares, lots: LotDepth[] = []): { row: Decisions; mandated: boolean } {
  const h = zone[0] === 'H', storefront = zone === 'HC' || zone === 'HCR' || zone === 'HCO';
  const share = !h ? 0 : storefront ? shares.storefront : shares.other;
  const party = rowCandidates(zone, share);
  const mandated = kernel.given(block, 'layout.party-wall', party) !== undefined;
  if (!h) return { row: {}, mandated };
  const wall = kernel.decide(block, 'layout.party-wall', party);
  if (wall !== 'both') return { row: { 'layout.party-wall': 'none' }, mandated };
  const t = ROW[storefront ? 'storefront' : zone];
  const says = (name: string) => kernel.declared(block, name);
  const settled = OWN_DEPTH.some(name => says(name) !== undefined) ? leaves(zone, t, block, kernel, lots) : shared(zone, t, block, kernel, lots);
  const alike = String(kernel.decide(block, 'building.row', weighted(ROWS)));
  const row: Decisions = {
    'layout.party-wall': 'both',
    ...settled,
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
