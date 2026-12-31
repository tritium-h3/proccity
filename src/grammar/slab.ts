import type { MultiPolygon, Slab } from '../doc/types.js';

export function makeSlab(footprint: MultiPolygon, low = 0, high: number | null = null): Slab {
  return { type: 'slab', footprint, height: { ref: 'ground', low, high } };
}
