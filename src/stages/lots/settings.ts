// What's declared of a block's lots. The blocks stage lists it: a sub-district's blocks are sized for the lots declared for
// it (2026-12-30-lots-blocks-zones-design.md, part 4), before the lots stage cuts them.

import type { Entry } from '../../levels/types.js';
import type { SettingsSchema } from '../types.js';

export const LOT_SIZE = 'block.lot-size', LOT_FRONTAGE = 'block.lot-frontage', LOT_DEPTH = 'block.lot-depth', LOT_COUNT = 'block.lot-count';

export const lotSettings: SettingsSchema = [
  { key: LOT_SIZE, label: 'Lot size', type: 'number', min: 0.5, max: 2, step: 0.05, default: 1, unit: '×', help: 'Scales every zone’s usual lot, and the blocks that hold them' },
];
/** One sum along a block's roads: the frontage times the count is what there is to share. Undeclared, the frontage and the
 *  depth are the zone's, times the lot size, and the count is what comes out. */
export const lotDecisions: Entry[] = [
  { key: LOT_FRONTAGE, label: 'Lot frontage', type: 'number', min: 8, max: 300, step: 1, unit: 'm', help: 'How wide each lot is along its road, about: blocks aren’t rectangles' },
  { key: LOT_DEPTH, label: 'Lot depth', type: 'number', min: 12, max: 300, step: 1, unit: 'm', help: 'How far each lot runs back from its road, about: a lot is at most 2.5 times as deep as it’s wide' },
  { key: LOT_COUNT, label: 'Lots', type: 'number', min: 1, max: 60, step: 1, help: 'How many lots the block is cut into' },
];
