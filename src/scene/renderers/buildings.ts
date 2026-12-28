// Buildings (2026-12-12-buildings-stage-design.md): the layout's painted lots with each building drawn
// by how near it is. Far off, and always in the map view, a box colored by its decisions (walls in
// its wall color, a shop story in glass, its top in its roof color); nearer, derived from its
// description in chunks (`scene/buildings/detail.ts`), coarse and then in full. A building with no
// description (it refused everything) stays the layout's box.

import type { RegionNode } from '../../doc/types.js';
import { ancestry, walk } from '../../doc/tree.js';
import { answersOf } from '../../stages/declared.js';
import { describe, type Described } from '../../stages/buildings/describe.js';
import { appearance } from '../../levels/building.js';
import { BuildingDetail } from '../buildings/detail.js';
import type { BuildItem } from '../buildings/build.js';
import type { Painted } from '../paint/index.js';
import type { Changed, RenderContext, Rendered } from './index.js';
import { boxMesh, paintedOn, paintLayout, bandsByUse, type Bands } from './layout.js';

function decidedBands(d: Described | null): Bands | null {
  if (!d) return null;
  const look = appearance({ ...answersOf(d.given), ...d.decisions });
  return { bands: [...(look.shop ? [{ to: look.shop, color: look.glass }] : []), { to: null, color: look.wall }], top: look.roof, ...(look.top !== undefined ? { height: look.top } : {}) };
}

export const renderBuildings = (nodes: RegionNode[], ctx: RenderContext, over: Painted[] = [], streets = false): Rendered => {
  const { out, buildings, heightAt, zone } = paintLayout(nodes, ctx, over, streets);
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
  const ground = out.pickables;
  /** After an edit to some blocks or lots: their pieces painted where they moved, their buildings' chunks
   *  made again. */
  const update = (changed: Changed[]): boolean => {
    const lotsOf = (n: RegionNode): RegionNode[] => (n.kind === 'lot' ? [n] : n.kind === 'block' ? n.children.filter(c => c.kind === 'lot') : []);
    if (!changed.every(c => (c.after.kind === 'block' || c.after.kind === 'lot') && c.before.id === c.after.id)) return false;
    const gone = new Set<string>(), made: RegionNode[] = [], moved: ReturnType<typeof paintedOn> = [];
    for (const { before, after } of changed) {
      const block = ancestry(ctx.tree, after.id).find(n => n.kind === 'block'), z = String(block?.attrs['block.zone'] ?? 'LR');
      const was = new Map(lotsOf(before).map(l => [l.id, l]));
      for (const lot of lotsOf(after)) {
        for (const b of was.get(lot.id)?.children ?? []) if (b.kind === 'building') { gone.add(b.id); parent.delete(b.id); }
        for (const c of lot.children) { parent.set(c.id, lot); if (c.kind === 'building') made.push(c); }
        const now = paintedOn(lot, z), had = was.get(lot.id);
        if (!had || JSON.stringify(now) !== JSON.stringify(paintedOn(had, z))) moved.push(...now);
      }
    }
    if (moved.length) out.paintOver!(moved);
    detail.replace(gone, made);
    rendered.pickables = [...detail.pickables, ...ground];
    return true;
  };
  const rendered = { ...out, pickables: [...detail.pickables, ...ground], live: detail, update };
  return rendered;
};
