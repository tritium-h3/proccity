// Blocks: the terrain tinted by each block's zone, with collectors and local roads tinted in, in
// their own shades (4096 px over the site: 2.4 m a pixel at 10 km, so a 12 m road is five pixels), and the
// arterials painted the same way. Blocks add no triangles.

import type { Zone } from '../../stages/blocks/rules.js';
import { addBridges, COLLECTOR } from './arterials.js';
import type { StageRenderer } from './index.js';
import { passOf, rgbaOf, tintedTerrain } from './tint.js';

// Residential yellows, commercial reds, office blues; mixes in between; darker as density rises
// (Low, High, Midrise, Urban core). Parks and open space are green, farmland straw, civic teal, utilities gray.
export const ZONE_COLOR: Record<Zone, string> = {
  LR: '#f2e08a', HR: '#e6c84e', MR: '#d1a62a', UR: '#a8801a',
  LC: '#f0a090', HC: '#e06a58', MC: '#c03c34',
  LO: '#a6c4ee', HO: '#6c96e0', MO: '#3a64c0', UO: '#24388e',
  HCR: '#eda060', MCR: '#cf7a34', UCR: '#a85e22',
  HCO: '#b884d4', UCO: '#7c54b0', UCOR: '#8a5a7c',
  PK: '#6fae5c', CV: '#5fb0b0', UT: '#8d8f9c', OS: '#8fa577', AG: '#c9c48a',
};
const UNZONED = '#d8d4c8';
// Road shades, so the hierarchy reads at a glance (the owner's ask): arterials black
// (arterials.ts), collectors dark gray, locals light gray.
const ARTERIAL = '#1c1c1e', LOCAL = '#a8a8ac';
const ALPHA = 0.9;

export const renderBlocks: StageRenderer = (nodes, ctx) => addBridges(tintedTerrain(ctx, n => {
  const paint = (hex: string, alpha: number) => [{ footprint: n.geometry.footprint, rgba: rgbaOf(hex, alpha), pass: passOf(n) }];
  switch (n.kind) {
    case 'arterial': return paint(ARTERIAL, ALPHA);
    case 'collector': return paint(COLLECTOR, 1);
    case 'local': return paint(LOCAL, 1);
    case 'block': return paint(ZONE_COLOR[n.attrs['block.zone'] as Zone] ?? UNZONED, ALPHA);
    default: return [];
  }
}, nodes[0]?.stage), ctx);
