import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import type { CityDoc, RegionNode } from '../doc/types.js';
import { makeSlab } from '../grammar/slab.js';
import { pieceNames } from '../naming/nameOf.js';
import type { Stage } from '../stages/types.js';
import { keyOf, setBy, treeRows, type Opened, type TreePiece } from './treeRows.js';

const stages = ['terrain', 'districts', 'blocks', 'lots'].map((id): Stage => ({ id, title: id, settings: [] }));
const node = (id: string, kind: string, stage: string, [x, z, w]: [number, number, number], children: RegionNode[] = [], attrs: RegionNode['attrs'] = {}): RegionNode =>
  ({ id, name: id, kind, stage, attrs, children, geometry: makeSlab([[[[x, z], [x + w, z], [x + w, z + w], [x, z + w]]]]) });
const city = (): CityDoc => {
  const doc = createCityDoc({ name: 'Ashford', seed: 1, now: 'n', id: 'o', stages: [] });
  const blocks = Array.from({ length: 40 }, (_, k) => node(`site/d:0/b:${k}`, 'block', 'blocks', [k * 10, 0, 10], k === 20 ? [0, 1, 2].map(i => node(`site/d:0/b:20/l:${i}`, 'lot', 'lots', [200 + i, 0, 1])) : []));
  doc.tree.children = [node('site/d:0', 'district', 'districts', [0, 0, 400], [node('site/d:0/s:0', 'local', 'blocks', [0, 50, 5], [], { roadName: 'Elm Street' }), ...blocks], { districtName: 'Downtown' }), node('site/d:1', 'district', 'districts', [400, 0, 100], [], { districtName: 'Alder' })];
  return doc;
};
const rows = (selected: string, over: { stage?: number; part?: string; inside?: TreePiece[]; near?: [number, number]; opened?: Opened; doc?: CityDoc } = {}) => {
  const doc = over.doc ?? city();
  return treeRows({ tree: doc.tree, names: pieceNames(doc), stages, stage: over.stage ?? 3, selected, part: over.part ?? null, inside: over.inside ?? [], near: over.near ?? null, user: setBy(doc), opened: over.opened ?? new Map() });
};
const told = (r: ReturnType<typeof rows>) => r.map(x => `${' '.repeat(x.depth)}${'piece' in x ? `${x.piece.label}${x.on === 'selected' ? ' <' : ''}` : 'list' in x ? `+${x.hidden}` : '?'}`);

describe('the tree', () => {
  it('opens the way down, what’s inside, and nothing else', () => {
    expect(told(rows('site'))).toEqual(['Ashford <', ' Alder', ' Downtown']);
    expect(told(rows('site/d:1'))).toEqual(['Ashford', ' Alder <', ' Downtown']);
    expect(told(rows('site/d:0/b:20/l:1'))).toEqual(['Ashford', ' Alder', ' Downtown', '  block 19', '  block 20', '  block 21', '   lot 1', '   lot 2 <', '   lot 3', '  block 22', '  +36', '  Elm Street']);
  });
  it('shows the pieces nearest the one selected, or where it was clicked', () => {
    const beside = rows('site/d:0/b:20').flatMap(r => ('piece' in r && r.piece.kind === 'block' ? [Number(r.piece.label.slice(6))] : []));
    expect(beside).toEqual([16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26]);
    expect(rows('site/d:0', { near: [395, 5] }).filter(r => 'piece' in r && r.piece.kind === 'block')).toHaveLength(10);
    expect(told(rows('site/d:0', { near: [395, 5] }))).toContain('  block 40');
  });
  it('opens a long list whole, by name if one is asked for', () => {
    expect(rows('site/d:0', { opened: new Map([['site/d:0#|blocks', '']]) }).filter(r => 'piece' in r && r.piece.kind === 'block')).toHaveLength(40);
    expect(told(rows('site/d:0', { opened: new Map([['site/d:0#|blocks', 'BLOCK 4']]) })).filter(x => /block|\+/.test(x))).toEqual(['  block 4', '  block 14', '  block 24', '  block 34', '  block 40', '  +35']);
  });
  it('has only what the stage shown has made', () => {
    expect(told(rows('site/d:0', { stage: 1 }))).toEqual(['Ashford', ' Alder', ' Downtown <']);
  });
  it('goes on inside a building', () => {
    const p = (part: string, label: string, inner: TreePiece[] = []): TreePiece => ({ key: keyOf('site/d:1', part), id: 'site/d:1', part, label, kind: part.split('/').at(-1)!.split(':')[0], inner });
    const inside = [p('story:1', 'floor 1', [p('story:1/wall:front', 'front wall', [p('story:1/wall:front/door', 'door')]), p('story:1/wall:rear', 'rear wall')]), p('story:2', 'floor 2', [p('story:2/wall:front', 'front wall')])];
    expect(told(rows('site/d:1', { part: 'story:1/wall:front', inside }))).toEqual(['Ashford', ' Alder', '  floor 1', '   front wall <', '    door', '   rear wall', '  floor 2', ' Downtown']);
  });
  it('marks where a user set something, and what it’s in', () => {
    const doc = city();
    doc.overrides = [{ id: 'a', stage: 'lots', kind: 'lot', anchor: [201.5, 0.5], settings: { 'lot.empty': true }, createdAt: '1' }];
    const by = (key: string) => rows('site/d:0/b:20', { doc }).flatMap(r => ('piece' in r && r.piece.id === key ? [r.user] : []))[0];
    expect([by('site/d:0/b:20/l:1'), by('site/d:0/b:20'), by('site/d:0'), by('site'), by('site/d:1')]).toEqual(['here', 'inside', 'inside', 'inside', undefined]);
  });
});
