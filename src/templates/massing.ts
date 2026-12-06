// massing: the footprint extruded to a height, flat roofed. A one-rule grammar. Every structure type can be drawn
// with it before it has a model of its own (steps 2–3 draw the city's footprints with it).

import { at } from './footprint.js';
import { choices, FOUNDATION } from './palette.js';
import type { Template } from './types.js';

const COLOURS: Record<string, number> = { grey: 0xb8b6b0, white: 0xe8e5de, sand: 0xd6c3a2, brick: 0xa45a46, slate: 0x6d7880 };

export const massing: Template = {
  id: 'massing',
  // 2: compacted (hidden faces dropped, flat runs merged); it looks the same.
  version: 2,
  title: 'Massing box',
  category: 'building',
  params: [
    { key: 'height', label: 'Height', type: 'number', min: 1, max: 240, step: 0.5, default: 9, unit: 'm' },
    { key: 'colour', label: 'Colour', type: 'choice', default: 'grey', options: choices(COLOURS) },
  ],
  sample: { width: 14, depth: 10 },
  size: () => ({ width: [2, 200], depth: [2, 200] }),
  height: ({ params }) => Number(params.height),
  start: 'massing',
  rules: {
    // One rule, drawing its whole volume: a foundation below the ground floor, the box above.
    massing({ poly, high }, { m, params, plinth }) {
      if (plinth > 0) m.hexa(poly.map(p => at(p, -plinth)), poly.map(p => at(p, 0)), FOUNDATION);
      m.hexa(poly.map(p => at(p, 0)), poly.map(p => at(p, high)), COLOURS[String(params.colour)] ?? COLOURS.grey);
    },
  },
};
