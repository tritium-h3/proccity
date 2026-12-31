// How much is built (2026-12-29-how-much-is-built-design.md), declared for a whole city: its lots and their buildings, rows
// included, keep within it.

import { expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { walk } from '../../doc/tree.js';
import type { RegionNode } from '../../doc/types.js';
import { area } from '../../grammar/polygon.js';
import type { Declarations } from '../../levels/types.js';
import { declaredIn } from '../../pipeline/declaredIn.js';
import { generate } from '../../pipeline/generate.js';
import { nodes } from '../../levels/derive.js';
import { derivationOf } from '../../editor/decisions.js';
import { ancestry } from '../../doc/tree.js';
import { STAGES } from '../index.js';
import { RULED } from './stage.js';

const built = STAGES.findIndex(s => s.id === 'buildings');
const cityWith = (parameters: Declarations) => {
  const doc = { ...createCityDoc({ name: 'much', seed: 2, now: 'n', id: 'o', size: 3000, stages: STAGES }), parameters, generatedThrough: built }, { tree } = generate({ doc, fromStage: 0, stages: STAGES });
  return { ...doc, tree };
};
/** each lot with buildings outside the M zones, and the stories its first main building is drawn with */
const lotsIn = (doc: ReturnType<typeof cityWith>) => {
  const out: { lot: RegionNode; zone: string; stories: number | null; laid: number }[] = [], declared = declaredIn(doc, STAGES), sum = (d: Record<string, unknown>) => ['stack.shop-stories', 'stack.office-stories', 'stack.home-stories', 'body.stories'].reduce((t, n) => t + Number(d[n] ?? 0), 0);
  walk(doc.tree, b => { const zone = String(b.attrs['block.zone'] ?? ''); if (b.kind === 'block' && zone && zone[0] !== 'M') for (const lot of b.children) {
    const main = lot.children.find(c => c.kind === 'building' && c.attrs.role === 'main');
    if (!main) continue;
    const tree = main.data?.building && derivationOf(doc, ancestry(doc.tree, main.id), declared, false), made: Record<string, unknown> = {};
    if (tree) for (const n of nodes(tree)) for (const d of n.decided) made[d.name] ??= d.value;
    out.push({ lot, zone, stories: tree ? sum(made) : null, laid: sum(lot.data!.layout!) });
  } });
  return out;
};
const on = (lot: RegionNode, kind: string, role?: string) => lot.children.filter(c => c.kind === kind && (!role || c.attrs.role === role)).reduce((t, c) => t + area(c.geometry.footprint), 0) / area(lot.geometry.footprint);

it('gives each building the stories its lot settled', () => {
  const lots = lotsIn(cityWith({})).filter(l => l.laid && l.stories !== null);
  expect(lots.length).toBeGreaterThan(50);
  expect(lots.filter(l => l.stories !== l.laid).map(l => l.lot.id)).toEqual([]);
}, 60_000);

it('covers no more of any lot than declared, rows included', () => {
  const lots = lotsIn(cityWith({ 'layout.coverage': { min: 0, max: 0.35 } }));
  expect(lots.filter(l => !l.lot.data!.gaveWay && on(l.lot, 'building') > 0.365).map(l => l.lot.id)).toEqual([]);
  expect(lots.filter(l => l.lot.data!.gaveWay?.some(g => g.name === 'layout.coverage')).length).toBeLessThan(0.01 * lots.length);
}, 60_000);

it('builds the floor area declared, a house’s stories too', () => {
  const lots = lotsIn(cityWith({ 'layout.floor-area-ratio': { min: 0.2, max: 0.5 } })), lost = lots.filter(l => l.lot.data!.gaveWay?.some(g => g.id !== RULED)), held = lots.filter(l => !lost.includes(l) && l.stories !== null);
  expect(held.filter(l => l.zone === 'LR').length).toBeGreaterThan(5);
  expect(held.filter(l => { const r = on(l.lot, 'building', 'main') * l.stories!; return r < 0.18 || r > 0.52; }).map(l => `${l.zone} ${l.lot.id} ${on(l.lot, 'building', 'main') * l.stories!}`)).toEqual([]);
  expect(lost.length).toBeLessThan(0.02 * lots.length);
}, 60_000);
