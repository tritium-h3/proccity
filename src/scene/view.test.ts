// When a view may stay, but for what changed on the land (`update*.test.ts`: that it's then right).
import { describe, expect, it } from 'vitest';
import { createSite } from '../doc/create.js';
import { changedPieces } from '../doc/tree.js';
import type { RegionNode } from '../doc/types.js';
import { STAGES } from '../stages/index.js';
import { buildView, type ViewState } from './view.js';

const site = createSite(1000);
const region: RegionNode = { ...site, id: 'site/flat:0', name: 'flat:0', kind: 'flat', stage: 'terrain', children: [], data: { ground: { points: [[-500, -500, 5], [500, -500, 5], [500, 500, 5], [-500, 500, 5]], triangles: [[0, 2, 1], [0, 3, 2]] } } };
const tree: RegionNode = { ...site, children: [region] };
const state = (t: RegionNode): ViewState => ({ tree: t, stages: STAGES, generatedThrough: STAGES.length - 1, currentStage: 0, selectedId: null, exaggeration: 1 });

describe('updating a view', () => {
  const update = (was: RegionNode, next: RegionNode) => { const v = buildView(state(was)), ok = v.update(state(next), changedPieces(was, next)); v.dispose(); return ok; };
  it('draws it all again when the land was made again', () => {
    expect(update(tree, { ...tree, children: [{ ...region, data: { ground: { ...region.data!.ground! } } }] })).toBe(false);
    expect(update(tree, { ...tree, children: [] })).toBe(false);
    expect(update(tree, { ...tree, children: [{ ...region, data: { ...region.data, course: undefined, stats: {} }, dataStage: { stats: 'terrain' } }] })).toBe(false);
  });
  it('keeps the land when only what stands on it was', () => {
    expect(update(tree, { ...tree, data: { report: {} } as RegionNode['data'] })).toBe(true);
    expect(update(tree, { ...tree, children: [{ ...region, data: { ...region.data, sections: [] }, dataStage: { sections: 'streets' } }] })).toBe(true);
    const block: RegionNode = { ...region, id: 'site/flat:0/block:0', name: 'block:0', kind: 'block', stage: 'blocks', data: {} };
    expect(update(tree, { ...tree, children: [{ ...region, children: [block] }] })).toBe(true);
  });
});
