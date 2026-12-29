import { countsOf } from '../../pipeline/reports.js';
import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { walk } from '../../doc/tree.js';
import type { RegionNode } from '../../doc/types.js';
import { LOT_DECISIONS } from '../../levels/building.js';
import { derive, nodes } from '../../levels/derive.js';
import { generate } from '../../pipeline/generate.js';
import { declaredIn } from '../../pipeline/declaredIn.js';
import { answersOf } from '../declared.js';
import { edited, on } from '../../pipeline/testing.js';
import { STAGES } from '../index.js';
import { kindsOf } from '../../pipeline/gaveUp.js';
import type { GaveUp } from '../types.js';
import { describe as describeBuilding } from './describe.js';

let cached: RegionNode | undefined, gaveUp: GaveUp[] = [];
function city(): RegionNode {
  if (!cached) {
    const base = createCityDoc({ name: 'buildings', seed: 1, now: 'n', id: 'o', stages: STAGES });
    ({ tree: cached, gaveUp } = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES }));
  }
  return cached;
}
/** Every lot with buildings, with its block. */
const lotsOf = () => {
  const out: { lot: RegionNode; block: RegionNode; buildings: RegionNode[] }[] = [];
  walk(city(), n => { if (n.kind === 'block') for (const c of n.children) { const bs = c.children.filter(x => x.kind === 'building'); if (bs.length) out.push({ lot: c, block: n, buildings: bs }); } });
  return out;
};
const lotOf = new Map<string, RegionNode>();
let declared: ReturnType<typeof declaredIn>;
/** A building's whole description, with what it's given from above. */
const described = (b: RegionNode) => {
  if (!lotOf.size) { declared = declaredIn({ tree: city(), parameters: {}, overrides: [] }, STAGES); for (const { lot, buildings } of lotsOf()) for (const x of buildings) lotOf.set(x.id, lot); }
  return describeBuilding(b, lotOf.get(b.id)!, declared);
};
/** A decision as the building took it: made by it, else given. */
const valueOf = (b: RegionNode, name: string) => { const d = described(b); return d && (d.decisions[name] ?? answersOf(d.given)[name]); };

describe('buildings stage', () => {
  it('comes right after the layout', () => {
    expect(STAGES.map(s => s.id).slice(-4)).toEqual(['layout', 'buildings', 'streets', 'furniture']);
  });

  it('describes most buildings, adding no regions', { timeout: 180_000 }, () => {
    const s = countsOf(city(), 'buildings');
    expect(s.buildings).toBeGreaterThan(10_000);
    expect(s.threw).toBe(0);
    // houses on L and T plans wait for wings; little else refuses
    expect(s.refused / s.buildings).toBeLessThan(0.08);
    walk(city(), n => { expect(n.stage, n.id).not.toBe('buildings'); });
  });

  it('describes every shop, office and apartment building: only houses may refuse', () => {
    const none = lotsOf().filter(({ block }) => !['LR', 'HR'].includes(String(block.attrs['block.zone']))).flatMap(({ buildings }) => buildings.filter(b => !b.data?.building).map(b => `${b.id} ${b.attrs.height} m`));
    expect(none).toEqual([]);
  });

  // What a stage is handed it must be able to make. These can't be yet: take a line away when it's fixed, and never add
  // one without knowing why (`npx tsx scripts/gave-up.ts` tells of each in full).
  it('gives up only on what is known to be left to do', () => {
    const undescribed = lotsOf().flatMap(({ buildings }) => buildings.filter(b => !b.data?.building).map(b => b.id));
    expect(gaveUp.filter(g => g.stage === 'buildings').map(g => g.piece).sort()).toEqual(undescribed.sort());
    const known = [
      /^buildings: [LH]R main: building: a house on several parts waits for wings$/,
      /^buildings: HR main: building: building\.style was made above as [\w-]+, which this building can't take$/, // its row's
      /^buildings: [LH]R garage: building: building\.style was made above as [\w-]+, which this building can't take$/, // its house's
      /^blocks: [\w-]+ block: no zone of its district may face its roads$/,
    ];
    expect(kindsOf(gaveUp).filter(k => !known.some(r => r.test(k.kind)))).toEqual([]);
  });

  it('rebuilds each building from its description: the same decisions, drawn or not', { timeout: 60_000 }, () => {
    let checked = 0;
    for (const { buildings } of lotsOf()) for (const b of buildings) {
      if (!b.data?.building || checked++ % 97) continue;
      const d = described(b)!;
      const input = { footprint: [], context: { sides: [], entrances: [] }, shape: d.shape, height: Number(b.attrs.height), plinth: 0, given: d.given, decisions: d.decisions };
      // on flat ground a stored value made for a plinth may be adjusted, never refused
      const r = derive('building', input);
      expect(r.model.colours.length, b.id).toBeGreaterThan(0);
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it('gives a lot\'s buildings one style and one set of colors', () => {
    let shared = 0;
    for (const { buildings } of lotsOf()) {
      const both = buildings.filter(b => b.data?.building);
      if (both.length < 2) continue;
      shared++;
      for (const name of LOT_DECISIONS) {
        const values = new Set(both.map(b => valueOf(b, name)).filter(v => v !== undefined));
        expect(values.size, `${both[0].id} ${name}`).toBeLessThanOrEqual(1);
      }
    }
    expect(shared).toBeGreaterThan(100);
  });

  it('builds a uniform row block in one style and one wall color', () => {
    let rows = 0;
    const byBlock = new Map<string, RegionNode[]>();
    for (const { block, buildings } of lotsOf()) if (block.data?.row?.['building.row'] === 'uniform') byBlock.set(block.id, [...(byBlock.get(block.id) ?? []), ...buildings.filter(b => b.data?.building)]);
    for (const [id, bs] of byBlock) {
      if (bs.length < 2) continue;
      rows++;
      expect(new Set(bs.map(b => valueOf(b, 'building.style'))).size, id).toBe(1);
      expect(new Set(bs.map(b => valueOf(b, 'wall.color'))).size, id).toBe(1);
    }
    expect(rows).toBeGreaterThan(10);
  });

  it('stores a building\'s story heights within their use\'s range', () => {
    for (const { buildings } of lotsOf().slice(0, 3000)) for (const b of buildings) {
      const d = b.data?.building?.decisions;
      if (!d) continue;
      if (d['stack.shop-height'] !== undefined) expect(Number(d['stack.shop-height'])).toBeGreaterThanOrEqual(4);
      if (d['stack.home-height'] !== undefined) expect(Number(d['stack.home-height'])).toBeLessThanOrEqual(3.2);
    }
    expect([...nodes(derive('building', { footprint: [[-5, 4], [5, 4], [5, -4], [-5, -4]], context: { sides: [0, 1, 2, 3].map(() => ({ facing: 'neighbor' as const, distance: 3 })), entrances: [] }, height: 9, plinth: 0 }).tree)].length).toBeGreaterThan(5);
  });

  it('lets a user give one building of a uniform row a style its row’s colors don’t go with', { timeout: 60_000 }, () => {
    const b = lotsOf().filter(x => x.block.data?.row?.['building.row'] === 'uniform').flatMap(x => x.buildings)
      .find(x => x.data?.building && valueOf(x, 'building.style') === 'concrete' && String(valueOf(x, 'wall.color')).includes('concrete'))!;
    const o = on(b, { 'building.style': 'stucco' }, 'u'), doc = { ...createCityDoc({ name: 'buildings', seed: 1, now: 'n', id: 'o', stages: STAGES }), generatedThrough: STAGES.length - 1, tree: city(), overrides: [] };
    const { doc: { tree }, result } = edited(doc, { ...doc, overrides: [o] })!;
    expect(result.dropped).toEqual([]);
    let now: RegionNode | undefined, lot: RegionNode | undefined;
    walk(tree, n => { if (n.kind === 'lot' && b.id.startsWith(`${n.id}/`)) lot = n; if (n.id === b.id) now = n; });
    const d = describeBuilding(now!, lot!, declaredIn({ tree, parameters: {}, overrides: [o] }, STAGES))!;
    const all = { ...answersOf(d.given), ...d.decisions };
    expect(all['building.style']).toBe('stucco');
    expect(String(all['wall.color'])).not.toContain('concrete');
  });
});
