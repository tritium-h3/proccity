import { countsOf } from '../../pipeline/reports.js';
import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { heldBy, walk } from '../../doc/tree.js';
import type { RegionNode } from '../../doc/types.js';
import { checkPartition } from '../../grammar/partition.js';
import { area } from '../../grammar/polygon.js';
import { generate } from '../../pipeline/generate.js';
import { FACES, type Zone } from '../blocks/rules.js';
import { STAGES } from '../index.js';
import { BIG_LOT } from './rules.js';

let cached: RegionNode | undefined;
function city(): RegionNode {
  if (!cached) {
    const base = createCityDoc({ name: 'lots', seed: 1, now: 'n', id: 'o', stages: STAGES });
    cached = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES }).tree;
  }
  return cached;
}
const outline = (n: RegionNode) => n.geometry.footprint.flat().reduce((m, ring) => m + ring.reduce((s, p, i) => {
  const q = ring[(i + 1) % ring.length];
  return s + Math.hypot(q[0] - p[0], q[1] - p[1]);
}, 0), 0);

describe('lots stage', () => {
  it('comes after blocks', () => {
    const ids = STAGES.map(s => s.id);
    expect(ids.indexOf('lots')).toBe(ids.indexOf('blocks') + 1);
  });

  it('partitions every zoned block into lots (and open ground), each fronting an allowed road', () => {
    let blocks = 0, lots = 0, open = 0;
    walk(city(), n => {
      if (n.kind !== 'block') return;
      if (!n.attrs['block.zone']) { open++; expect(n.children.map(k => k.kind), n.id).toEqual(['open']); expect(n.children[0].geometry, n.id).toEqual(n.geometry); return; }
      blocks++;
      expect(n.children.length, n.id).toBeGreaterThan(0);
      const edges = (outline(n) + n.children.reduce((m, k) => m + outline(k), 0)) / 2;
      const tol = Math.max(1e-6, (edges * 1e-3) / area(n.geometry.footprint));
      expect(checkPartition(n.geometry, n.children.map(k => k.geometry), tol).problems, n.id).toEqual([]);
      for (const l of n.children) {
        if (l.kind !== 'lot') { expect(l.kind).toBe('open'); continue; }
        lots++;
        expect(FACES[n.attrs['block.zone'] as Zone], `${l.id} ${l.attrs.edges}`).toContain(l.attrs.front);
        expect(String(l.attrs.edges).length).toBe(l.geometry.footprint.flat().reduce((m, r) => m + r.length, 0));
      }
    });
    expect(open).toBeGreaterThan(0);
    expect(blocks).toBeGreaterThan(1000);
    expect(lots).toBeGreaterThan(10_000);
    expect(lots).toBeLessThan(90_000);
  }, 300_000);

  it('keeps most big-lot blocks as one lot, but urban ones as a few square lots', () => {
    const URBAN = ['low-urban', 'urban', 'financial'];
    let big = 0, single = 0, urban = 0, urbanLots = 0;
    const typeOf = heldBy(city(), 'district', 'district.type');
    walk(city(), n => {
      if (n.kind !== 'block' || !BIG_LOT.has(n.attrs['block.zone'] as Zone)) return;
      const lots = n.children.filter(k => k.kind === 'lot').length;
      if (URBAN.includes(String(typeOf(n.id)))) { urban++; urbanLots += lots; return; }
      big++;
      if (lots === 1) single++;
    });
    expect(big).toBeGreaterThan(20);
    expect(single / big).toBeGreaterThan(0.7);
    expect(urban).toBeGreaterThan(20);
    expect(urbanLots / urban).toBeGreaterThan(1.2);
    expect(urbanLots / urban).toBeLessThan(3);
  }, 300_000);

  it('records its numbers', () => {
    const s = countsOf(city(), 'lots');
    expect(s.lots).toBeGreaterThan(0);
  }, 300_000);
});
