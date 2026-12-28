// Edits that reach a block's zone or its lots: made on the block alone, they come out as in the whole city.
import { beforeAll, describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { ancestry } from '../doc/tree.js';
import type { CityDoc } from '../doc/types.js';
import type { Candidates } from '../levels/types.js';
import { centroid, containsPoint } from '../grammar/polygon.js';
import { STAGES } from '../stages/index.js';
import { optionsAt } from '../stages/options.js';
import { generate } from './generate.js';
import { again, bare, checking, gather, on } from './testing.js';

const BLOCKS = STAGES.findIndex(s => s.id === 'blocks'), LOTS = BLOCKS + 1;
let base: CityDoc;
beforeAll(() => {
  const d = { ...createCityDoc({ name: 'd', seed: 1, now: 'n', id: 'o', size: 5000, stages: STAGES }), generatedThrough: STAGES.length - 1 };
  base = { ...d, tree: generate({ doc: d, fromStage: 0, stages: STAGES }).tree };
}, 60_000);

describe('zones and lots, a block at a time', { timeout: 60_000 }, () => {
  const check = checking(() => base, BLOCKS);
  // A block whose zone may be another, and that other.
  const rezoned = (nth = 0) => {
    const doc = { ...base }, block = gather(base.tree, 'block').filter(b => {
      const c = optionsAt(ancestry(base.tree, b.id), 'block.zone');
      return b.children.length > 3 && !!c && 'values' in c && c.values.length > 1;
    })[nth], c = optionsAt(ancestry(doc.tree, block.id), 'block.zone') as Extract<Candidates, { values: unknown }>;
    return { block, zone: String(c.values.find(x => x.value !== block.attrs['block.zone'])!.value) };
  };
  // Several edits at once, on blocks apart, so the whole city is made again only once for them all.
  check('zones on blocks, one of them impossible', BLOCKS, () => {
    const a = rezoned(), b = rezoned(7), { block } = rezoned(15), c = optionsAt(ancestry(base.tree, block.id), 'block.zone') as Extract<Candidates, { values: unknown }>;
    return [
      on(a.block, { 'block.zone': a.zone }, 'a'), on(b.block, { 'block.zone': b.zone }, 'b'),
      on(block, { 'block.zone': ['UR', 'LR'].find(z => !c.values.some(x => x.value === z))! }, 'c'),
    ];
  });
  check('a zone on a sub-district', BLOCKS, () => {
    const { block, zone } = rezoned();
    return [on(ancestry(base.tree, block.id).find(n => n.kind === 'subdistrict')!, { 'block.zone': zone }, 'u')];
  });
  check('the size of a block’s lots, and an empty lot elsewhere', LOTS, () => {
    const empty = rezoned(7).block.children.find(l => l.kind === 'lot' && l.children.length > 1 && containsPoint(l.geometry.footprint, centroid(l.geometry.footprint)))!;
    return [on(rezoned().block, { 'block.lot-size': 1.6 }, 'a'), on(empty, { 'lot.empty': true }, 'b')];
  });

  it('empties a single lot, and fills it again', () => {
    const lot = gather(base.tree, 'lot').find(l => l.children.some(c => c.kind === 'building') && containsPoint(l.geometry.footprint, centroid(l.geometry.footprint)))!, o = on(lot, { 'lot.empty': true }, 'u');
    const { tree } = again({ ...base, overrides: [o] }, [o], LOTS), now = gather(tree, 'lot').find(l => l.id === lot.id)!;
    expect(gather(now, 'building')).toEqual([]);
    expect(bare(again({ ...base, tree, overrides: [] }, [o], LOTS).tree)).toEqual(bare(base.tree));
  });

  it('puts a block back as it was, addresses and all, and never gives two lots one address', () => {
    for (const nth of [0, 7, 15]) {
      const { block, zone } = rezoned(nth), o = on(block, { 'block.zone': zone }, 'u');
      const { tree, part } = again({ ...base, overrides: [o] }, [o], BLOCKS);
      const now = { ...base, tree, overrides: part.overrides }, addresses = gather(tree, 'lot').flatMap(l => l.attrs.address ?? []);
      expect(new Set(addresses).size).toBe(addresses.length);
      expect(bare(again({ ...now, overrides: [] }, [o], BLOCKS).tree)).toEqual(bare(base.tree));
    }
  });
});
