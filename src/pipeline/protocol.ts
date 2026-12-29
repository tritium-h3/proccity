import type { Answer, Asked } from './edit.js';

export type WorkerRequest = { type: 'generate'; ticket: number } & Asked['send'];

export type WorkerReply =
  | { type: 'progress'; ticket: number; stageIndex: number }
  | { type: 'done'; ticket: number; answer: Answer }
  | { type: 'error'; ticket: number; message: string }
  | { type: 'abandoned'; ticket: number };
