// massing: the footprint extruded to a height, flat roofed. A one-rule grammar. Every structure type can be drawn
// with it before it has a model of its own (steps 2–3 draw the city's footprints with it).

import { at } from './footprint.js';
import { FOUNDATION } from './palette.js';
import type { Template } from './types.js';

const COLORS: Record<string, number> = { grey: 0xb8b6b0, white: 0xe8e5de, sand: 0xd6c3a2, brick: 0xa45a46, slate: 0x6d7880 };

const choices = (w: Record<string, number>) => ({ values: Object.keys(w).map(value => ({ value })) });

export const massing: Template = {
  id: 'massing',
  // 2: compacted (hidden faces dropped, flat runs merged); it looks the same.
  // 3: fills its volume; its color a decision.
  version: 3,
  title: 'Massing box',
  category: 'building',
  sample: { width: 14, depth: 10, height: 9 },
  ranges: { width: [2, 200], depth: [2, 200], height: [1, 240] },
  start: 'massing',
  rules: {
    // One rule, filling its whole volume: a foundation below the ground floor, the box above.
    massing({ poly, high }, k) {
      const color = COLORS[String(k.decide('color', choices(COLORS)))] ?? COLORS.grey;
      if (k.plinth > 0) k.m.hexa(poly.map(p => at(p, -k.plinth)), poly.map(p => at(p, 0)), FOUNDATION);
      k.m.hexa(poly.map(p => at(p, 0)), poly.map(p => at(p, high)), color);
    },
  },
};
