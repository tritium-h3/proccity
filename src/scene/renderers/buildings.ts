// Buildings (2026-12-12-buildings-stage-design.md): the layout's painted lots with each building drawn
// by how near it is. Far off, and always in the map view, a box colored by its decisions (walls in
// its wall color, a shop story in glass, its top in its roof color); nearer, derived from its
// description in chunks (`scene/buildings/detail.ts`), coarse and then in full. A building with no
// description (it refused everything) stays the layout's box.

import type { RegionNode } from '../../doc/types.js';
import { answersOf } from '../../stages/declared.js';
import { groundUnder } from '../../stages/blocks/relief.js';
import { describe, type Described } from '../../stages/buildings/describe.js';
import { barrierDecisions, baysOf, lineOf } from '../../levels/barrier.js';
import { givenOn } from '../../stages/layout/stage.js';
import { standingOn } from '../../stages/layout/fences.js';
import { appearance } from '../../levels/building.js';
import { derive, nodes, Refusal } from '../../levels/derive.js';
import type { Decisions } from '../../levels/types.js';
import type { Keyed } from '../paint/picture.js';
import type { RenderContext } from './index.js';
import { bandsByUse, standing, type Bands, type Standing } from './layout.js';

function decidedBands(d: Described, height: number, plinth: number): Bands {
  const made = { ...answersOf(d.given), ...d.decisions }, look = appearance(made), wings = lowerWings(d, made, height, plinth);
  return { bands: [...(look.shop ? [{ to: look.shop, color: look.glass }] : []), { to: null, color: look.wall }], top: look.roof, ...(look.top !== undefined ? { height: look.top } : {}), ...(wings ? { wings } : {}) };
}


/** A house's wings, where some have fewer stories than the rest (`wing.stories`, or one set on a wing itself). */
function lowerWings(d: Described, made: Decisions, height: number, plinth: number): Bands['wings'] {
  const own = d.given['wing.stories'];
  if (!d.shape.parts || made['wing.stories'] === undefined || (Number(made['wing.stories']) >= Number(made['body.stories']) && !Array.isArray(own))) return undefined;
  try {
    const { tree } = derive('building', { footprint: [], context: { sides: [], entrances: [] }, shape: d.shape, height, plinth, given: d.given, decisions: d.decisions, draw: false });
    const all = [...nodes(tree)], story = Number(all.find(n => n.rule === 'body')?.attrs['body.story-height']);
    return all.filter(n => n.rule === 'wing').map(n => ({ ring: n.shape.poly.map(([x, z]): [number, number] => [x + d.origin[0], z + d.origin[1]]), height: Number(n.attrs['wing.stories']) * story + Number(n.attrs['wing.reach']) }));
  } catch (e) { if (e instanceof Refusal) return undefined; throw e; }
}

export const renderBuildings = (nodes: RegionNode[], ctx: RenderContext, over?: Keyed, streets = false): Standing => standing(nodes, ctx, (b, lot, zone, heightAt) => {
  const d = describe(b, lot, ctx.declared);
  if (!d) return { item: null, bands: bandsByUse(b, zone) };
  const { high: floor, low } = groundUnder(b.geometry.footprint, heightAt), height = Number(b.attrs.height ?? 6), plinth = floor - low;
  return { bands: decidedBands(d, height, plinth), item: { id: b.id, origin: d.origin, shape: d.shape, given: d.given, decisions: d.decisions, height, floor, plinth } };
}, over, streets, (n, lot, heightAt) => {
  const strips = (n.data?.barrier?.strips ?? []).map(poly => {
    const { a, d, L } = lineOf(standingOn(poly, 1)), bays = baysOf(L);
    return { poly, ground: Array.from({ length: bays + 1 }, (_, k) => heightAt(a[0] + (d[0] * L * k) / bays, a[1] + (d[1] * L * k) / bays)) };
  });
  return { bands: null, item: { id: n.id, strips, given: only(givenOn(ctx.declared, lot)), decisions: only(lot.data?.layout ?? {}) } };
});

const FENCE_NAMES: ReadonlySet<string> = new Set(barrierDecisions.map(e => e.key));
const only = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([k]) => FENCE_NAMES.has(k))) as T;
