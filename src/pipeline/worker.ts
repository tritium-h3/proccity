// Generation worker. Runs the pipeline off the main thread, yielding between
// stages so a newer request can arrive; once one has, the older run is abandoned. Its blocks are made by others at once.

import { STAGES } from '../stages/index.js';
import type { Finished } from './blocks.js';
import { answer } from './edit.js';
import { generateIter } from './generate.js';
import { Makers } from './makers.js';
import type { WorkerReply, WorkerRequest } from './protocol.js';

const post = (msg: WorkerReply) => (self as unknown as { postMessage(m: WorkerReply): void }).postMessage(msg);
const makers = new Makers();
let newest = 0;

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const { type: _, ticket, workers, ...asked } = e.data;
  newest = Math.max(newest, ticket);
  try {
    const it = generateIter({ ...asked, stages: STAGES, devChecks: import.meta.env.DEV });
    let made: Finished[] | undefined;
    for (;;) {
      await new Promise(r => setTimeout(r, 0)); // let newer messages in
      if (ticket !== newest) return post({ type: 'abandoned', ticket });
      const step = it.next(made);
      if (step.done) return post({ type: 'done', ticket, answer: answer(step.value, asked.run!, STAGES) });
      const { stageIndex, batch } = step.value;
      post({ type: 'progress', ticket, stageIndex });
      made = batch && await makers.make(batch, workers, share => post({ type: 'progress', ticket, stageIndex, share }));
    }
  } catch (err) {
    post({ type: 'error', ticket, message: err instanceof Error ? err.message : String(err) });
  }
};
