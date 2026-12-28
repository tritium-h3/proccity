import { describe, expect, it } from 'vitest';
import { MODELS, type ModelName } from './models.js';

const box = (name: ModelName) => { const g = MODELS[name](); g.computeBoundingBox(); return g.boundingBox!; };

describe('street lights', () => {
  it('are a post, stretched to its height, with a head at its own size sitting on it', () => {
    for (const style of ['modern', 'plain', 'old-fashioned'] as const) {
      const post = box(style), head = box(`${style}-head`);
      expect(post.max.y).toBeCloseTo(1);
      // it meets the top of the post, and is no taller than a lantern
      expect(head.min.y).toBeLessThan(0);
      expect(head.max.y).toBeGreaterThan(0);
      expect(head.max.y - head.min.y).toBeLessThan(0.9);
      // over the roadway, but for a lantern
      expect(head.max.z > 1).toBe(style !== 'old-fashioned');
    }
  });
});
