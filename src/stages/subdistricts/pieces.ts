// What a superblock is divided into: its share of each cell its district grew over, with that cell's step of density. What an arterial
// cuts off a cell that's too small to stand alone joins the piece it shares most border with; a cell much larger than Sub-district size is cut.

import type { MultiPolygon } from '../../doc/types.js';
import { difference, intersect, offsetPolygons, union } from '../../grammar/clipper.js';
import { area, bounds } from '../../grammar/polygon.js';
import { cutRegion } from '../districts/cut.js';
import { sharedLength } from '../districts/graph.js';

export interface CellPiece { fp: MultiPolygon; step: number }

const SCRAP = 0.3; // of the district's usual cell: smaller joins another
const LARGE = 1.5; // × Sub-district size: larger is cut
const CRUMB = 1; // m²

const apart = (a: ReturnType<typeof bounds>, b: ReturnType<typeof bounds>) => a.maxX + 2 < b.minX || b.maxX + 2 < a.minX || a.maxZ + 2 < b.minZ || b.maxZ + 2 < a.minZ;

/** `size`: m². The pieces tile the superblock. */
export function piecesIn(superblock: MultiPolygon, cells: CellPiece[], size: number, rng: () => number): CellPiece[] {
  const box = bounds(superblock), here = cells.filter(c => !apart(box, bounds(c.fp)));
  let rest = superblock;
  const out: CellPiece[] = [];
  // One at a time from what's left, so nothing between two is lost.
  for (const c of here) {
    const whole = offsetPolygons(c.fp, 0.05), mine = intersect(rest, whole);
    if (area(mine) < CRUMB) continue;
    rest = difference(rest, whole);
    for (const poly of mine) out.push({ fp: [poly], step: c.step });
  }
  for (const poly of rest) out.push({ fp: [poly], step: -1 });
  const least = (SCRAP * cells.reduce((t, c) => t + area(c.fp), 0)) / cells.length;
  // Smallest first, so scraps gather into pieces.
  for (;;) {
    const i = out.reduce((b, p, j) => ((p.step < 0 || area(p.fp) < least) && (b < 0 || area(p.fp) < area(out[b].fp)) ? j : b), -1);
    if (i < 0 || out.length === 1) break;
    const mine = out[i], at = bounds(mine.fp);
    let to = -1, most = 0;
    out.forEach((p, j) => { if (j === i || apart(at, bounds(p.fp))) return; const l = sharedLength(mine.fp, p.fp); if (l > most) { most = l; to = j; } });
    if (to < 0) to = out.reduce((b, p, j) => (j !== i && (b < 0 || area(p.fp) > area(out[b].fp)) ? j : b), -1);
    const other = out[to];
    out[to] = { fp: union(mine.fp, other.fp), step: mine.step < 0 || area(other.fp) >= area(mine.fp) ? other.step : mine.step };
    out.splice(i, 1);
  }
  return out.flatMap(p => { const k = area(p.fp) > LARGE * size ? Math.round(area(p.fp) / size) : 1; return k > 1 ? cutRegion(p.fp, k, rng).map(fp => ({ fp, step: p.step })) : [p]; });
}
