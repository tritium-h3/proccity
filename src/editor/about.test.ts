import { describe, it, expect } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { generate } from '../pipeline/generate.js';
import { CATALOG } from '../stages/catalog.js';
import { STAGES } from '../stages/index.js';
import { walk } from '../doc/tree.js';
import { aboutOf, unknownOn } from './about.js';
import { editStateOf, runBetween } from './history.js';
import { pointIn } from './reselect.js';
import { NOTHING } from '../pipeline/run.js';

const byKind = (tree: RegionNode, kind: string) => { const out: RegionNode[] = []; walk(tree, n => { if (n.kind === kind) out.push(n); }); return out; };
const about = (name: string) => aboutOf(CATALOG.get(name)!);

describe('a decision’s information box', () => {
  it('says what it means, what it can be and where it may be set', () => {
    expect(about('layout.building-count')).toEqual({
      means: 'Buildings: How many main buildings the lot has (a strip mall’s 2 or 3 are the mall and its pads)', level: 'layout: what stands on a lot, and where',
      can: '1–6, in steps of 1', set: 'a lot, or anything it’s in', read: 'Lot layout',
    });
    expect(about('building.row').set).toBe('a block, or anything it’s in');
    expect(about('street.lanes').set).toBe('a street, or anything it’s in');
    expect(about('site.river-width').set).toBe('the whole city');
  });
});

describe('a name nothing knows', () => {
  it('is kept and shown where it was declared, and changes nothing', () => {
    const base = createCityDoc({ name: 'x', seed: 3, now: 'n', id: 'i', stages: STAGES, size: 3000 }), last = STAGES.findIndex(s => s.id === 'buildings');
    const make = (d: CityDoc) => generate({ doc: { ...d, generatedThrough: last }, fromStage: 0, stages: STAGES });
    const plain = make(base), block = byKind(plain.tree, 'block').find(b => b.attrs['block.zone'])!;
    const o: Override = { id: 'o', stage: block.stage, kind: 'block', anchor: pointIn(block), settings: { 'window.shutters': true, 'layout.gazebo': 2, folly: 'x' }, createdAt: 'a' };
    const doc = { ...base, parameters: { 'layout.gazebo': 1, 'mod.thing': 'y' }, overrides: [o] }, made = make(doc);
    expect(made.dropped).toEqual([]);
    expect(made.overrides).toEqual([o]);
    // (but for how long it took, and the digest of what each block was handed)
    const bare = (t: RegionNode) => JSON.stringify(t, (k, v) => (k === 'ms' || k === 'handed' ? undefined : v));
    expect(bare(made.tree) === bare(plain.tree)).toBe(true);
    const now = { ...doc, tree: made.tree };
    expect(unknownOn(now, now.tree).map(u => u.name)).toEqual(['layout.gazebo', 'mod.thing']);
    expect(unknownOn(now, byKind(now.tree, 'block').find(b => b.id === block.id)!).map(u => u.name)).toEqual(['window.shutters', 'layout.gazebo', 'folly']);
    expect(runBetween(editStateOf(now), editStateOf({ ...now, parameters: {}, overrides: [] }), STAGES)).toEqual(NOTHING);
  }, 60_000);
});
