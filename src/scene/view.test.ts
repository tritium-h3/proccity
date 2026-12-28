// What an update may leave as it's drawn: only an edit's own pieces, or a stage writing to the site alone.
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
    expect(update({ ...tree, data: { sections: [] } })).toBe(true);
  });
  it('draws it again when a piece it shows was settled again (a block’s zone), and not for what it doesn’t show', () => {
    const edited = (after: RegionNode) => { const v = buildView(state(tree)); const ok = v.update(state({ ...tree, children: [after] }), [{ before: region, after }]); v.dispose(); return ok; };
    expect(edited({ ...region, attrs: { ...region.attrs, 'block.zone': 'HCR' } })).toBe(false);
    expect(edited({ ...region, attrs: { ...region.attrs } })).toBe(true);
  });
});
