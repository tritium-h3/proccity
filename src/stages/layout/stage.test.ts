import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { walk } from '../../doc/tree.js';
import type { RegionNode } from '../../doc/types.js';
import { checkPartition } from '../../grammar/partition.js';
import { area } from '../../grammar/polygon.js';
import { blockLayout, blockStream } from '../blocks/layout.js';
import { generate } from '../../pipeline/generate.js';
import { STAGES } from '../index.js';
import { defaultsFor } from '../settings.js';
import { layLot, piecesOf } from './stage.js';

let cached: RegionNode | undefined;
function city(): RegionNode {
  if (!cached) {
    const base = createCityDoc({ name: 'layout', seed: 1, now: 'n', id: 'o', stages: STAGES.map(st => ({ id: st.id, defaults: defaultsFor(st.settings) })) });
    cached = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES }).tree;
  }
  return cached;
}
const lotsOf = () => { const out: { lot: RegionNode; block: RegionNode }[] = []; walk(city(), n => { if (n.kind === 'block') for (const c of n.children) if (c.kind === 'lot') out.push({ lot: c, block: n }); }); return out; };

describe('layout stage', () => {
  it('comes right after lots', () => {
    const ids = STAGES.map(s => s.id);
    expect(ids.indexOf('layout')).toBe(ids.indexOf('lots') + 1);
  });

  it('lays out every zoned lot, its pieces partitioning it', { timeout: 120_000 }, () => {
    const all = lotsOf();
    expect(all.length).toBeGreaterThan(10_000);
    for (const [i, { lot }] of all.entries()) {
      expect(lot.children.length, lot.id).toBeGreaterThan(0);
      if (i % 40) continue;
      // Clipper's millimeter rounding along cut lines: allow 1 mm per meter of outline (as districts do).
      const outline = lot.geometry.footprint.flat().reduce((m, r) => m + r.reduce((t, p, k) => t + Math.hypot(r[(k + 1) % r.length][0] - p[0], r[(k + 1) % r.length][1] - p[1]), 0), 0);
      const r = checkPartition(lot.geometry, lot.children.map(c => c.geometry), Math.max(1e-4, (1e-3 * outline) / area(lot.geometry.footprint)));
      expect(r.problems, lot.id).toEqual([]);
    }
    const s = city().data!.layoutStats!;
    expect(s.threw).toBe(0);
    expect(s.empty / s.lots).toBeLessThan(0.06);
  });

  it('gives every building a footprint, a height and a role; vacant lots none', () => {
    for (const { lot } of lotsOf()) {
      const bs = lot.children.filter(c => c.kind === 'building');
      if (lot.attrs['lot.empty'] === 'yes') { expect(bs, lot.id).toHaveLength(0); continue; }
      for (const b of bs) {
        expect(Number(b.attrs.height), b.id).toBeGreaterThan(2);
        expect(['main', 'garage']).toContain(b.attrs.role);
      }
    }
  });

  it('builds a row block\'s lots side line to side line, at its setback', () => {
    let rows = 0;
    for (const { lot, block } of lotsOf()) {
      if (block.attrs['layout.party-wall'] !== 'both' || lot.data?.layout?.['lot.empty'] !== 'no') continue;
      rows++;
      expect(lot.children.some(c => c.kind === 'building'), lot.id).toBe(true);
      // made above: the lot stores none of the block's decisions
      expect(lot.data!.layout!['layout.setback'], lot.id).toBeUndefined();
      expect(lot.data!.layout!['layout.side-yard'], lot.id).toBeUndefined();
    }
    expect(rows).toBeGreaterThan(500);
  });

  it('stores a lot\'s decisions, which rebuild the same pieces', () => {
    const { lot, block } = lotsOf().find(x => x.lot.attrs['lot.empty'] !== 'yes' && x.block.attrs['block.zone'] === 'LR')!;
    const ancestry: RegionNode[] = [];
    walk(city(), n => { if (lot.id.startsWith(n.id + '/') && n !== lot) ancestry.push(n); });
    // Rebuilt from its stored decisions, whatever the stream: the same pieces.
    const rebuilt = piecesOf(lot, layLot(lot, ancestry, String(block.attrs['block.zone']), 12345, lot.data!.layout));
    expect(rebuilt.map(c => [c.kind, c.geometry])).toEqual(lot.children.map(c => [c.kind, c.geometry]));
  });
});

describe('the block\'s row decisions', () => {
  it('only in H zones, and every draw made whatever the outcome', () => {
    expect(blockLayout('LR', blockStream(1, 'b'), { storefront: 1, other: 1 })).toEqual({});
    expect(blockLayout('MCR', blockStream(1, 'b'), { storefront: 1, other: 1 })).toEqual({});
    const row = blockLayout('HCR', blockStream(1, 'b'), { storefront: 1, other: 1 });
    expect(row).toMatchObject({ 'layout.party-wall': 'both', 'layout.setback': 0 });
    expect(blockLayout('HCR', blockStream(1, 'b'), { storefront: 0, other: 0 })).toEqual({ 'layout.party-wall': 'none' });
    const hr = blockLayout('HR', blockStream(2, 'c'), { storefront: 0, other: 1 });
    expect(Number(hr['layout.setback'])).toBeGreaterThanOrEqual(2);
  });
});
