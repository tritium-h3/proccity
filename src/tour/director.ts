// Chooses what the tour shows next: by chance, the better views more often, never two of a kind running, and nothing twice until all that
// can be seen has been. A view is shown only from where it's clear of the land and the buildings, all along.

import type { Lens, Scenery } from '../scene/controls/frame.js';
import { CLOSE, solidOf, solidsNear } from '../scene/subject.js';
import { viewsOf, type View } from './finders.js';
import type { City } from './facts.js';
import { isClear, isInside, type Way } from './moves.js';

export interface Chosen { view: View; way: Way }
/** how often a kind comes up, beside the others */
const OFTEN: Record<string, number> = { skyline: 1, tower: 1, civic: 1, park: 1.5, shore: 0.8, street: 1.4, homes: 1.2, bridge: 0.7, junction: 0.9, district: 1, farm: 0.6 };
/** ways tried before a view is given up for another */
const TRIES = 16;
/** m */
const TALL = 25;

export class Director {
  private views: View[];
  private shown = new Set<View>();
  private gone = new Set<View>();
  private last = '';
  constructor(private city: City, private lens: () => Lens, private random: () => number) { this.views = viewsOf(city); }

  /** The next view, or none if the city has nothing to see. It yields after every way tried, so the work can be spread over frames. */
  *next(): Generator<undefined, Chosen | null> {
    for (;;) {
      const able = this.views.filter(v => !this.gone.has(v));
      if (!able.length) return null;
      let left = able.filter(v => !this.shown.has(v));
      if (!left.length) { this.shown.clear(); left = able; }
      const other = left.filter(v => v.kind !== this.last), from = other.length ? other : able.filter(v => v.kind !== this.last).length ? able.filter(v => v.kind !== this.last) : left;
      // the city as a whole first
      const first = this.last === '' ? from.filter(v => v.kind === 'skyline' || v.kind === 'district') : [], among = first.length ? first : from;
      const kind = this.draw([...new Set(among.map(v => v.kind))], k => OFTEN[k] ?? 1), view = this.draw(among.filter(v => v.kind === kind), v => v.score ** 2);
      const found = yield* this.seeing(view);
      if (!found) { this.gone.add(view); continue; }
      this.shown.add(view);
      this.last = view.kind;
      return { view, way: found };
    }
  }

  /** The first clear way to see it. */
  private *seeing(view: View): Generator<undefined, Way | null> {
    const lens = this.lens(), { tree, ground } = this.city, { center, radius } = view.subject;
    const ways = view.ways(lens, this.random).filter(w => isInside(w, tree.geometry.footprint, lens, ground)).slice(0, TRIES);
    if (!ways.length) return null;
    const far = Math.max(radius, ...ways.flatMap(w => [0, 1].map(t => { const [x, , z] = w.at(t).at; return Math.hypot(x - center[0], z - center[2]); })));
    // (of something wide, seen from high up, only the tall ones matter)
    const wide = radius > CLOSE ? this.city.buildings.filter(b => b.high > TALL && Math.hypot(b.at[0] - center[0], b.at[1] - center[2]) < far) : null;
    const near = (but: string[]): Scenery => ({ ground, solids: wide ? wide.filter(b => !but.some(id => b.node.id === id || b.node.id.startsWith(`${id}/`))).flatMap(b => solidOf(b.node, ground)) : solidsNear(tree, [center[0], center[2]], far + 10, new Set(but), ground) });
    const all = near([]);
    yield;
    const others = near(view.own ?? [view.on.id]);
    for (const way of ways) { yield; if (isClear(way, view.subject, others, all, view.need)) return way; }
    return null;
  }

  private draw<T>(list: T[], weight: (x: T) => number): T {
    let at = this.random() * list.reduce((t, x) => t + weight(x), 0);
    return list.find(x => (at -= weight(x)) < 0) ?? list.at(-1)!;
  }
}

/** All of it at once. */
export function run<T>(g: Generator<undefined, T>): T { for (;;) { const s = g.next(); if (s.done) return s.value; } }
