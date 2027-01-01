// Streets: the buildings' view with each street's cross-section painted on its road, and its sidewalks
// raised near the camera. Street furniture is the same view with what stands along them.

import type { RegionNode } from '../../doc/types.js';
import { Placer } from '../../stages/furniture/place.js';
import { furnitureOf } from '../../stages/furniture/sides.js';
import { blocksOf } from '../../stages/streets/links.js';
import { groundsIn } from '../../stages/furniture/planting.js';
import { FurnitureDetail } from '../furniture/detail.js';
import { CurbDetail } from '../streets/curbs.js';
import { GroundIndex } from '../streets/drape.js';
import { StreetPaint } from '../streets/paint.js';
import type { Keyed } from '../paint/picture.js';
import { renderBuildings } from './buildings.js';
import type { Live, RenderContext, Rendered, StageRenderer } from './index.js';
import { aboveBlocks, touched } from './tint.js';

const render = (nodes: RegionNode[], ctx: RenderContext, furnished: boolean): Rendered => {
  let shown = new StreetPaint(ctx.tree), blocks = blocksOf(ctx.tree);
  const out = renderBuildings(nodes, ctx, shown.all(), true), pieces = out.update, drawn = out.ground;
  if (!drawn) return out;
  let index: GroundIndex | undefined;
  const ground = () => (index ??= new GroundIndex(drawn));
  const placer = () => new Placer(shown.around, furnitureOf(ctx.tree)!);
  const curbs = new CurbDetail(() => shown, ground, drawn.material), things = furnished ? new FurnitureDetail(placer(), ground, groundsIn(ctx.tree)) : null;
  const all: Live[] = [out.detail, curbs, ...(things ? [things] : [])];
  out.object.add(curbs.group);
  if (things) out.object.add(things.group);
  out.raisedAt = (x, z) => curbs.at(x, z);
  out.live = {
    update(camera, tall, ahead) { for (const l of all) l.update(camera, tall, ahead); },
    ready: from => all.every(l => l.ready(from)),
    get onChange() { return all[0].onChange; }, set onChange(f) { all[0].onChange = f; if (things) things.onChange = f; },
    dispose() { for (const l of all) l.dispose(); },
  };
  out.update = changed => {
    const now = blocksOf(ctx.tree), above = changed.some(aboveBlocks);
    let again: Keyed;
    if (now === blocks) {
      // a drive may have moved: its curb cut does too, and the trees beside it
      const gone: RegionNode[] = [], made: RegionNode[] = [];
      touched(ctx.tree, changed, n => { if (n.kind === 'lot') gone.push(n); }, n => { if (n.kind === 'lot') made.push(n); });
      again = shown.relaid(gone, made);
    } else {
      const next = new StreetPaint(ctx.tree);
      again = next.since(shown);
      shown = next;
      blocks = now;
    }
    pieces(changed, again);
    if (again.size) curbs.again();
    things?.again(again.size || above ? placer() : null, groundsIn(ctx.tree));
  };
  return out;
};

export const renderStreets: StageRenderer = (nodes, ctx) => render(nodes, ctx, false);
export const renderFurniture: StageRenderer = (nodes, ctx) => render(nodes, ctx, true);
