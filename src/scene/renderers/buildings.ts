// Buildings (2026-12-12-buildings-stage-design.md): the layout's painted lots with each building drawn
// by how near it is. Far off, and always in the map view, a box colored by its decisions (walls in
// its wall color, a shop story in glass, its top in its roof color); nearer, derived from its
// description in chunks (`scene/buildings/detail.ts`), coarse and then in full. A building with no
// description (it refused everything) stays the layout's box.

import type { RegionNode } from '../../doc/types.js';
import { answersOf } from '../../stages/declared.js';
import { groundUnder } from '../../stages/blocks/relief.js';
import { describe, type Described } from '../../stages/buildings/describe.js';
import { appearance } from '../../levels/building.js';
import type { Keyed } from '../paint/picture.js';
import type { RenderContext } from './index.js';
import { bandsByUse, standing, type Bands, type Standing } from './layout.js';

function decidedBands(d: Described | null): Bands | null {
  if (!d) return null;
  const look = appearance({ ...answersOf(d.given), ...d.decisions });
  return { bands: [...(look.shop ? [{ to: look.shop, color: look.glass }] : []), { to: null, color: look.wall }], top: look.roof, ...(look.top !== undefined ? { height: look.top } : {}) };
}

export const renderBuildings = (nodes: RegionNode[], ctx: RenderContext, over?: Keyed, streets = false): Standing => standing(nodes, ctx, (b, lot, zone, heightAt) => {
  const d = describe(b, lot, ctx.declared), bands = decidedBands(d) ?? bandsByUse(b, zone);
  if (!d) return { item: null, bands };
  const { high: floor, low } = groundUnder(b.geometry.footprint, heightAt);
  return { bands, item: { id: b.id, origin: d.origin, shape: d.shape, given: d.given, decisions: d.decisions, height: Number(b.attrs.height ?? 6), floor, plinth: floor - low } };
}, over, streets);
