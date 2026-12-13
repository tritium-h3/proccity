// The layout decisions a block makes for its lots (2026-12-06-structures-catalog-design.md): what its
// lots must agree on. Rows: only H zones may have party walls (the owner, 2026-12-08: HC, HCR and HCO
// blocks mostly, HO and HR some); a row block decides the party walls, setback, building depth and
// height once, so every lot of it builds the same row. Named `layout.value`, so they reach each lot's
// layout as decisions made above it (`givenFrom`). Each block draws from its own stream.
// A row also decides how alike its buildings are (`building.row`, 2026-12-12-buildings-stage-design.md):
// uniform (one style and its colors, one terrace), one style (each building its own colors) or eclectic
// (each building its own style).

import type { Settings } from '../../doc/types.js';
import { rowStyles } from '../../levels/building.js';
import { STYLES } from '../../levels/house.js';
import type { Zone } from './rules.js';

export interface RowShares { storefront: number; other: number }

/** A row's numbers by zone: setback, building depth, height (m), each [min, max] on half meters. */
const ROW: Record<string, { setback: [number, number]; depth: [number, number]; height: [number, number] }> = {
  storefront: { setback: [0, 0], depth: [12, 16], height: [8, 13] },
  HO: { setback: [0, 3], depth: [11, 15], height: [8, 12] },
  HR: { setback: [2, 4], depth: [9, 12], height: [8, 11] },
};

const halfStep = (rng: () => number, [lo, hi]: [number, number]) => lo + Math.floor(rng() * ((hi - lo) * 2 + 1)) / 2;
/** How alike a row's buildings are, by weight. */
const ROWS: Record<string, number> = { uniform: 0.3, 'one-style': 0.4, eclectic: 0.3 };

/** A weighted pick with one draw. */
function pick(w: Record<string, number>, r: number): string {
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  let x = r * total;
  for (const [k, v] of Object.entries(w)) { x -= v; if (x < 0) return k; }
  return Object.keys(w).at(-1)!;
}

/** A stable stream from a seed and a block's id. */
export function blockStream(seed: number, id: string): () => number {
  let h = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  let x = h >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 2 ** 32; };
}

/** The layout attributes a block of this zone sets on itself (none outside the H zones). */
export function blockLayout(zone: Zone, rng: () => number, shares: RowShares): Settings {
  if (zone[0] !== 'H') return {};
  const storefront = zone === 'HC' || zone === 'HCR' || zone === 'HCO';
  // Every draw is made whatever the outcome, so changing a share never moves the numbers.
  const roll = rng(), sb = rng(), dp = rng(), ht = rng(), rw = rng(), st = rng(), wc = rng(), rc = rng();
  if (roll >= (storefront ? shares.storefront : shares.other)) return { 'layout.party-wall': 'none' };
  const t = ROW[storefront ? 'storefront' : zone];
  const row = pick(ROWS, rw), style = pick(rowStyles(zone), st), alike: Settings = { 'building.row': row };
  if (row !== 'eclectic') alike['building.style'] = style;
  if (row === 'uniform') { alike['wall.color'] = pick(STYLES[style].walls, wc); alike['roof.color'] = pick(STYLES[style].roofColors, rc); }
  return {
    'layout.party-wall': 'both',
    'layout.setback': halfStep(() => sb, t.setback),
    'layout.building-depth': halfStep(() => dp, t.depth),
    'layout.height': halfStep(() => ht, t.height),
    ...alike,
  };
}
