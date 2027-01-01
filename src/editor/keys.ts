const NON_TEXT_INPUTS = new Set(['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file', 'image']);

/** Should a global shortcut (Ctrl+Z) leave this target alone? Only where the user types:
 *  sliders, checkboxes and selects have no native undo, so the editor's undo applies. */
export function isTextEntry(t: { tagName: string; type?: string; isContentEditable?: boolean } | null): boolean {
  if (!t) return false;
  if (t.isContentEditable) return true;
  if (t.tagName === 'TEXTAREA') return true;
  if (t.tagName === 'INPUT') return !NON_TEXT_INPUTS.has((t.type ?? '').toLowerCase());
  return false;
}

/** What the keys and the mouse do, as the settings list them. */
export const KEYS: { where: string; keys: [string, string][] }[] = [
  { where: 'Anywhere', keys: [['[', 'the previous stage'], [']', 'the next stage'], ['Esc', 'up to what holds the selection'], ['Ctrl + Z', 'undo'], ['Shift + Ctrl + Z', 'redo'], ['Alt + ←', 'back to where you were (the browser’s Back)']] },
  { where: 'Fly', keys: [['Click', 'select a piece; the sky, the whole city'], ['Left drag', 'move over the ground'], ['Right drag', 'turn around what’s selected, or look around'], ['Wheel', 'nearer, or farther'], ['W A S D', 'fly along'], ['E', 'up'], ['Q', 'down']] },
  { where: 'Map', keys: [['Drag', 'move'], ['Wheel', 'zoom']] },
  { where: 'Walk', keys: [['W A S D', 'walk'], ['Shift', 'run'], ['Click', 'look around with the mouse (Esc frees it)'], ['F', 'back to flying']] },
  { where: 'Tour', keys: [['Space', 'pause, or go on'], ['←', 'the view before'], ['→', 'the next view'], ['Click', 'stop here, and select what’s shown'], ['Esc', 'leave']] },
  { where: 'The tree', keys: [['↑ ↓', 'through the pieces'], ['←', 'up to what holds it'], ['→', 'into it'], ['Enter', 'select it']] },
];
