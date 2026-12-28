// Main-thread side of the generation worker. Only the latest request's result
// is ever delivered; anything older resolves as 'superseded'.

import { createSite } from '../doc/create.js';
import { pruneStages } from '../doc/tree.js';
import type { CityDoc, RegionNode } from '../doc/types.js';
import { STAGES } from '../stages/index.js';
import type { Around, Stage } from '../stages/types.js';
import type { GenerateResult } from './generate.js';
import { createLatestGate } from './gate.js';
import type { WorkerReply, WorkerRequest } from './protocol.js';
import { digestsOf, mended, restored } from './keep.js';
import { cutDown, overlaid, treeFor } from './within.js';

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
  const pending = new Map<number, { tree: RegionNode; since: number; part: boolean; from: Stage; overlay?: Stage[]; resolve: (o: GenerateOutcome) => void; onProgress?: (i: number) => void }>();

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
        const { tree, ...rest } = msg.result, on = pending.get(msg.ticket);
        if (on) settle(msg.ticket, { status: 'done', result: { ...rest, tree: !tree ? mended(on.tree, rest.redone ?? [], on.from) : on.overlay ? overlaid(on.tree, tree, on.overlay) : rest.kept?.length ? restored(tree, on.tree, rest.kept, STAGES) : tree } });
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
        // (every stage after an overlay is one too)
        const overlay = !pieces && STAGES[fromStage]?.overlay ? STAGES.slice(fromStage) : undefined;
        pending.set(ticket, { tree: doc.tree, since: performance.now(), part: !!pieces, from: STAGES[Math.max(0, fromStage)], overlay, resolve, onProgress });
        // Only what the run starts from crosses to the worker: copying a whole city holds up the page.
        const cut: { tree: RegionNode; within?: string[]; around?: Around } = pieces ? cutDown(doc.tree, pieces, STAGES.slice(fromStage, doc.generatedThrough + 1))
          : overlay ? { tree: treeFor(doc.tree, overlay[0], STAGES) } : { tree: fromStage <= 0 ? createSite(doc.site.size) : pruneStages(doc.tree, new Set(STAGES.slice(fromStage).map(s => s.id))) };
        worker.postMessage({ type: 'generate', ticket, fromStage, within: cut.within, around: cut.around, ...(!pieces && !overlay && fromStage > 0 ? { had: digestsOf(doc.tree) } : {}), doc: { ...doc, tree: cut.tree } } satisfies WorkerRequest);
      });
    },
    dispose() {
      for (const ticket of [...pending.keys()]) settle(ticket, { status: 'superseded' });
      worker.terminate();
    },
  };
}
