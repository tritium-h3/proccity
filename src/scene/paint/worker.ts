// Paints the cascade's levels off the main thread: a level at 1024² is a few hundred lots'
// scanlines, enough to drop frames while flying if done in the render loop.

import { PolyIndex } from './index.js';
import type { MeshReply, PaintReply, PaintRequest } from './protocol.js';

let view = -1;
let index: PolyIndex | null = null;

self.onmessage = (e: MessageEvent<PaintRequest>) => {
  const msg = e.data;
  if (msg.type === 'polys') {
    view = msg.view;
    index = new PolyIndex(msg.polys);
    return;
  }
  if (msg.type === 'over') {
    if (msg.view === view) index?.add(msg.polys);
    return;
  }
  // A request for an older view (the stage changed since) is dropped.
  if (msg.view !== view || !index) return;
  const t0 = performance.now();
  if (msg.type === 'mesh') {
    const { minX, minZ, size } = msg.place, mesh = index.mesh(minX, minZ, size, msg.pixel);
    const reply: MeshReply = { type: 'mesh', view, place: msg.place, mesh, ms: performance.now() - t0 };
    (self as unknown as Worker).postMessage(reply, [mesh.at.buffer, mesh.rgba.buffer, mesh.thin.buffer, mesh.index.buffer]);
    return;
  }
  const { minX, minZ, size } = msg.place;
  const pixels = index.paint(minX, minZ, size, msg.px, msg.ss);
  const reply: PaintReply = { type: 'paint', view, level: msg.level, place: msg.place, pixels, ms: performance.now() - t0 };
  (self as unknown as Worker).postMessage(reply, [pixels.buffer]);
};
