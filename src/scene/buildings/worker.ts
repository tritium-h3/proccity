// Derives chunks of buildings off the main thread (a town-core chunk is a few hundred milliseconds).

import { buildChunk, type BuildItem, type FenceItem } from './build.js';
import type { Detail } from '../../levels/types.js';

export interface BuildRequest { job: number; items: (BuildItem | FenceItem)[]; detail: Detail }

self.onmessage = (e: MessageEvent<BuildRequest>) => {
  const { job, items, detail } = e.data;
  const b = buildChunk(items, detail);
  const buffers = [b.solid.positions, b.solid.colors, b.glass.positions, b.glass.colors, b.facade.positions, b.facade.colors, b.facade.a, b.facade.b].map(a => a.buffer);
  (self as unknown as Worker).postMessage({ job, built: b }, buffers);
};
