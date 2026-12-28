import type { CityDoc } from '../doc/types.js';
import type { Around } from '../stages/types.js';
import type { GenerateResult } from './generate.js';

export type WorkerRequest = { type: 'generate'; ticket: number; doc: CityDoc; fromStage: number; within?: string[]; around?: Around; had?: Record<string, string> };

export type WorkerReply =
  | { type: 'progress'; ticket: number; stageIndex: number }
  | { type: 'done'; ticket: number; result: Omit<GenerateResult, 'tree'> & { /** null: only `redone` was made again */ tree: GenerateResult['tree'] | null } }
  | { type: 'error'; ticket: number; message: string }
  | { type: 'abandoned'; ticket: number };
