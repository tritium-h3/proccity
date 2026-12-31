import type { Declarations } from '../levels/types.js';
import { FORMAT, SITE_ID, type CityDoc, type RegionNode } from './types.js';

export const DEFAULT_SITE_SIZE = 10000;

/** The root region: a square open slab centered on the origin. */
export function createSite(size: number): RegionNode {
  const h = size / 2;
  return {
    id: SITE_ID,
    name: SITE_ID,
    kind: 'site',
    stage: 'site',
    geometry: {
      type: 'slab',
      footprint: [[[[-h, -h], [h, -h], [h, h], [-h, h]]]],
      height: { ref: 'ground', low: 0, high: null },
    },
    attrs: {},
    children: [],
  };
}

export function createCityDoc(opts: {
  name: string;
  stages: { id: string }[];
  /** what's declared for the whole city (default: nothing) */
  parameters?: Declarations;
  seed: number;
  now: string;
  id: string;
  /** site size in meters (default DEFAULT_SITE_SIZE) */
  size?: number;
}): CityDoc {
  const size = opts.size ?? DEFAULT_SITE_SIZE;
  return {
    format: FORMAT,
    id: opts.id,
    name: opts.name,
    createdAt: opts.now,
    modifiedAt: opts.now,
    seed: opts.seed,
    site: { size },
    parameters: { ...opts.parameters },
    stages: opts.stages.map(s => ({ id: s.id, seedOffset: 0 })),
    generatedThrough: -1,
    overrides: [],
    tree: createSite(size),
  };
}
