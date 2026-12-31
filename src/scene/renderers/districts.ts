// Districts are drawn as the terrain, colored by district type (tint.ts): each cell paler the sparser it is within its type, a dot
// on those the districts grew from. Shading, relief and water stay the ground's.

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { area, centroid } from '../../grammar/polygon.js';
import { RANGE, type DistrictType } from '../../stages/districts/rules.js';
import type { StageRenderer } from './index.js';
import { DISTRICT_COLOR, paleness, rgbaOf, tintedTerrain, towardWhite } from './tint.js';

const ALPHA = 0.85;
const DOT = 0.07; // of a cell's width

function dot(cell: MultiPolygon): MultiPolygon {
  const [x, z] = centroid(cell), r = DOT * Math.sqrt(area(cell));
  return [[Array.from({ length: 16 }, (_, i): Point2 => [x + r * Math.cos((i * Math.PI) / 8), z + r * Math.sin((i * Math.PI) / 8)])]];
}

export const renderDistricts: StageRenderer = (nodes, ctx) => tintedTerrain(ctx, n => {
  if (n.kind !== 'district') return [];
  const type = n.attrs['district.type'] as DistrictType, color = rgbaOf(DISTRICT_COLOR[type], ALPHA), cells = n.data?.cells ?? [];
  return [
    { footprint: n.geometry.footprint, rgba: color },
    ...cells.map(c => ({ footprint: c.footprint, rgba: towardWhite(color, paleness(RANGE[type], c.step)) })),
    ...cells.filter(c => c.seed).map(c => ({ footprint: dot(c.footprint), rgba: rgbaOf('#2b2b2b', 0.9) })),
  ];
}, nodes[0]?.stage, 1024);
