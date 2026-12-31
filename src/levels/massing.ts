// massing: the footprint extruded to a height, flat roofed. One level. Every structure type can be drawn
// with it before it has a model of its own (steps 2–3 draw the city's footprints with it).

import { at } from './footprint.js';
import { FOUNDATION } from './palette.js';
import { partsOf } from './shape.js';
import { choice } from './entries.js';
import type { Entry, Level, Start } from './types.js';

const COLORS: Record<string, number> = { gray: 0xb8b6b0, white: 0xe8e5de, sand: 0xd6c3a2, brick: 0xa45a46, slate: 0x6d7880 };

const choices = (w: Record<string, number>) => ({ values: Object.keys(w).map(value => ({ value })) });

export const massingStart: Start = {
  level: 'massing',
  title: 'Massing box',
  category: 'building',
  sample: { width: 14, depth: 10, height: 9 },
  ranges: { width: [2, 200], depth: [2, 200], height: [1, 240] },
};

export const massingDecisions: Entry[] = [choice('massing.color', 'Color', Object.keys(COLORS), { help: 'The color of a building drawn as a plain box' })];

export const massingLevels: Record<string, Level> = {
  // Filling its whole volume: a foundation below the ground floor, the box above; a box for each
  // part of a compound (a T-shaped house is two).
  massing(s, k) {
    const color = COLORS[String(k.decide('massing.color', choices(COLORS)))] ?? COLORS.gray;
    for (const { poly, high } of partsOf(s)) {
      if (k.plinth > 0) k.m.hexa(poly.map(p => at(p, -k.plinth)), poly.map(p => at(p, 0)), FOUNDATION);
      k.m.hexa(poly.map(p => at(p, 0)), poly.map(p => at(p, high)), color);
    }
  },
};
