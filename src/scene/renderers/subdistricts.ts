// Sub-districts: the terrain tinted with each district's colour, paler as the density step falls
// within its type (level 1 full colour), Undeveloped sub-districts left as natural ground, and the
// arterials and the streets along their borders painted as roads. Tinted, so no triangles.

import type { Developed } from '../../stages/blocks/rules.js';
import { STEPS } from '../../stages/subdistricts/rules.js';
import { addBridges, ASPHALT, COLLECTOR } from './arterials.js';
import type { StageRenderer } from './index.js';
import { DISTRICT_COLOUR, passOf, rgbaOf, tintedTerrain, type Rgba } from './tint.js';

const ALPHA = 0.85;
const PALEST = 0.55; // share of white mixed into a type's sparsest level

const towardsWhite = ([r, g, b, a]: Rgba, k: number): Rgba => [r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k, a].map(Math.round) as Rgba;

export const renderSubdistricts: StageRenderer = (nodes, ctx) => addBridges(tintedTerrain(ctx, (n, above) => {
  // (as the arterials view; the streets later stages lay inside aren't shown)
  if (n.kind === 'arterial') return [{ footprint: n.geometry.footprint, rgba: rgbaOf(ASPHALT, 0.9), pass: passOf(n) }];
  // In their own shade, as the blocks view has them: black, they read as arterials.
  if (n.kind === 'collector' && n.stage === 'subdistricts') return [{ footprint: n.geometry.footprint, rgba: rgbaOf(COLLECTOR, 1), pass: passOf(n) }];
  if (n.kind !== 'subdistrict') return [];
  const t = above.find(x => x.kind === 'district')?.attrs['district.type'] as Developed, step = Number(n.attrs['subdistrict.step']), hex = DISTRICT_COLOUR[t];
  if (step === 0 || !hex) return [];
  const levels = STEPS[t], i = Math.max(0, levels.indexOf(step));
  return [{ footprint: n.geometry.footprint, rgba: towardsWhite(rgbaOf(hex, ALPHA), levels.length > 1 ? (PALEST * i) / (levels.length - 1) : 0), pass: passOf(n) }];
}, nodes[0]?.stage), ctx);
