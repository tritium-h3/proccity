// A worker that makes blocks (`makers.ts`).

import { STAGES } from '../stages/index.js';
import { makeBlocks } from './blocks.js';
import type { MakerReply, MakerRequest } from './protocol.js';

const post = (msg: MakerReply) => (self as unknown as { postMessage(m: MakerReply): void }).postMessage(msg);

self.onmessage = (e: MessageEvent<MakerRequest>) => {
  const { part, batch } = e.data;
  try { post({ part, made: makeBlocks(batch, STAGES) }); } catch { post({ failed: true }); }
};
