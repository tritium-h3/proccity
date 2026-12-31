// TEST-ONLY: divides a slab along an axis, for the made-up stages and the partition check's tests.

import type { Slab } from '../doc/types.js';
import { resolveSizes, type Size } from '../levels/shape.js';
import { intersect } from './clipper.js';
import { bounds, rect } from './polygon.js';
import { makeSlab } from './slab.js';

const isRel = (s: Size) => typeof s === 'string';

/** Pieces of the given sizes along an axis, in meters or as weights ('1r') of what's left. */
export function split(s: Slab, axis: 'x' | 'z' | 'y', sizes: Size[]): Slab[] {
  const { low, high } = s.height;

  if (axis === 'y') {
    if (high === null) {
      const relIdx = sizes.findIndex(isRel);
      if (sizes.filter(isRel).length !== 1 || relIdx !== sizes.length - 1) {
        throw new Error('open slab: only a final relative size may be open');
      }
      let at = low;
      return sizes.map((size, i) => {
        if (i === sizes.length - 1) return makeSlab(structuredClone(s.footprint), at, null);
        const piece = makeSlab(structuredClone(s.footprint), at, at + (size as number));
        at += size as number;
        return piece;
      });
    }
    let at = low;
    return resolveSizes(high - low, sizes).map((len, i, all) => {
      const top = i === all.length - 1 ? high : at + len;
      const piece = makeSlab(structuredClone(s.footprint), at, top);
      at = top;
      return piece;
    });
  }

  const b = bounds(s.footprint);
  if (!Number.isFinite(b.minX)) return sizes.map(() => makeSlab([], low, high));
  const [start, end] = axis === 'x' ? [b.minX, b.maxX] : [b.minZ, b.maxZ];
  let at = start;
  return resolveSizes(end - start, sizes).map((len, i, all) => {
    const to = i === all.length - 1 ? end : at + len;
    // Strips overhang the footprint on the cross axis so edge geometry is never clipped off.
    const strip = axis === 'x' ? rect(at, b.minZ - 1, to, b.maxZ + 1) : rect(b.minX - 1, at, b.maxX + 1, to);
    at = to;
    return makeSlab(intersect(s.footprint, strip), low, high);
  });
}
