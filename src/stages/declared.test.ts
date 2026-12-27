import { describe, expect, it } from 'vitest';
import type { RegionNode } from '../doc/types.js';
import { createSite } from '../doc/create.js';
import { answersOf, declarer } from './declared.js';

const node = (id: string, attrs: RegionNode['attrs'], data?: RegionNode['data']): RegionNode => ({ ...createSite(100), id, attrs, ...(data ? { data } : {}) });

describe('what is declared on the way down', () => {
  const path = [node('site', { type: 'Suburban', 'building.style': 'colonial' }), node('b', { 'building.style': 'craftsman', 'castle.moat': 'wide' }, { row: { 'layout.setback': 2 } }), node('lot', { 'lot.empty': true })];
  it('takes level.value attributes and the row, for known levels', () => {
    expect(answersOf(declarer({}).on(path))).toEqual({ 'building.style': 'craftsman', 'layout.setback': 2, 'lot.empty': true });
  });
  it('puts the parameters at the top and users\u2019 values on their pieces, a lot\u2019s after its row', () => {
    const layer = { values: new Map([['lot', { 'layout.setback': 9 }]]), edits: new Map([['lot', { 'layout.setback': { id: 'o1', at: 't' } }]]) };
    const g = declarer({ 'wall.color': ['white', 'cream'], 'site.cell-size': 1200 }, layer).on(path);
    expect(g['wall.color']).toEqual([{ value: ['white', 'cream'], by: 'user', id: 'parameters:wall.color', depth: 0 }]);
    expect(answersOf(g)['layout.setback']).toBe(9);
  });
  it('tries a row in place of the stored one without remembering it', () => {
    const d = declarer({});
    expect(answersOf(d.on(path, { 'layout.setback': 4 }))['layout.setback']).toBe(4);
    expect(answersOf(d.on(path))['layout.setback']).toBe(2);
  });
});
