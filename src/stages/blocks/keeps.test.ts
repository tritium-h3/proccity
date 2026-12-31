import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { walk } from '../../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../../doc/types.js';
import { pointIn } from '../../editor/reselect.js';
import type { Declarations, Declared } from '../../levels/types.js';
import { generate } from '../../pipeline/generate.js';
import { STAGES } from '../index.js';
import { steering, zoneKeeps } from './keeps.js';
import { BUILT, USES, type Zone } from './rules.js';
import type { DistrictType } from '../districts/rules.js';

const AT: Record<string, [DistrictType, number]> = { L: ['suburban', 3], H: ['town-core', 5], M: ['low-urban', 6], U: ['financial', 9] };
const keeping = (name: string, v: Declared) => BUILT.filter(z => zoneKeeps(z, ...AT[z[0]], [[name, v]], () => undefined));

describe('which zones can keep a value', () => {
  it('party walls: the H zones', () => expect(keeping('layout.party-wall', 'both').every(z => z[0] === 'H')).toBe(true));
  it('a campus: the M zones', () => expect(keeping('layout.fill', 'campus')).toEqual(BUILT.filter(z => z[0] === 'M')));
  it('stories by use: the zones with that use, in a building with several', () => {
    expect(keeping('stack.office-stories', 3)).toEqual(BUILT.filter(z => USES[z].includes('O')));
    expect(keeping('stack.shop-stories', 1)).toEqual(BUILT.filter(z => USES[z].includes('C')));
  });
  it('a house style: the zones of houses', () => expect(keeping('building.style', 'craftsman')).toEqual(['LR', 'HR']));
  it('steers by nothing that asks for nothing, nor by what no zone matters to', () => {
    expect(steering({ 'layout.party-wall': 'none', 'layout.garden': 'no', 'stack.shop-stories': 0, 'layout.rear-path': false, 'block.lot-size': 2, 'lot.empty': true } as Declarations)).toEqual([]);
  });
});

describe('a value declared on a block', () => {
  const base: CityDoc = { ...createCityDoc({ name: 'k', seed: 1, now: 'n', id: 'o', size: 6000, stages: STAGES }), generatedThrough: STAGES.findIndex(s => s.id === 'blocks') };
  const run = (overrides: Override[], parameters = {}) => generate({ doc: { ...base, overrides, parameters }, fromStage: 0, stages: STAGES });
  const zones = (tree: RegionNode) => { const out = new Map<string, Zone>(); walk(tree, n => { if (n.kind === 'block' && n.attrs['block.zone']) out.set(n.id, n.attrs['block.zone'] as Zone); }); return out; };
  const plain = run([]), was = zones(plain.tree);
  const block = (ok: (z: Zone) => boolean) => { let b: RegionNode | undefined; walk(plain.tree, n => { if (!b && n.kind === 'block' && n.attrs['block.zone'] && ok(n.attrs['block.zone'] as Zone)) b = n; }); return b!; };
  const on = (n: RegionNode, settings: Override['settings']): Override => ({ id: 'e', stage: n.stage, kind: n.kind, anchor: pointIn(n), settings, createdAt: '2026-12-30T00:00:00Z' });

  it('draws its zone among those that can keep it, and moves no other', () => {
    const b = block(z => z === 'HR' || z === 'LR'), after = zones(run([on(b, { 'stack.shop-stories': 1 })]).tree);
    expect(USES[after.get(b.id)!]).toContain('C');
    for (const [id, z] of was) if (id !== b.id) expect(after.get(id), id).toBe(z);
  }, 60_000);
  it('leaves a zone that can keep it', () => {
    const b = block(z => z === 'HCR');
    expect(zones(run([on(b, { 'stack.shop-stories': 1 })]).tree).get(b.id)).toBe('HCR');
  }, 60_000);
  it('leaves a zone declared', () => {
    const b = block(z => z === 'HR');
    expect(zones(run([on(b, { 'stack.shop-stories': 1, 'block.zone': 'HR' })]).tree).get(b.id)).toBe('HR');
  }, 60_000);
  it('makes a whole sub-district a park, scraps and all, and moves no other’s', () => {
    const sub = (() => { let best: RegionNode | undefined; walk(plain.tree, n => { if (n.kind === 'subdistrict' && n.attrs['subdistrict.step'] !== 0 && n.children.length > (best?.children.length ?? 0)) best = n; }); return best!; })();
    const after = zones(run([on(sub, { 'block.zone': 'PK' })]).tree);
    for (const [id, z] of was) expect(after.get(id), id).toBe(id.startsWith(`${sub.id}/`) ? 'PK' : z);
  }, 60_000);
  it('steers nothing from above', () => expect(zones(run([], { 'stack.shop-stories': 1 }).tree)).toEqual(was), 60_000);
});
