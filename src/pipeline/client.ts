// Main-thread side of the generation worker. Only the latest request's result
// is ever delivered; anything older resolves as 'superseded'.

import type { CityDoc } from '../doc/types.js';
import { STAGES } from '../stages/index.js';
import type { GenerateResult } from './generate.js';
import { createLatestGate } from './gate.js';
import type { WorkerReply, WorkerRequest } from './protocol.js';
import { ask, type Asked } from './edit.js';

export type GenerateOutcome =
  | { status: 'done'; result: GenerateResult }
  | { status: 'superseded' }
  | { status: 'error'; message: string };

export interface GeneratorClient {
  /** `pieces`: the only ones an edit reaches (`within.ts`), if it doesn't reach the whole city. The rest of
   *  the tree comes back as the very same objects. */
  run(doc: CityDoc, fromStage: number, pieces: string[] | null, onProgress?: (stageIndex: number) => void): Promise<GenerateOutcome>;
  dispose(): void;
}

export function createGeneratorClient(): GeneratorClient {
  const gate = createLatestGate();
  const pending = new Map<number, { put: Asked['put']; since: number; part: boolean; resolve: (o: GenerateOutcome) => void; onProgress?: (i: number) => void }>();

  const settle = (ticket: number, outcome: GenerateOutcome) => {
    pending.get(ticket)?.resolve(outcome);
    pending.delete(ticket);
  };

  // A worker only checks for newer requests between stages, so a stale run inside one long
  // stage (arterials on a big site can take tens of seconds) kept running and queued every
  // later request behind it. A run still in flight is now killed and the worker replaced, unless it's
  // making a few pieces again: that's done sooner than a new worker starts.
  let worker: Worker;
  const start = () => {
    worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = onMessage;
    worker.onerror = onError;
  };
  const onMessage = (e: MessageEvent<WorkerReply>) => {
    const msg = e.data;
    if (!gate.isLatest(msg.ticket)) return settle(msg.ticket, { status: 'superseded' });
    switch (msg.type) {
      case 'progress': pending.get(msg.ticket)?.onProgress?.(msg.stageIndex); break;
      case 'done': {
        const on = pending.get(msg.ticket);
        if (on) settle(msg.ticket, { status: 'done', result: { ...msg.result, tree: on.put(msg.result) } });
        break;
      }
      case 'error': settle(msg.ticket, { status: 'error', message: msg.message }); break;
      case 'abandoned': settle(msg.ticket, { status: 'superseded' }); break;
    }
  };
  const onError = (e: ErrorEvent) => {
    for (const ticket of pending.keys()) settle(ticket, { status: 'error', message: e.message || 'generation worker crashed' });
  };
  start();

  return {
    run(doc, fromStage, pieces, onProgress) {
      const ticket = gate.next();
      if ([...pending.values()].some(p => !p.part || performance.now() - p.since > 500)) { worker.terminate(); start(); }
      for (const older of [...pending.keys()]) settle(older, { status: 'superseded' });
      return new Promise(resolve => {
        const { send, put } = ask(doc, fromStage, pieces, STAGES);
        pending.set(ticket, { put, since: performance.now(), part: !!pieces, resolve, onProgress });
        worker.postMessage({ type: 'generate', ticket, ...send } satisfies WorkerRequest);
      });
    },
    dispose() {
      for (const ticket of [...pending.keys()]) settle(ticket, { status: 'superseded' });
      worker.terminate();
    },
  };
}
