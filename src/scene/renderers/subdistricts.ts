// Sub-districts: the terrain tinted with each district's color, paler as the density step falls
// within its type (level 1 full color), those left as open land shown as natural ground, and the
// arterials and the streets along their borders painted as roads. Tinted, so no triangles.

import { STEPS } from '../../stages/subdistricts/rules.js';
import { addBridges, ASPHALT, COLLECTOR } from './arterials.js';
import type { StageRenderer } from './index.js';
import { DISTRICT_COLOR, paleness, passOf, rgbaOf, tintedTerrain, towardWhite } from './tint.js';
import type { DistrictType } from '../../stages/districts/rules.js';

const ALPHA = 0.85;

export const renderSubdistricts: StageRenderer = (nodes, ctx) => addBridges(tintedTerrain(ctx, (n, above) => {
  // (as the arterials view; the streets later stages lay inside aren't shown)
  if (n.kind === 'arterial') return [{ footprint: n.geometry.footprint, rgba: rgbaOf(ASPHALT, 0.9), pass: passOf(n) }];
  // In their own shade, as the blocks view has them: black, they read as arterials.
  if (n.kind === 'collector' && n.stage === 'subdistricts') return [{ footprint: n.geometry.footprint, rgba: rgbaOf(COLLECTOR, 1), pass: passOf(n) }];
  if (n.kind !== 'subdistrict') return [];
  const t = above.find(x => x.kind === 'district')?.attrs['district.type'] as DistrictType, step = Number(n.attrs['subdistrict.step']), hex = DISTRICT_COLOR[t];
  if (step === 0 || !hex) return [];
  return [{ footprint: n.geometry.footprint, rgba: towardWhite(rgbaOf(hex, ALPHA), paleness(STEPS[t], step)), pass: passOf(n) }];
}, nodes[0]?.stage), ctx);
