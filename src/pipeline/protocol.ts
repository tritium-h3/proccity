import type { Batch, Finished } from './blocks.js';
import type { Answer, Asked } from './edit.js';

export type WorkerRequest = { type: 'generate'; ticket: number; /** to make blocks with (0: as many as there's room for) */ workers: number } & Asked['send'];

export type WorkerReply =
  | { type: 'progress'; ticket: number; stageIndex: number; /** of its blocks, how many are made: 0 to 1 */ share?: number }
  | { type: 'done'; ticket: number; answer: Answer }
  | { type: 'error'; ticket: number; message: string }
  | { type: 'abandoned'; ticket: number };

/** Between the generation worker and those that make its blocks: part of a batch, and it made. */
export interface MakerRequest { part: number; batch: Batch }
export type MakerReply = { part: number; made: Finished[] } | { failed: true };
