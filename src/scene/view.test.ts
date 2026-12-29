// What an update may leave as it's drawn: what a later stage than the one shown settled.
import { describe, expect, it } from 'vitest';
import { createSite } from '../doc/create.js';
import type { RegionNode } from '../doc/types.js';
import { STAGES } from '../stages/index.js';
import { buildView, type ViewState } from './view.js';

const site = createSite(1000);
const region: RegionNode = { ...site, id: 'site/flat:0', name: 'flat:0', kind: 'flat', stage: 'terrain', children: [], data: { ground: { points: [[-500, -500, 5], [500, -500, 5], [500, 500, 5], [-500, 500, 5]], triangles: [[0, 2, 1], [0, 3, 2]] } } };
const tree: RegionNode = { ...site, children: [region] };
const state = (t: RegionNode): ViewState => ({ tree: t, stages: STAGES, generatedThrough: STAGES.length - 1, currentStage: 0, selectedId: null, exaggeration: 1 });

describe('updating a view of an earlier stage', () => {
  const update = (next: RegionNode) => { const v = buildView(state(tree)); const ok = v.update(state(next), [{ before: tree, after: next }]); v.dispose(); return ok; };
  it('draws it again when the city was made again', () => {
    expect(update({ ...tree, data: { stats: {} }, children: [{ ...region }] })).toBe(false);
  });
  it('leaves it when only the streets were', () => {
    const street = (next: Partial<RegionNode>) => { const v = buildView(state(tree)), after = { ...region, ...next }; const ok = v.update(state({ ...tree, children: [after] }), [{ before: region, after }]); v.dispose(); return ok; };
    expect(street({ data: { ...region.data, sections: [] }, dataStage: { sections: 'streets' } })).toBe(true);
    // but not for what the stage shown, or one before it, made there
    expect(street({ data: { ...region.data, course: undefined, stats: {} }, dataStage: { stats: 'terrain' } })).toBe(false);
  });
  it('draws it again when a piece it shows was settled again (a block’s zone), and not for what it doesn’t show', () => {
    const block: RegionNode = { ...region, id: 'site/block:0', name: 'block:0', kind: 'block', stage: 'blocks' }, was = { ...tree, children: [region, block] };
    const edited = (after: RegionNode) => { const v = buildView(state(was)); const ok = v.update(state({ ...tree, children: [region, after] }), [{ before: block, after }]); v.dispose(); return ok; };
    expect(edited({ ...block, attrs: { ...block.attrs, 'block.zone': 'HCR' } })).toBe(false);
    expect(edited({ ...block, attrs: { ...block.attrs } })).toBe(true);
  });
});
