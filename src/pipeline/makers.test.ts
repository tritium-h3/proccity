import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { STAGES } from '../stages/index.js';
import { makeBlocks, type Batch, type Finished } from './blocks.js';
import { generate, generateIter } from './generate.js';

describe('blocks made by several workers', () => {
  const base = createCityDoc({ name: 'm', seed: 4, now: 'n', id: 'o', size: 3000, stages: STAGES, parameters: { 'building.stories': 3 } });
  const req = { doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES };
  /** As `makers.ts` has them made: in parts, each copied there and back, in no particular order. */
  const apart = (batch: Batch): Finished[] => {
    const parts: Finished[][] = [], starts = Array.from({ length: Math.ceil(batch.blocks.length / 7) }, (_, i) => i * 7);
    for (const at of starts.reverse()) parts[at / 7] = structuredClone(makeBlocks(structuredClone({ ...batch, blocks: batch.blocks.slice(at, at + 7) }), STAGES));
    return parts.flat();
  };
  it('are the blocks made in one place, and so is the rest of the city', () => {
    const it = generateIter(req), batches: number[] = [];
    let step = it.next();
    while (!step.done) {
      const { batch } = step.value;
      if (batch) batches.push(batch.blocks.length);
      step = it.next(batch && apart(batch));
    }
    expect(batches).toHaveLength(1);
    expect(batches[0]).toBeGreaterThan(20);
    const text = (r: unknown) => JSON.stringify(r, (k, v: unknown) => (k === 'ms' ? undefined : v));
    expect(text(step.value) === text(generate(req))).toBe(true);
  }, 120_000);
});
