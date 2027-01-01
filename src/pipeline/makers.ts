// The workers that make blocks, several at once: a block is made only from what it's handed, so it doesn't matter where, or
// in what order. Used by the generation worker, which goes on answering the page meanwhile.

import { STAGES } from '../stages/index.js';
import { makeBlocks, type Batch, type Finished } from './blocks.js';
import type { MakerReply, MakerRequest } from './protocol.js';

/** blocks handed to a worker at a time: a few tenths of a second's work */
const HANDFUL = 40;
/** fewer than this are made here: that's done sooner than sharing them out */
const FEW = 60;
/** past this, more workers gain little over the time one takes to gather what they make */
const MOST = 8;

/** A batch, in parts given out as workers get free. */
interface Job { batch: Batch; next: number; out: Finished[][]; left: number; told(share: number): void; done(all: Finished[]): void; failed(e: unknown): void }
interface Maker { worker: Worker; /** what it's making a part of */ on: Job | null }

const partsOf = (b: Batch) => Math.ceil(b.blocks.length / HANDFUL);

export class Makers {
  private team: Maker[] | null = null;
  private job: Job | null = null;

  /** The batch made, in order, by so many workers (0: as many as there's room for). One begun before and not finished is dropped: its promise never settles. */
  async make(batch: Batch, workers: number, told: (share: number) => void): Promise<Finished[]> {
    this.job = null;
    if (batch.blocks.length < FEW || typeof Worker === 'undefined') return makeBlocks(batch, STAGES);
    const many = workers || Math.max(2, Math.min(MOST, (navigator.hardwareConcurrency || 4) - 1));
    if (this.team && this.team.length !== many) this.stop();
    return new Promise((done, failed) => {
      this.job = { batch, next: 0, out: [], left: partsOf(batch), told, done, failed };
      for (const m of this.team ??= this.start(many)) this.give(m);
    });
  }

  private stop(): void {
    for (const m of this.team ?? []) m.worker.terminate();
    this.team = null;
  }

  private start(many: number): Maker[] {
    return Array.from({ length: many }, () => {
      const m: Maker = { worker: new Worker(new URL('./maker.ts', import.meta.url), { type: 'module' }), on: null };
      m.worker.onmessage = (e: MessageEvent<MakerReply>) => {
        const job = m.on;
        m.on = null;
        if ('failed' in e.data) { this.without(); return; }
        if (job && job === this.job) this.took(job, e.data.part, e.data.made);
        this.give(m);
      };
      m.worker.onerror = () => this.without();
      return m;
    });
  }

  private give(m: Maker): void {
    const { job } = this;
    if (m.on || !job || job.next >= partsOf(job.batch)) return;
    const part = job.next++, blocks = job.batch.blocks.slice(part * HANDFUL, (part + 1) * HANDFUL);
    m.on = job;
    m.worker.postMessage({ part, batch: { ...job.batch, blocks } } satisfies MakerRequest);
  }

  private took(job: Job, part: number, made: Finished[]): void {
    job.out[part] = made;
    job.left--;
    job.told(1 - job.left / partsOf(job.batch));
    if (job.left) return;
    this.job = null;
    job.done(job.out.flat());
  }

  /** One went wrong, or couldn't load (the site was built again since the page opened): the batch is made here, where a mistake of a rule's shows as itself. */
  private without(): void {
    const { job } = this;
    this.stop();
    this.job = null;
    if (job) try { job.done(makeBlocks(job.batch, STAGES)); } catch (e) { job.failed(e); }
  }
}
