// What's painted on the ground, by what it's of: each piece of the city, road or junction paints under a key of its
// own. After an edit those that differ are taken away and painted anew, and the rest is left as it is.
//
// What overlaps is painted pass by pass, and within a pass in an order that comes from the keys alone: so a picture
// that was changed is the very one that would be made afresh.

import { same } from '../../doc/same.js';
import type { Painted } from './index.js';

export type Keyed = Map<string, Painted[]>;

/** Where a key comes among the others: any order will do, as long as it's always the same. */
function orderOf(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return h >>> 0;
}

export class Picture {
  private held: Keyed = new Map();
  constructor(first: Keyed) { this.change(first); }

  /** All of it, in the order it's painted. */
  get list(): Painted[] {
    const keys = [...this.held.values()].sort((a, b) => a[0].order! - b[0].order!), passes: Painted[][] = [];
    for (const items of keys) for (const p of items) (passes[p.pass ?? 0] ??= []).push(p);
    return passes.flat();
  }

  /** Puts what some keys paint in the place of what they did (nothing: they're gone), and tells what differs. */
  change(next: Keyed): { gone: Painted[]; made: Painted[] } {
    const gone: Painted[] = [], made: Painted[] = [];
    for (const [key, items] of next) {
      const had = this.held.get(key) ?? [], order = orderOf(key);
      for (const p of items) p.order = order;
      if (same(had, items)) continue;
      for (const p of had) gone.push(p);
      for (const p of items) made.push(p);
      if (items.length) this.held.set(key, items); else this.held.delete(key);
    }
    return { gone, made };
  }
}
