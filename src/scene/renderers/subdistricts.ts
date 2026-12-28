// Sub-districts: the terrain tinted with each district's colour, paler as the density step falls
// within its type (level 1 full colour), Undeveloped sub-districts left as natural ground, and the
// arterials and the streets along their borders painted as roads. Tinted, so no triangles.

import { heldBy, walk } from '../../doc/tree.js';
import type { RegionNode } from '../../doc/types.js';
import type { Developed } from '../../stages/blocks/rules.js';
import { STEPS } from '../../stages/subdistricts/rules.js';
import { addBridges, ASPHALT } from './arterials.js';
import type { StageRenderer } from './index.js';
import { DISTRICT_COLOUR, rgbaOf, tintedTerrain, type Rgba } from './tint.js';

const ALPHA = 0.85;
const PALEST = 0.55; // share of white mixed into a type's sparsest level

const towardsWhite = ([r, g, b, a]: Rgba, k: number): Rgba => [r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k, a].map(Math.round) as Rgba;

export const renderSubdistricts: StageRenderer = (nodes, ctx) => {
  const polys: { footprint: RegionNode['geometry']['footprint']; rgba: Rgba }[] = [];
  // (as the arterials view)
  walk(ctx.tree, n => { if (n.kind === 'arterial' || n.kind === 'collector') polys.push({ footprint: n.geometry.footprint, rgba: rgbaOf(ASPHALT, 0.9) }); });
  const typeOf = heldBy(ctx.tree, 'district', 'district.type');
  for (const n of nodes) {
    const t = typeOf(n.id) as Developed, step = Number(n.attrs['subdistrict.step']);
    const hex = DISTRICT_COLOUR[t];
    if (n.kind !== 'subdistrict' || step === 0 || !hex) continue;
    const levels = STEPS[t], i = Math.max(0, levels.indexOf(step));
    polys.push({ footprint: n.geometry.footprint, rgba: towardsWhite(rgbaOf(hex, ALPHA), levels.length > 1 ? (PALEST * i) / (levels.length - 1) : 0) });
  }
  return addBridges(tintedTerrain(ctx, polys, nodes, 4096), ctx);
};
