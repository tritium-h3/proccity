// Which decisions settle each other: a user's value on one may override what's declared above it on those it's linked to
// (`givingWay`), and the inspector tells which of them hold it back.

import type { Linked } from './decide.js';
import { FOOTPRINT_PARTS } from './layout.js';
import { HEIGHT_PARTS } from './stories.js';

/** What a user's stories, height or look may override above them: a row's height, and its style, which allows only
 *  some numbers of stories (its colors go with it). */
const LOOK = ['building.style', 'wall.color', 'roof.color'];
export const LINKED: Linked = {
  ...Object.fromEntries(HEIGHT_PARTS.map(name => [name, ['layout.height', 'layout.floor-area-ratio', ...HEIGHT_PARTS.filter(x => x !== name), ...LOOK]])),
  'layout.height': ['layout.floor-area-ratio', ...HEIGHT_PARTS, ...LOOK],
  // and a style overrides the colors of the one above it, as a color does the style
  ...Object.fromEntries(LOOK.map(name => [name, LOOK.filter(x => x !== name)])),
  // where a building stands and how large it is, with the room its drive, parking, garage and plan take
  ...Object.fromEntries(FOOTPRINT_PARTS.map(name => [name, FOOTPRINT_PARTS.filter(x => x !== name)])),
  // a floor area is the footprint's stories, too
  'layout.floor-area-ratio': [...FOOTPRINT_PARTS.filter(x => x !== 'layout.floor-area-ratio'), 'layout.height', ...HEIGHT_PARTS],
};
