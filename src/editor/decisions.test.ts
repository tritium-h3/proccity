import { beforeAll, describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { ancestry, heldBy, walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { centroid, containsPoint } from '../grammar/polygon.js';
import { nearestStep } from '../levels/decide.js';
import { nodes } from '../levels/derive.js';
import { HEIGHT_PARTS } from '../levels/stories.js';
import type { Declaration, Declarations, Entry } from '../levels/types.js';
import { declaredIn } from '../pipeline/declaredIn.js';
import { generate } from '../pipeline/generate.js';
import { STAGES } from '../stages/index.js';
import { levelsIn, partsIn, wayTo, type LevelPiece } from '../levels/parts.js';
import { pointIn } from './reselect.js';
import { aboveInside, allAbove, awaiting, derivationOf, editIdOf, exceptions, holderOf, namesChanged, newlyConflicting, partSheet, placed, possible, rowOf, rowsByLevel, setWhere, sheetOf, within, type Row, type Sheet } from './decisions.js';

const setback: Entry = { key: 'layout.setback', label: 'Setback', type: 'number', min: 0, max: 60, step: 0.5, unit: 'm' };
const path = ['site', 'site/d', 'site/d/l'].map(id => ({ id, attrs: {} }) as RegionNode);
const user = (value: Declaration['value'], depth: number, id = `u${depth}`): Declaration => ({ value, by: 'user', id, depth });
const rule = (value: Declaration['value'], depth: number): Declaration => ({ value, by: 'rule', depth });

describe('what holds on a piece, and where it came from', () => {
  it('undeclared, drawn, declared here or above', () => {
    expect(rowOf({ ...setback, default: 4 }, path, [])).toMatchObject({ source: 'undeclared', value: 4 });
    expect(rowOf(setback, path, [rule(3, 3)])).toMatchObject({ source: 'drawn', value: 3 });
    expect(rowOf(setback, path, [user(5, 3), rule(5, 3)])).toMatchObject({ source: 'here', value: 5, mine: 5 });
    expect(rowOf(setback, path, [user(5, 2)])).toMatchObject({ source: 'above', value: 5, from: { id: 'site/d', by: 'user' }, limit: { value: 5 } });
    expect(rowOf(setback, path, [user(5, 0)])).toMatchObject({ source: 'above', from: { id: null } });
  });
  it('drawn within a limit from above', () => {
    const r = rowOf(setback, path, [user({ min: 3, max: 10 }, 2), rule(7, 3)]);
    expect(r).toMatchObject({ source: 'drawn', value: 7, limit: { value: { min: 3, max: 10 }, from: { id: 'site/d' } } });
    expect(r.gaveWay).toBeUndefined();
  });
  it('a user’s that didn’t fit is told apart', () => {
    expect(rowOf(setback, path, [user(30, 2), rule(7, 3)])).toMatchObject({ source: 'drawn', value: 7, gaveWay: { value: 30, from: { id: 'site/d' } } });
    // noted on the piece: nothing stored contradicts it
    expect(rowOf(setback, path, [user(30, 2)], { value: 7, candidates: { min: 0, max: 20, step: 1 } }, [{ id: 'u2', value: 30 }])).toMatchObject({ source: 'drawn', value: 7, gaveWay: { value: 30 } });
  });
  it('one just set shows as set, until the city tells whether it fits', () => {
    const here = rowOf(setback, path, [user(5, 3)], { value: 3, candidates: { min: 1, max: 9, step: 1 } }), above = rowOf(setback, path, [user(5, 2)], { value: 3, candidates: { min: 1, max: 9, step: 1 } });
    expect([here.value, above.value]).toEqual([3, 3]);
    expect(awaiting(here)).toMatchObject({ value: 5, source: 'here', mine: 5 });
    expect(awaiting(above)).toMatchObject({ value: 5, source: 'above', from: { id: 'site/d', by: 'user' } });
    expect(awaiting({ ...here, gaveWay: { value: 5, from: { id: 'site/d', by: 'user' } } }).gaveWay).toBeUndefined();
    const o = (id: string, v: number) => ({ id, settings: { 'layout.setback': v, 'block.zone': 'LR' } }) as unknown as Override;
    expect(namesChanged({ overrides: [o('a', 1)], parameters: { x: 1 } }, { overrides: [o('a', 2)], parameters: { x: 1, y: 2 } }).sort()).toEqual(['layout.setback', 'y']);
  });
  it('an override goes against what’s above, which still shows', () => {
    expect(rowOf(setback, path, [user(5, 2), user(1, 3)])).toMatchObject({ source: 'here', value: 1, mine: 1, limit: { value: 5 } });
  });
  it('knows whether a value keeps within what’s above', () => {
    expect(within({ min: 3, max: 10 }, 4)).toBe(true);
    expect(within({ min: 3, max: 10 }, { min: 2, max: 4 })).toBe(false);
    expect(within(['a', 'b'], ['b'])).toBe(true);
    expect(within(['a', 'b'], 'c')).toBe(false);
    expect(within(5, 5)).toBe(true);
    expect(within(5, 6)).toBe(false);
    expect(within(true, false)).toBe(false);
    expect(within(true, [true, false])).toBe(false);
    expect(within([true, false], false)).toBe(true);
  });
});

describe('the inspector on a real city', { timeout: 120_000 }, () => {
  let base: CityDoc, suburb: RegionNode;
  const gather = (tree: RegionNode, kind: string) => { const out: RegionNode[] = []; walk(tree, n => { if (n.kind === kind) out.push(n); }); return out; };
  const on = (n: RegionNode, settings: Declarations, id = 'u', at = 1): Override => ({ id, stage: n.stage, kind: n.kind, anchor: centroid(n.geometry.footprint), settings, createdAt: `2026-12-27T00:00:0${at}Z` });
  const run = (overrides: Override[], parameters: Declarations = {}): CityDoc => {
    const r = generate({ doc: { ...base, overrides, parameters }, fromStage: STAGES.findIndex(s => s.id === 'layout'), stages: STAGES });
    return { ...base, tree: r.tree, overrides: r.overrides, parameters: r.parameters };
  };
  const at = (doc: CityDoc, id: string) => ancestry(doc.tree, id).at(-1)!;
  const sheet = (doc: CityDoc, id: string): Sheet => sheetOf(doc, at(doc, id), declaredIn(doc, STAGES));
  const row = (s: Sheet, key: string) => [...s.here, ...s.inside].find(r => r.entry.key === key)!;
  // (a house of one wing: with several, a story is in one of them)
  const built = (doc: CityDoc) => gather(doc.tree, 'building').find(b => b.id.startsWith(`${suburb.id}/`) && b.data?.building && !b.data.building.shape.parts && b.attrs.role === 'main' && containsPoint(b.geometry.footprint, centroid(b.geometry.footprint)))!;

  beforeAll(() => {
    const d = { ...createCityDoc({ name: 'd', seed: 8, now: 'n', id: 'o', size: 5000, stages: STAGES }), generatedThrough: STAGES.length - 1 };
    const tree = generate({ doc: { ...d, generatedThrough: 5 }, fromStage: 0, stages: STAGES }).tree;
    const typeOf = heldBy(tree, 'district', 'district.type'), subs = gather(tree, 'subdistrict');
    suburb = subs.filter(s => typeOf(s.id) === 'suburban' && s.children.length > 40).sort((a, b) => a.children.length - b.children.length)[0];
    for (const s of subs) if (s !== suburb) s.children = [];
    base = { ...d, tree };
    base = run([]);
  }, 120_000);

  it('lists what a building decided, with what else it could be', () => {
    const s = sheet(base, built(base).id), style = row(s, 'building.style');
    expect(s.here.map(r => r.entry.key)).toEqual(expect.arrayContaining(['building.style', 'wall.color', 'roof.form']));
    expect(style.source).toBe('drawn');
    expect(style.options && 'values' in style.options && style.options.values.some(v => v.value === style.value)).toBe(true);
    // a lot's decisions aren't a building's to declare
    expect(row(s, 'layout.setback')).toBeUndefined();
  });

  it('lists a lot’s layout as decided there, and a building’s decisions as set for what’s inside', () => {
    const s = sheet(base, built(base).id.split('/').slice(0, -1).join('/'));
    expect(row(s, 'layout.setback').source).toBe('drawn');
    expect(s.here.some(r => r.entry.key === 'layout.setback')).toBe(true);
    expect(s.inside.some(r => r.entry.key === 'building.style')).toBe(true);
  });

  it('a city piece’s own decision comes with its options', () => {
    const zone = row(sheet(base, suburb.children.find(c => c.kind === 'block' && c.attrs['block.zone'])!.id), 'block.zone');
    expect(zone.source).toBe('drawn');
    expect(zone.options && 'values' in zone.options && zone.options.values.some(v => v.value === zone.value)).toBe(true);
    expect(row(sheet(base, suburb.id), 'block.zone').source).toBe('undeclared');
    expect(sheet(base, 'site').inside.length).toBeGreaterThan(80);
  });

  it('says where a value came from, and lists where it doesn’t hold', () => {
    const doc = run([on(suburb, { 'building.style': 'craftsman' })]), declared = declaredIn(doc, STAGES);
    const id = editIdOf(doc, at(doc, suburb.id), 'building.style')!, lost = exceptions(at(doc, suburb.id), 'building.style', id, declared);
    const all = gather(doc.tree, 'building').filter(b => b.data?.building);
    const held = all.find(b => !b.data!.gaveWay)!;
    expect(row(sheet(doc, held.id), 'building.style')).toMatchObject({ source: 'above', value: 'craftsman', from: { id: suburb.id } });
    expect(new Set(lost)).toEqual(new Set(all.filter(b => b.data!.gaveWay).map(b => b.id)));
    if (lost.length) expect(row(sheet(doc, lost[0]), 'building.style').gaveWay).toMatchObject({ value: 'craftsman', from: { id: suburb.id } });
  });

  it('a building may differ from its lot, and its garage follows it', () => {
    const b = built(base), doc = run([on(b, { 'building.style': 'brick' })]);
    const mine = at(doc, b.id), others = at(doc, b.id.split('/').slice(0, -1).join('/')).children.filter(c => c.kind === 'building' && c.id !== b.id && c.data?.building);
    expect(doc.overrides).toHaveLength(1);
    expect(row(sheet(doc, mine.id), 'building.style')).toMatchObject({ source: 'here', value: 'brick', mine: 'brick' });
    for (const o of others) expect(row(sheet(doc, o.id), 'building.style').value).toBe('brick');
  });

  it('any building of a lot may take a style of its own, and its colors with it', () => {
    const lots = gather(base.tree, 'lot').filter(l => l.children.filter(c => c.data?.building && containsPoint(c.geometry.footprint, centroid(c.geometry.footprint))).length > 1).slice(0, 5);
    expect(lots.length).toBeGreaterThan(0);
    // the first main building leads: the others are like it
    const lead = (l: RegionNode) => l.children.find(c => c.data?.building && c.attrs.role === 'main') ?? l.children.find(c => c.data?.building)!;
    const firsts = lots.map(lead), second = lots.map(l => l.children.find(c => c.data?.building && c !== lead(l))!);
    const doc = run(second.map((b, i) => on(b, { 'building.style': 'glass' }, `g${i}`)));
    for (const b of second) {
      const s = sheet(doc, b.id), wall = row(s, 'wall.color');
      expect(row(s, 'building.style'), b.id).toMatchObject({ source: 'here', value: 'glass' });
      // drawn as it was generated: its stored color fits its own style
      expect(wall.options && 'values' in wall.options && wall.options.values.some(v => v.value === wall.value)).toBe(true);
      expect(at(doc, b.id).data!.building!.decisions['wall.color']).toBe(wall.value);
    }
    // one that can't take what it's given stays like the others of its lot
    const bad = run(second.map((b, i) => on(b, { 'building.style': 'second-empire', 'wall.window-style': 'curtain' }, `b${i}`)));
    const failed = second.filter(b => at(bad, b.id).data?.gaveWay?.some(g => g.name === 'building.style'));
    for (const b of failed) for (const key of ['building.style', 'wall.color', 'roof.color']) expect(row(sheet(bad, b.id), key).value, `${b.id} ${key}`).toBe(row(sheet(base, b.id), key).value);
    for (const b of firsts) expect(row(sheet(doc, b.id), 'building.style').value).toBe(row(sheet(base, b.id), 'building.style').value);
  });

  it('a wall may hold a color of its own, and one that isn’t there is dropped', () => {
    const b = built(base), front = { ...on(b, { 'wall.color': 'terracotta' }, 'wall'), piece: 'story:1/wall:front' }, gone = { ...on(b, { 'wall.color': 'pink' }, 'gone', 2), piece: 'story:90/wall:front' };
    const r = generate({ doc: { ...base, overrides: [front, gone] }, fromStage: STAGES.findIndex(s => s.id === 'buildings'), stages: STAGES });
    expect(r.dropped.map(d => [d.override.id, d.reason])).toEqual([['gone', 'nowhere']]);
    expect(r.overrides.map(o => o.id)).toEqual(['wall']);
    const doc = { ...base, tree: r.tree, overrides: r.overrides }, declared = declaredIn(doc, STAGES), tree = derivationOf(doc, ancestry(doc.tree, b.id), declared)!;
    const parts = partsIn(tree), rows = (path: string) => partSheet(b.id, wayTo(parts, path).at(-1)!, declared(at(doc, b.id)));
    const color = (path: string) => rows(path).find(x => x.entry.key === 'wall.color')!;
    expect(color('story:1/wall:front')).toMatchObject({ source: 'here', value: 'terracotta', mine: 'terracotta', limit: { from: { id: b.id } } });
    const inner = wayTo(parts, 'story:1/wall:front').at(-1)!.children[0];
    if (inner) expect(color(inner.path)).toMatchObject({ source: 'above', value: 'terracotta', from: { piece: 'story:1/wall:front' } });
    expect(color('story:1/wall:rear').value).not.toBe('terracotta');
    expect(color('story:1')).toMatchObject({ source: 'above', from: { id: b.id, by: 'rule' } });
    // the building's own is untouched, and nothing else moved
    expect(row(sheet(doc, b.id), 'wall.color').mine).toBeUndefined();
    expect(at(doc, b.id).data).toEqual(at(base, b.id).data);
  });

  it('shows what a lot’s yards leave, and what holds them back', () => {
    const block = gather(base.tree, 'block').find(b => b.attrs['block.zone'] === 'LR' && b.children.some(c => c.children.some(x => x.kind === 'building')))!;
    const held = on(block, { 'layout.setback': 5, 'layout.building-depth': 9 }, 'far'), doc = run([held]);
    const lot = at(doc, block.id).children.find(c => c.children.some(x => x.kind === 'building') && !c.data?.gaveWay)!, back = row(sheet(doc, lot.id), 'layout.back-yard');
    expect(back).toMatchObject({ source: 'drawn', left: true });
    expect(lot.data!.layout!['layout.back-yard']).toBeUndefined();
    expect(back.linked).toEqual(['layout.setback', 'layout.building-depth'].map((name, i) => ({ name, value: [5, 9][i], from: { id: block.id, by: 'user' } })));
    // Override: one of those gives way there, and the back yard holds
    const over = run([held, on(lot, { 'layout.back-yard': Math.round(Number(back.value)) - 2 }, 'near', 5)]), there = row(sheet(over, lot.id), 'layout.back-yard');
    expect(there).toMatchObject({ source: 'here' });
    expect(there.gaveWay).toBeUndefined();
  });

  it('a value set on a building or a lot moves only what it makes impossible', () => {
    const lots = gather(base.tree, 'lot').filter(l => l.data?.layout && l.children.some(c => c.data?.building && c.attrs.role === 'main')).slice(0, 25);
    const main = (doc: CityDoc, l: RegionNode) => at(doc, l.id).children.find(c => c.data?.building && c.attrs.role === 'main')!;
    const made = (doc: CityDoc, l: RegionNode): Declarations => ({ ...at(doc, l.id).data!.layout, ...at(doc, l.id).data!.alike, ...main(doc, l).data!.building!.decisions });
    const building = (l: RegionNode): Declarations => ({ ...at(base, l.id).data!.alike, ...main(base, l).data!.building!.decisions });
    /** the others' values that would still fit, one by one */
    const fitting = (doc: CityDoc, l: RegionNode, name: string) => {
      const rows = [at(doc, l.id), main(doc, l)].flatMap(n => sheet(doc, n.id).here), now = made(doc, l);
      return Object.entries(made(base, l)).filter(([k, v]) => {
        // (a lot's options for its stories are what could be declared, whatever the height drawn)
        const inside = HEIGHT_PARTS.includes(k) ? [...nodes(derivationOf(doc, ancestry(doc.tree, main(doc, l).id), declaredIn(doc, STAGES), false)!)].flatMap(n => n.decided).find(d => d.name === k)?.candidates : undefined;
        const c = k !== name && now[k] !== undefined ? inside ?? rows.find(r => r.entry.key === k)?.options : undefined;
        return !!c && ('values' in c ? c.values.some(x => x.value === v) : Number(v) >= c.min && Number(v) <= c.max);
      });
    };
    // another value the inspector offers, for each variable a lot or its building decided
    const tried = new Set<string>(), bad: string[] = [];
    for (const onLot of [false, true]) {
      const holder = (l: RegionNode) => (onLot ? at(base, l.id) : main(base, l));
      const rows = new Map(lots.map(l => [l.id, sheet(base, holder(l).id).here]));
      for (const name of new Set([...rows.values()].flatMap(rs => rs.map(r => r.entry.key)))) {
        const edits = lots.flatMap((l, i) => {
          const r = rows.get(l.id)!.find(x => x.entry.key === name), c = r?.options;
          if (!r || !c) return [];
          const other = 'values' in c ? c.values.find(x => x.value !== r.value && !x.unusual)?.value : c.max > c.min ? (r.value === c.min ? nearestStep(c, c.max) : c.min) : undefined;
          return other === undefined ? [] : [{ l, o: on(holder(l), { [name]: other }, `k${i}`) }];
        });
        if (!edits.length) continue;
        const doc = run(edits.map(e => e.o));
        for (const { l, o } of edits) {
          if (!main(doc, l) || at(doc, l.id).data?.gaveWay || main(doc, l).data!.gaveWay) continue;
          tried.add(name);
          // (stories, height and roof add up, so one declared moves the others: its own tests are in levels/)
          const sum = (k: string) => k === 'layout.height' || /^(stack|body|roof)\.(.*(stories|height|pitch|break|parapet))$/.test(k);
          // (and how many cars park follows the floor area)
          const kept = fitting(doc, l, name).filter(([k]) => !(sum(name) && sum(k)) && k !== 'layout.parking-spaces'), now = made(doc, l), moved = kept.filter(([k, v]) => now[k] !== v);
          if (!moved.length) continue;
          // allowed only if they can't all be had together
          const split = (own: boolean) => Object.fromEntries(kept.filter(([k]) => (k in building(l)) === own));
          const both = run([on(at(base, l.id), { ...split(false), ...(onLot ? o.settings : {}) }, 'lot'), on(main(base, l), { ...split(true), ...(onLot ? {} : o.settings) }, 'own')]);
          // (one that held nowhere is gone altogether)
          const all = both.overrides.reduce((n, x) => n + Object.keys(x.settings).length, 0) === kept.length + 1;
          if (all && main(both, l) && !at(both, l.id).data?.gaveWay && !main(both, l).data!.gaveWay) bad.push(...moved.map(([k, v]) => `${name} on ${l.id}: ${k} ${v} → ${now[k]}`));
        }
      }
    }
    expect([...tried]).toEqual(expect.arrayContaining(['wall.color', 'roof.pitch', 'body.stories', 'layout.setback', 'layout.building-depth']));
    expect(bad).toEqual([]);
  });

  it('shows what a house settles for its wings on the house, and on a wing what it may have of its own', () => {
    const b = gather(base.tree, 'building').find(x => x.data?.building && Number(x.data.building.decisions['wing.stories']) >= 2)!;
    const declared = declaredIn(base, STAGES), given = declared(at(base, b.id)), s = sheet(base, b.id), root = derivationOf(base, ancestry(base.tree, b.id), declared)!, parts = partsIn(root);
    const wing = parts.find(p => p.path.startsWith('wing:') && p.path !== 'wing:main')!, rows = partSheet(b.id, wing, given, s);
    expect(rows.find(r => r.entry.key === 'wing.stories')).toMatchObject({ source: 'above', from: { id: b.id } });
    // roofs that meet are alike: it's changed on the house
    expect(partSheet(b.id, wayTo(parts, `${wing.path}/roof`).at(-1)!, given, s).find(r => r.entry.key === 'roof.form')).toMatchObject({ source: 'above', there: true });
    const byLevel = rowsByLevel(b.id, levelsIn(root), s, given), listed = [...byLevel.values()].flat().map(r => r.entry.key);
    for (const name of ['roof.form', 'wing.stories', 'wall.color']) expect(listed.filter(k => k === name).length, name).toBeLessThan(2);
    // one wing lowered, and only that one
    const r = generate({ doc: { ...base, overrides: [{ ...on(b, { 'wing.stories': 1 }), piece: wing.path }] }, fromStage: STAGES.findIndex(x => x.id === 'buildings'), stages: STAGES });
    const doc = { ...base, tree: r.tree, overrides: r.overrides }, now = partsIn(derivationOf(doc, ancestry(doc.tree, b.id), declaredIn(doc, STAGES))!);
    if (r.overrides.length) for (const p of now.filter(p => p.path.startsWith('wing:'))) expect(p.node.attrs['wing.stories'], p.path).toBe(p.path === wing.path ? 1 : parts.find(q => q.path === p.path)!.node.attrs['wing.stories']);
    else expect(r.dropped).toHaveLength(1);
  });

  it('lists each of a building’s variables once, on the level where it’s set', () => {
    const b = built(base);
    const setOn = (overrides: Override[]) => {
      const doc = run(overrides), declared = declaredIn(doc, STAGES), given = declared(at(doc, b.id)), s = sheet(doc, b.id);
      const root = levelsIn(derivationOf(doc, ancestry(doc.tree, b.id), declared)!), rows = rowsByLevel(b.id, root, s, given), out = new Map<string, string[]>();
      const visit = (p: LevelPiece) => { for (const r of rows.get(p.key) ?? []) out.set(r.entry.key, [...(out.get(r.entry.key) ?? []), p.part ? p.path : p.label]); p.children.forEach(visit); };
      visit(root);
      return { out, above: placed([...s.here, ...s.inside]).above, made: s.here.map(r => r.entry.key) };
    };
    const plain = setOn([]);
    // its stories add up to its height, so they're held with it, on the lot
    expect(plain.out.has('body.stories')).toBe(false);
    expect(row(sheet(base, b.id.slice(0, b.id.lastIndexOf('/'))), 'body.stories').value).toBeGreaterThan(0);
    expect(plain.out.get('house.overhang')).toEqual(['house']);
    expect(plain.out.get('roof.form')).toEqual(['roof']);
    for (const [key, places] of plain.out) expect(places, key).toHaveLength(1);
    // all it made are there, or listed under what they came from
    const from = new Set(plain.above.flatMap(a => a.rows.map(r => r.entry.key)));
    for (const key of plain.made) expect(plain.out.has(key) !== from.has(key), key).toBe(true);
    // declared on a wall, on the building, and above it
    const wall = { ...on(b, { 'wall.color': 'terracotta' }, 'wall'), piece: 'story:1/wall:front' };
    const { out, above } = setOn([wall, on(b, { 'house.overhang': 0.3 }, 'own'), on(suburb, { 'roof.color': 'red' }, 'sub')]);
    expect(out.get('wall.color')).toContain('story:1/wall:front');
    expect(out.get('house.overhang')).toEqual(['house']);
    if (above.some(a => a.rows.some(r => r.entry.key === 'roof.color'))) expect(out.has('roof.color')).toBe(false);
  });

  it('offers the stories a lot’s height allows, and more past what’s declared above it', () => {
    const lot = gather(base.tree, 'lot').find(l => l.children.some(c => c.data?.building && c.attrs.role === 'main'))!;
    const counts = (r: Row) => (r.options && 'values' in r.options ? r.options.values.map(x => Number(x.value)) : []);
    const free = row(sheet(base, lot.id), 'body.stories');
    expect(counts(free)).toEqual([1, 2, 3]);
    expect(free.wider).toBeUndefined();
    const low = row(sheet(run([on(suburb, { 'layout.height': 6 }, 'sub')]), lot.id), 'body.stories');
    expect(Math.max(...counts(low))).toBeLessThan(3);
    expect(low.wider && 'values' in low.wider && low.wider.values.length).toBe(3);
    expect(low.linked).toEqual([{ name: 'layout.height', value: 6, from: { id: suburb.id, by: 'user' } }]);
  });

  it('a new value clears the user’s own below it that it newly goes against, not what was already deliberate', () => {
    const lot = gather(base.tree, 'lot').find(l => containsPoint(l.geometry.footprint, centroid(l.geometry.footprint)))!, near = on(lot, { 'layout.setback': 3 }, 'low', 2);
    const doc = { ...base, overrides: [near] };
    expect(newlyConflicting(doc, suburb, 'layout.setback', 8).map(o => o.id)).toEqual(['low']);
    expect(newlyConflicting(doc, null, 'layout.setback', { min: 5, max: 9 }).map(o => o.id)).toEqual(['low']);
    expect(newlyConflicting(doc, suburb, 'layout.setback', { min: 2, max: 9 })).toEqual([]);
    expect(newlyConflicting({ ...doc, overrides: [near, on(suburb, { 'layout.setback': 8 })] }, suburb, 'layout.setback', 9)).toEqual([]);
  });
  it('lists everything set above a piece, where it was set, once and nearest first', () => {
    const doc = run([], { 'layout.setback': { min: 0, max: 60 } }), declared = declaredIn(doc, STAGES);
    const house = gather(doc.tree, 'building').find(b => b.data?.building && b.attrs.role === 'main')!, way = ancestry(doc.tree, house.id);
    const s = sheetOf(doc, house, declared), own = [...s.here, ...s.inside], p = placed(own);
    const above = allAbove(doc, way.slice(0, -1), declared, { listed: p.above, taken: own.map(r => r.entry.key), streets: false });
    const [lot, block, district] = ['lot', 'block', 'district'].map(k => way.find(n => n.kind === k)!), of = (id: string | null) => above.find(g => g.from.id === id)?.rows ?? [];
    const has = (id: string | null, key: string) => of(id).find(r => r.entry.key === key);
    expect(has(district.id, 'district.type')).toMatchObject({ value: district.attrs['district.type'], there: true, from: { by: 'rule' } });
    expect(has(block.id, 'block.zone')).toMatchObject({ value: block.attrs['block.zone'] });
    expect(has(lot.id, 'layout.setback')).toMatchObject({ value: lot.data!.layout!['layout.setback'] });
    // (the city's was a limit: the lot's answer is what holds)
    expect(has(null, 'layout.setback')).toBeUndefined();
    const keys = above.flatMap(g => g.rows.map(r => r.entry.key)), deep = above.map(g => (g.from.id === null ? 0 : g.from.id.split('/').length));
    expect(new Set(keys).size).toBe(keys.length);
    expect(deep).toEqual([...deep].sort((a, b) => b - a));
    expect(keys.some(k => k.startsWith('curbside.'))).toBe(false);
    // and inside it, what the levels round a window decided
    const parts = partsIn(derivationOf(doc, way, declared)!), wall = wayTo(parts, parts[0].children[0]?.path ?? parts[0].path), part = wall.at(-1)!;
    const reads = partSheet(house.id, part, declared(house), s), inside = aboveInside(house.id, wall, s, placed(reads).above, reads.map(r => r.entry.key));
    expect(inside.some(g => g.from.id === house.id && g.rows.some(r => r.entry.key === 'building.style'))).toBe(true);
  });
  it('says where a value set above would be changed, for one piece or for all it holds for', () => {
    const lotOf = (doc: CityDoc, b: RegionNode) => ancestry(doc.tree, b.id).at(-2)!, row = (doc: CityDoc, id: string, key: string) => { const s = sheet(doc, id); return [...s.here, ...s.inside].find(r => r.entry.key === key)!; };
    const above = (doc: CityDoc, b: RegionNode) => {
      const declared = declaredIn(doc, STAGES), s = sheetOf(doc, b, declared), own = [...s.here, ...s.inside], way = ancestry(doc.tree, b.id).slice(0, -1);
      const rows = allAbove(doc, way, declared, { listed: placed(own).above, taken: own.map(r => r.entry.key), streets: false }).flatMap(g => g.rows);
      return { way, of: (key: string) => rows.find(r => r.entry.key === key)! };
    };
    // a height set on a block is changed on a building's lot, or on the block
    const house = gather(base.tree, 'building').find(x => x.data?.building && x.attrs.role === 'main')!, whole = ancestry(base.tree, house.id).at(-3)!;
    const tall = Number(row(base, lotOf(base, house).id, 'layout.height').value) + 0.5, set = on(whole, { 'layout.height': tall }), first = run([set]);
    const b = at(first, house.id), { way, of } = above(first, b), lot = lotOf(first, b), block = way.at(-2)!, height = of('layout.height');
    expect(height).toMatchObject({ value: tall, there: true, from: { id: block.id } });
    expect(holderOf(way, height)?.id).toBe(lot.id);
    expect(setWhere(row(first, lot.id, 'layout.height'))).toMatchObject({ id: block.id });
    // what only the place it's set on can hold is changed there
    expect(holderOf(way, of('block.zone'))?.id).toBe(block.id);
    expect(holderOf(way, of('district.type'))?.kind).toBe('district');
    expect(setWhere(row(first, block.id, 'block.zone'))).toBeUndefined();
    // changed on the lot, it's the lot's, and may still move up to the block
    const to = tall + 0.5, doc = run([set, on(lot, { 'layout.height': to }, 'v', 2)]), after = at(doc, b.id);
    expect(above(doc, after).of('layout.height')).toMatchObject({ value: to, from: { id: lot.id, by: 'user' } });
    expect(setWhere(row(doc, lot.id, 'layout.height'))).toMatchObject({ id: block.id });
    // it moves up only where it could hold
    expect([possible({ min: 3, max: 9, step: 1 }, 10), possible({ values: [{ value: 'a' }] }, 'b'), possible({ values: [{ value: 'a' }] }, 'a'), possible(undefined, 10)]).toEqual([false, false, true, true]);
    // within a range from the city, there's nowhere else to change it
    expect(setWhere({ ...height, value: { min: 3, max: 9 } })).toBeUndefined();
  });
});

describe('what a lot’s use gives its building', () => {
  const site = createCityDoc({ name: 'u', seed: 8, now: 'n', id: 'o', size: 3000, stages: STAGES }), base = { ...site, generatedThrough: STAGES.findIndex(s => s.id === 'buildings') };
  const make = (more: Partial<CityDoc>): CityDoc => { const d = { ...base, ...more }, r = generate({ doc: d, fromStage: 0, stages: STAGES }); return { ...d, tree: r.tree, overrides: r.overrides }; };
  const gather = (n: RegionNode, kind: string): RegionNode[] => { const out: RegionNode[] = []; walk(n, x => { if (x.kind === kind) out.push(x); }); return out; };
  const row = (doc: CityDoc, id: string, key: string) => { const s = sheetOf(doc, ancestry(doc.tree, id).at(-1)!, declaredIn(doc, STAGES)); return [...s.here, ...s.inside].find(r => r.entry.key === key)!; };
  it('is the lot’s own, and gives way to what a user declares anywhere above it, or on it', () => {
    const plain = make({}), lots = gather(plain.tree, 'lot').filter(l => l.data?.given?.['building.style'] !== undefined && l.children.some(c => c.data?.building));
    expect(lots.length).toBeGreaterThan(5);
    const lot = lots[0], b = lot.children.find(c => c.data?.building)!, style = lot.data!.given!['building.style'];
    expect(row(plain, lot.id, 'layout.building-width').source).toBe('drawn');
    expect(row(plain, b.id, 'building.style')).toMatchObject({ value: style, source: 'above', from: { id: lot.id, by: 'rule' } });
    const other = style === 'brick' ? 'concrete' : 'brick';
    const city = make({ parameters: { 'building.style': other } });
    expect(row(city, b.id, 'building.style')).toMatchObject({ value: other, source: 'above', from: { id: null } });
    const width = Number(lot.data!.given!['layout.building-width'] ?? 14) - 2;
    const own = make({ overrides: [{ id: 'w', stage: 'lots', kind: 'lot', anchor: pointIn(lot), settings: { 'layout.building-width': width }, createdAt: 'a' }] });
    expect(row(own, lot.id, 'layout.building-width')).toMatchObject({ value: width, source: 'here' });
  }, 120_000);
});
