// Buildings (2026-12-12-buildings-stage-design.md): the layout's painted lots with each building drawn
// by how near it is. Far off, and always in the map view, a box colored by its decisions (walls in
// its wall color, a shop story in glass, its top in its roof color); nearer, derived from its
// description in chunks (`scene/buildings/detail.ts`), coarse and then in full. A building with no
// description (it refused everything) stays the layout's box.

import type { RegionNode } from '../../doc/types.js';
import { walk } from '../../doc/tree.js';
import { answersOf } from '../../stages/declared.js';
import { describe, type Described } from '../../stages/buildings/describe.js';
import { appearance } from '../../levels/building.js';
import { BuildingDetail } from '../buildings/detail.js';
import type { BuildItem } from '../buildings/build.js';
import type { StageRenderer } from './index.js';
import { boxMesh, paintLayout, bandsByUse, type Bands } from './layout.js';

function decidedBands(d: Described | null): Bands | null {
  if (!d) return null;
  const look = appearance({ ...answersOf(d.given), ...d.decisions });
  return { bands: [...(look.shop ? [{ to: look.shop, color: look.glass }] : []), { to: null, color: look.wall }], top: look.roof };
}

export const renderBuildings: StageRenderer = (nodes, ctx) => {
  const { out, buildings, heightAt, zone } = paintLayout(nodes, ctx);
  const parent = new Map<string, RegionNode>();
  walk(ctx.tree, n => { if (n.kind === 'lot') for (const c of n.children) parent.set(c.id, n); });
  const described = (b: RegionNode) => describe(b, parent.get(b.id)!, ctx.declared);
  const bandsOf = (b: RegionNode) => decidedBands(described(b)) ?? bandsByUse(b, zone(b));
  const itemOf = (b: RegionNode): BuildItem | null => {
    const d = described(b);
    if (!d) return null;
    const hs = b.geometry.footprint.flat(2).map(([x, z]) => heightAt(x, z)), floor = Math.max(...hs);
    return { id: b.id, origin: d.origin, shape: d.shape, given: d.given, decisions: d.decisions, height: Number(b.attrs.height ?? 6), floor, plinth: floor - Math.min(...hs) };
  };
  const detail = new BuildingDetail(buildings, bs => boxMesh(bs, bandsOf, heightAt), itemOf);
  out.object.add(detail.group);
  out.pickables.unshift(...detail.pickables);
  return { ...out, live: detail };
};
