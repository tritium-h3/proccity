// Streets: the buildings' view with each street's cross-section painted on its road.

import type { RegionNode } from '../../doc/types.js';
import { StreetPaint } from '../streets/paint.js';
import { renderBuildings } from './buildings.js';
import type { StageRenderer } from './index.js';

export const renderStreets: StageRenderer = (nodes: RegionNode[], ctx) => {
  let shown = new StreetPaint(ctx.tree);
  const out = renderBuildings(nodes, ctx, shown.all()), pieces = out.update!;
  out.update = changed => {
    if (!changed.some(c => c.after === ctx.tree)) {
      if (!pieces(changed)) return false;
      // a drive moved: its curb cut does too
      const lots = changed.flatMap(({ before, after }) => (after.kind === 'lot' ? [{ before, after }] : after.children.flatMap(l => { const was = before.children.find(x => x.id === l.id); return l.kind === 'lot' && was ? [{ before: was, after: l }] : []; })));
      out.paintOver!(shown.relaid(lots));
      return true;
    }
    const now = new StreetPaint(ctx.tree);
    out.paintOver!(now.since(shown));
    shown = now;
    return true;
  };
  return out;
};
