import { describe, expect, it } from 'vitest';
import type { Override } from '../doc/types.js';
import type { DropReason } from '../pipeline/overrides.js';
import { createCityDoc } from '../doc/create.js';
import { STAGES } from '../stages/index.js';
import { decidedOf, type Decided } from './history.js';
import { describeChange, describeDrop, told, valueLabel } from './tell.js';
import { CATALOG } from '../stages/catalog.js';

const names = { of: (id: string) => ({ a: '123 Main St', b: '9 Oak Ave › garage' })[id] ?? id, trail: () => [], within: () => [] };
const o = (settings: Override['settings'], kind = 'district'): Override => ({ id: 'o', stage: 'districts', kind, anchor: [0, 0], settings, createdAt: '' });
const drop = (reason: DropReason, more = {}, kind?: string) => describeDrop({ override: o({ 'building.style': 'craftsman' }, kind), reason, detail: '', ...more }, undefined, names);

describe('telling the user', () => {
  it('reads values by their labels, units and limits', () => {
    expect(told('building.style', ['craftsman', 'second-empire'])).toBe('Style: Craftsman or Second empire');
    expect(valueLabel(CATALOG.get('layout.setback'), { min: 3, max: 10 })).toBe('3–10 m');
    expect(told('lot.empty', true)).toBe('Empty: yes');
    expect(valueLabel(CATALOG.get('roof.pitch'), 30)).toBe('30°');
  });
  it('names up to three places, else counts them', () => {
    expect(drop('not-held', { missed: 2, of: 90, piece: 'building', places: ['a', 'b'] })).toBe('“Style: Craftsman” doesn’t fit 123 Main St or 9 Oak Ave › garage.');
    expect(drop('not-held', { missed: 41, of: 380, piece: 'building', places: ['a', 'b', 'a'] }, 'city')).toBe('“Style: Craftsman” doesn’t fit 41 of 380 buildings in the whole city.');
    expect(drop('nowhere')).toBe('“Style: Craftsman” fits nothing in a district, so it was removed.');
  });
  it('says why an edit was dropped', () => {
    expect(drop('no-region')).toMatch(/there’s no district at that spot/);
    expect(drop('no-region', { detail: 'pond' })).toMatch(/is now a pond/);
    expect(drop('superseded')).toMatch(/newer value replaced it/);
  });
});

describe('telling what was undone', () => {
  const doc = createCityDoc({ name: 'd', seed: 1, now: 'n', id: 'o', stages: STAGES }), was = decidedOf(doc);
  const after = (change: (s: Decided) => void) => { const s = decidedOf(doc); change(s); return s; };
  const text = (a: Decided, b: Decided) => describeChange(a, b, doc).text;
  it('names a value and where it was set', () => {
    expect(text(was, after(s => { s.parameters['building.style'] = 'craftsman'; }))).toBe('Style: Craftsman on the whole city');
    expect(text(after(s => { s.parameters['building.style'] = 'craftsman'; }), was)).toBe('Style cleared (Craftsman) on the whole city');
  });
  it('names a reroll, and counts the rest', () => {
    expect(text(was, after(s => { s.stages[0].seedOffset = 1; }))).toBe('Terrain rerolled');
    expect(text(was, after(s => { s.seed = 7; s.site.size = 20000; }))).toBe('seed 7, and 1 more');
  });
});
