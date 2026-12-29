// Streets: the buildings' view with each street's cross-section painted on its road, and its sidewalks
// raised near the camera. Street furniture is the same view with what stands along them.

import { onlyData } from '../../doc/tree.js';
import type { RegionNode } from '../../doc/types.js';
import { Placer } from '../../stages/furniture/place.js';
import { furnitureOf } from '../../stages/furniture/sides.js';
import { blocksOf } from '../../stages/streets/links.js';
import { FurnitureDetail } from '../furniture/detail.js';
import { CurbDetail } from '../streets/curbs.js';
import { GroundIndex } from '../streets/drape.js';
import { StreetPaint } from '../streets/paint.js';
import { renderBuildings } from './buildings.js';
import type { Live, RenderContext, Rendered, StageRenderer } from './index.js';

const render = (nodes: RegionNode[], ctx: RenderContext, furnished: boolean): Rendered => {
  let shown = new StreetPaint(ctx.tree), blocks = blocksOf(ctx.tree);
  const out = renderBuildings(nodes, ctx, shown.all(), true), pieces = out.update!, drawn = out.ground;
  if (!drawn) return out;
  let index: GroundIndex | undefined;
  const ground = () => (index ??= new GroundIndex(drawn));
  const placer = () => new Placer(shown.around, furnitureOf(ctx.tree)!);
  const curbs = new CurbDetail(() => shown, ground, drawn.material), things = furnished ? new FurnitureDetail(placer(), ground) : null;
  const all: Live[] = [out.live!, curbs, ...(things ? [things] : [])];
  out.object.add(curbs.group);
  if (things) out.object.add(things.group);
  out.raisedAt = (x, z) => curbs.at(x, z);
  out.live = {
    update(camera, tall) { for (const l of all) l.update(camera, tall); },
    get onChange() { return all[0].onChange; }, set onChange(f) { all[0].onChange = f; if (things) things.onChange = f; },
    dispose() { for (const l of all) l.dispose(); },
  };
  out.update = changed => {
    const inside = changed.filter(c => !onlyData(c) || c.after.kind === 'block' || c.after.kind === 'lot'), now = blocksOf(ctx.tree);
    if (inside.length && !pieces(inside)) return false;
    if (inside.length && now === blocks) {
      // a drive moved: its curb cut does too, and the trees beside it
      const lots = inside.flatMap(({ before, after }) => (after.kind === 'lot' ? [{ before, after }] : after.children.flatMap(l => { const was = before.children.find(x => x.id === l.id); return l.kind === 'lot' && was ? [{ before: was, after: l }] : []; })));
      const over = shown.relaid(lots);
      out.paintOver!(over);
      if (over.length) { curbs.again(); things?.again(placer()); }
      if (inside.length === changed.length) return true;
    }
    if (now !== blocks) {
      const next = new StreetPaint(ctx.tree);
      if (next.spans !== shown.spans) return false; // a bridge is made with the rest
      out.paintOver!(next.since(shown));
      shown = next;
      blocks = now;
      curbs.again();
    }
    things?.again(placer());
    return true;
  };
  return out;
};

export const renderStreets: StageRenderer = (nodes, ctx) => render(nodes, ctx, false);
export const renderFurniture: StageRenderer = (nodes, ctx) => render(nodes, ctx, true);
