// Streets: the buildings' view with each street's cross-section painted on its road.

import type { RegionNode } from '../../doc/types.js';
import { StreetPaint } from '../streets/paint.js';
import { renderBuildings } from './buildings.js';
import type { StageRenderer } from './index.js';

export const renderStreets: StageRenderer = (nodes: RegionNode[], ctx) => {
  let shown = new StreetPaint(ctx.tree);
  const out = renderBuildings(nodes, ctx, shown.all()), pieces = out.update!;
  out.update = changed => {
    if (!changed.some(c => c.after === ctx.tree)) return pieces(changed);
    const now = new StreetPaint(ctx.tree);
    out.paintOver!(now.since(shown));
    shown = now;
    return true;
  };
  return out;
};
