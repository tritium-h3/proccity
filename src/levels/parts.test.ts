import { describe, expect, it } from 'vitest';
import { givingWay } from './decide.js';
import { derive, Refusal } from './derive.js';
import { partsIn, pathLabel, wayTo, type Part } from './parts.js';
import type { BuildInput, Declaration, Given } from './types.js';

// 12 m along the street (front at +z), 9 m deep, a door in front
const input = (given: Given = {}): BuildInput => ({
  footprint: [[0, 9], [12, 9], [12, 0], [0, 0]], height: 10, plinth: 0.5,
  context: { sides: [{ facing: 'street-L', distance: 6 }, { facing: 'neighbor', distance: 6 }, { facing: 'open', distance: 9 }, { facing: 'neighbor', distance: 6 }], entrances: [{ side: 0, left: 5, right: 6, low: 0, high: 2.1, kind: 'pedestrian', main: true }] },
  given: { 'block.zone': 'LR', 'building.role': 'main', 'building.style': 'colonial', ...given },
});
const all = (parts: Part[]): Part[] => parts.flatMap(p => [p, ...all(p.children)]);
const on = (piece: string, value: string, id = piece): Declaration => ({ value, by: 'user', id, depth: 9, piece });
const attr = (p: Part, k: string) => { for (let n: Part['node'] | null = p.node; n; n = n.parent) if (k in n.attrs) return n.attrs[k]; return undefined; };

describe('the pieces inside a building', () => {
  const d = derive('building', input()), parts = partsIn(d.tree), byPath = new Map(all(parts).map(p => [p.path, p]));
  it('are floors, walls and windows, by where they lie', () => {
    expect(byPath.get('story:1')?.label).toBe('floor 1');
    expect(byPath.get('story:1/wall:front')?.label).toBe('front wall');
    expect([...byPath.keys()].filter(k => /^story:1\/wall:[a-z]+$/.test(k)).sort()).toEqual(['story:1/wall:front', 'story:1/wall:left', 'story:1/wall:rear', 'story:1/wall:right']);
    expect(byPath.has('roof')).toBe(true);
    // the front wall holds the door; the right one is on the right seen from the street
    expect([...byPath.keys()].some(k => k.startsWith('story:1/wall:front/door-bay'))).toBe(true);
    const xs = (p: string) => byPath.get(p)!.node.shape.poly.map(q => q[0]);
    expect(Math.min(...xs('story:1/wall:right'))).toBeGreaterThan(Math.max(...xs('story:1/wall:left')));
    // windows count from the left seen from outside
    const x = (p: string) => byPath.get(p)!.node.shape.poly[0][0];
    expect(x('story:2/wall:front/window-bay:1')).toBeLessThan(x('story:2/wall:front/window-bay:2'));
  });
  it('no two share a path, and each reads as it’s labeled', () => {
    expect(byPath.size).toBe(all(parts).length);
    for (const p of all(parts)) expect(pathLabel(p.path)).toBe(wayTo(parts, p.path).map(x => x.label).join(' › '));
  });
  it('hold values of their own, which reach only what’s inside them', () => {
    const given: Given = { 'wall.color': [{ value: 'white', by: 'user', id: 'house', depth: 5 }, on('story:2/wall:front', 'red')] };
    const r = derive('building', input(given)), got = new Map(all(partsIn(r.tree)).map(p => [p.path, attr(p, 'wall.color')]));
    expect(r.missing).toEqual([]);
    for (const [path, color] of got) if (path.startsWith('story')) expect(color, path).toBe(path === 'story:2/wall:front' || path.startsWith('story:2/wall:front/') ? 'red' : 'white');
    expect(r.model.colours).not.toEqual(derive('building', input({ 'wall.color': 'white' })).model.colours);
  });
  it('one that isn’t there, or that can’t be built, gives way alone', () => {
    const given: Given = { 'wall.color': [on('story:9/wall:front', 'red', 'gone'), on('story:1/wall:front', 'red', 'kept')], 'roof.form': [on('roof', 'mansard', 'bad')] };
    expect(derive('building', input({ 'wall.color': given['wall.color'] })).missing).toEqual(['story:9/wall:front']);
    const r = givingWay({ ...input().given, ...given }, g => {
      const x = derive('building', { ...input(), given: g });
      if (x.missing.length) throw new Refusal('building', `no ${x.missing[0]}`);
      return x;
    });
    // a colonial house takes no mansard
    expect(r.gaveWay.map(g => g.declaration.id).sort()).toEqual(['bad', 'gone']);
  });
});
