// The painted levels around the camera once the city is painted otherwise: none may go on showing the old picture.
import { expect, it, vi } from 'vitest';
import type { MultiPolygon } from '../../doc/types.js';
import type { Painted } from '../paint/index.js';
import type { PaintRequest } from '../paint/protocol.js';
import { Cascade } from './cascade.js';

/** The paint worker: it answers when it's told to. A picture's first byte tells which edit it was painted after. */
let edits = 0, waiting: (() => void)[] = [];
vi.stubGlobal('Worker', class {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  postMessage(m: PaintRequest) {
    if (m.type === 'change') edits++;
    const after = edits;
    if (m.type === 'paint') waiting.push(() => this.onmessage!({ data: { type: 'paint', view: m.view, level: m.level, place: m.place, pixels: Uint8Array.of(after), ms: 0, ahead: m.ahead } }));
  }
  terminate() {}
});
const answer = () => { const all = waiting; waiting = []; for (const f of all) f(); };

const square = (x: number): Painted => { const footprint: MultiPolygon = [[[[x, -50], [x + 100, -50], [x + 100, 50], [x, 50]]]]; return { footprint, rgba: [1, 2, 3, 255] }; };
const frame = { minX: -1000, minZ: -1000, size: 2000, px: 64 };
function painted() {
  edits = 0; waiting = [];
  const c = new Cascade(2000), first = square(-50);
  c.setPolys([first], frame, () => {});
  c.update([0, 0], 0);
  answer();
  return { c, change: () => c.change({ gone: [first], made: [square(-40)] }), old: () => c.levels.filter(l => l.place.value.w === 1 && (l.texture.image as { data: Uint8Array }).data[0] < edits).length };
}

it('hides a level too fine for the view, painted before an edit', () => {
  const { c, change, old } = painted();
  expect(c.levels.every(l => l.place.value.w === 1)).toBe(true);
  change();
  c.update([0, 0], 1); // seen from far off: the finest levels aren't painted
  answer();
  c.update([0, 0], 1);
  expect(old()).toBe(0);
  c.update([0, 0], 0); // and near again they are
  answer();
  expect(c.levels.every(l => l.place.value.w === 1)).toBe(true);
  expect(old()).toBe(0);
});

it('paints a level again when the camera had moved on while it was painted, and came back', () => {
  const { c, change, old } = painted();
  change();
  c.update([0, 0], 0);
  c.update([500, 0], 0);
  answer();
  c.update([0, 0], 0);
  answer();
  c.update([0, 0], 0);
  answer();
  expect(old()).toBe(0);
});

it('has the levels ready where the camera is going, and none painted before an edit', () => {
  const { c, change, old } = painted(), there = { on: [700, 300] as [number, number], pixel: 0 };
  const settle = () => { for (let i = 0; i < 20; i++) { c.update([0, 0], 0, [there]); answer(); } };
  expect(c.ready(there)).toBe(false);
  settle();
  expect(c.ready(there)).toBe(true);
  c.update(there.on, 0);
  expect(waiting).toHaveLength(0); // nothing left to paint
  expect(c.levels.every((l, i) => l.place.value.w === 1 && Math.abs(l.place.value.x + l.place.value.z / 2 - 700) <= l.place.value.z / 16 + 1e-6 && i >= 0)).toBe(true);
  c.update([0, 0], 0, [there]);
  change(); // (over where it was, whether shown or kept)
  settle();
  c.update([0, 0], 0);
  expect(old()).toBe(0);
});

it('keeps the soonest of many places ready, rather than painting them over and over', () => {
  const { c } = painted(), many = Array.from({ length: 30 }, (_, i) => ({ on: [700 + 60 * i, 300] as [number, number], pixel: 0 }));
  const settle = (times: number) => { let asked = 0; for (let i = 0; i < times; i++) { c.update([0, 0], 0, many); asked += waiting.length; answer(); } return asked; };
  settle(200);
  expect(settle(50)).toBe(0);
  expect(c.ready(many[0]) && c.ready(many[1])).toBe(true);
});
