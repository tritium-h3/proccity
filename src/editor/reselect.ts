// What stays selected once an edit is generated: the same piece, wherever it is now. Ids are positional, so
// one may name another piece after a regenerate, and a click on a building's wall lies on its
// footprint's edge or outside it: neither is enough alone.

import { ancestry, near } from '../doc/tree.js';
import type { Point2, RegionNode } from '../doc/types.js';
import { bounds, containsPoint } from '../grammar/polygon.js';

/** A point inside a piece: its box's center, else the middle of its widest stretch across. */
export function pointIn(node: RegionNode): Point2 {
  const fp = node.geometry.footprint, b = bounds(fp), c: Point2 = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2];
  if (containsPoint(fp, c)) return c;
  let best: Point2 | undefined, most = 0;
  for (let k = 1; k < 16; k++) {
    const z = b.minZ + ((b.maxZ - b.minZ) * k) / 16.03, xs: number[] = [];
    for (const ring of fp.flat()) ring.forEach(([x0, z0], i) => { const [x1, z1] = ring[(i + 1) % ring.length]; if (z0 > z !== z1 > z) xs.push(x0 + ((z - z0) / (z1 - z0)) * (x1 - x0)); });
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > most) { most = xs[i + 1] - xs[i]; best = [(xs[i] + xs[i + 1]) / 2, z]; }
  }
  return best ?? fp[0][0][0];
}

/** The piece that was selected, in the tree as made again: the one of its kind where it was picked, else
 *  under its id if that's still in the same place, else where its middle was, else under its
 *  id in the same holder. If it's gone, the
 *  nearest piece that held it. */
export function reselect(before: RegionNode, after: RegionNode, id: string, picked: Point2 | null): string | null {
  const way = ancestry(before, id);
  for (const [i, was] of [...way.entries()].reverse()) {
    const here = (p: Point2) => {
      let found: RegionNode | undefined;
      near(after, p, n => {
        if (n.stage === was.stage && n.kind === was.kind && containsPoint(n.geometry.footprint, p) && (!found || n.geometry.height.low < found.geometry.height.low)) found = n;
      });
      return found as RegionNode | undefined;
    };
    const middle = pointIn(was), at = picked && containsPoint(was.geometry.footprint, picked) ? here(picked) : undefined;
    if (at) return at.id;
    const same = ancestry(after, was.id).at(-1);
    if (same && same.id === was.id && same.stage === was.stage && same.kind === was.kind && (containsPoint(same.geometry.footprint, middle) || containsPoint(was.geometry.footprint, pointIn(same)))) return same.id;
    const there = here(middle);
    if (there) return there.id;
    // moved within what holds it
    const holder = way[i - 1];
    if (same?.id === was.id && same.kind === was.kind && holder && reselect(before, after, holder.id, picked) === holder.id) return same.id;
  }
  return null;
}
