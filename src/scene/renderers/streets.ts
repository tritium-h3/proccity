// Streets: the buildings' view with each street's cross-section painted on its road, and its sidewalks
// raised near the camera.

import type { RegionNode } from '../../doc/types.js';
import { CurbDetail } from '../streets/curbs.js';
import { StreetPaint } from '../streets/paint.js';
import { renderBuildings } from './buildings.js';
import type { StageRenderer } from './index.js';

export const renderStreets: StageRenderer = (nodes: RegionNode[], ctx) => {
  let shown = new StreetPaint(ctx.tree);
  const out = renderBuildings(nodes, ctx, shown.all(), true), pieces = out.update!;
  const curbs = out.ground && new CurbDetail(() => shown, out.ground, out.ground.material), homes = out.live!;
  if (curbs) {
    out.object.add(curbs.group);
    out.raisedAt = (x, z) => curbs.at(x, z);
    out.live = {
      update(camera, tall) { homes.update(camera, tall); curbs.update(camera); },
      get onChange() { return homes.onChange; }, set onChange(f) { homes.onChange = f; },
      dispose() { homes.dispose(); curbs.dispose(); },
    };
  }
  out.update = changed => {
    if (!changed.some(c => c.after === ctx.tree)) {
      if (!pieces(changed)) return false;
      // a drive moved: its curb cut does too
      const lots = changed.flatMap(({ before, after }) => (after.kind === 'lot' ? [{ before, after }] : after.children.flatMap(l => { const was = before.children.find(x => x.id === l.id); return l.kind === 'lot' && was ? [{ before: was, after: l }] : []; })));
      const over = shown.relaid(lots);
      out.paintOver!(over);
      if (over.length) curbs?.again();
      return true;
    }
    const now = new StreetPaint(ctx.tree);
    if (now.spans !== shown.spans) return false; // a bridge is made with the rest
    out.paintOver!(now.since(shown));
    shown = now;
    curbs?.again();
    return true;
  };
  return out;
};
