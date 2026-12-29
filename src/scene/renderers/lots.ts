// Lots: the blocks view (zone colours, streets and arterials in their shades), with each lot's
// zone colour nudged lighter or darker, stable per lot, so neighbouring lots read apart, and open
// ground in a muted green, vacant lots in a paler field green. Tinted into the ground at 4096 px (2.4 m a pixel at 10 km: a 9 m lot is
// four pixels), so lots add no triangles.

import type { Zone } from '../../stages/blocks/rules.js';
import { addBridges } from './arterials.js';
import { ZONE_COLOUR } from './blocks.js';
import type { StageRenderer } from './index.js';
import { passOf, rgbaOf, tintedTerrain, type Rgba } from './tint.js';

const ARTERIAL = '#1c1c1e', COLLECTOR = '#4c4c52', LOCAL = '#a8a8ac', OPEN = '#9aa67e', VACANT = '#b9c290', UNZONED = '#d8d4c8';
const ALPHA = 0.9;
const JITTER = 0.06;

/** A stable value in [−1, 1] from a lot's id. */
function jitterOf(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h >>> 0) / 4294967295) * 2 - 1;
}
const nudge = ([r, g, b, a]: Rgba, k: number): Rgba =>
  [r, g, b].map(c => Math.round(k > 0 ? c + (255 - c) * k : c * (1 + k))).concat(a) as Rgba;

export const renderLots: StageRenderer = (nodes, ctx) => addBridges(tintedTerrain(ctx, (n, above) => {
  const paint = (rgba: Rgba) => [{ footprint: n.geometry.footprint, rgba, pass: passOf(n) }];
  switch (n.kind) {
    case 'arterial': return paint(rgbaOf(ARTERIAL, ALPHA));
    case 'collector': return paint(rgbaOf(COLLECTOR, 1));
    case 'local': return paint(rgbaOf(LOCAL, 1));
    // Blocks without lots (unzoned) keep their blocks-view look.
    case 'block': return n.children.length ? [] : paint(rgbaOf(UNZONED, ALPHA));
    case 'open': return n.stage === 'lots' ? paint(rgbaOf(OPEN, ALPHA)) : [];
    case 'lot': return paint(nudge(rgbaOf(n.attrs['lot.empty'] === true ? VACANT : ZONE_COLOUR[above.at(-1)!.attrs['block.zone'] as Zone] ?? UNZONED, ALPHA), JITTER * jitterOf(n.id)));
    default: return [];
  }
}, nodes[0]?.stage), ctx);
