// Every piece has a name (2026-12-27-decisions-inspector-design.md, "Names"), worked out when it's shown:
// up from the piece to the nearest one with a stored name (a rename, a generated name, an address),
// adding a step for each piece on the way, from its kind, geometry and siblings. Nothing here is saved,
// so a rename shows at once in the name of everything below it.

import type { CityDoc, Point2, RegionNode } from '../doc/types.js';
import { ancestry } from '../doc/tree.js';
import { centroid } from '../grammar/polygon.js';
import { displayNames, type DisplayNames } from './display.js';

export const SEP = ' › ';

export interface PieceNames {
  /** a piece's name, from the nearest named piece down: `123 Main St › garage` */
  of(id: string): string;
  /** the way down to a piece, the city first: each piece with its own step */
  trail(id: string): { id: string; step: string }[];
  /** the steps of the pieces a piece is divided into, in their order */
  within(id: string): string[];
}

const COMPASS = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'];
/** Where a point lies from a center: a direction (north is −z), or central within `close`. */
export function whereabouts(from: Point2, to: Point2, close: number): string {
  const dx = to[0] - from[0], dz = to[1] - from[1];
  if (Math.hypot(dx, dz) <= close) return 'central';
  return COMPASS[(Math.round(Math.atan2(dz, dx) / (Math.PI / 4)) + 8) % 8];
}

const north = (a: Point2, b: Point2) => a[1] - b[1] || a[0] - b[0];
const numbered = (id: string) => /:(\d+)$/.exec(id)?.[1];
const kindName = (kind: string) => kind.replaceAll('-', ' ');
/** `items` sharing a label numbered in their order (by position, never by how they were made). */
function clash<T>(items: T[], me: T, label: (x: T) => string, order: (a: T, b: T) => number): string {
  const same = items.filter(x => label(x) === label(me));
  return same.length < 2 ? label(me) : `${label(me)} ${[...same].sort(order).indexOf(me) + 1}`;
}

/** The middle of a lot's side on the road it fronts. */
export function frontOfLot(lot: RegionNode): Point2 | undefined {
  const edges = String(lot.attrs.edges ?? ''), front = lot.attrs.front;
  let k = 0, x = 0, z = 0, total = 0;
  for (const poly of lot.geometry.footprint) for (const ring of poly) for (let i = 0; i < ring.length; i++, k++) {
    if (edges[k] !== front) continue;
    const a = ring[i], b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    x += len * (a[0] + b[0]) / 2; z += len * (a[1] + b[1]) / 2; total += len;
  }
  return total ? [x / total, z / total] : undefined;
}

export function pieceNames(doc: CityDoc, shown: DisplayNames = displayNames(doc)): PieceNames {
  const at = (n: RegionNode) => centroid(n.geometry.footprint);

  const subdistrict = (path: RegionNode[]): string | undefined => {
    const n = path.at(-1)!, district = path.find(p => p.kind === 'district');
    const name = district && shown.region(district);
    if (!name) return undefined;
    const from = at(district), size = Math.sqrt(Math.abs(boundsArea(district)));
    const all = district.children.flatMap(c => c.children.filter(x => x.kind === 'subdistrict'));
    return clash(all, n, x => (all.length < 2 ? name : `${whereabouts(from, at(x), size / 10)} ${name}`), (a, b) => north(at(a), at(b)));
  };

  const block = (n: RegionNode): string | undefined => {
    const label = (b: RegionNode): string | undefined => {
      const byRoad = new Map<string, number[]>();
      for (const lot of b.children) {
        const m = typeof lot.attrs.address === 'string' && /^(\d+) (.+)$/.exec(shown.address(lot.attrs.address));
        if (m) byRoad.set(m[2], [...(byRoad.get(m[2]) ?? []), Number(m[1])]);
      }
      const [road, numbers] = [...byRoad].sort((x, y) => y[1].length - x[1].length || x[0].localeCompare(y[0]))[0] ?? [];
      if (!road || !numbers) return undefined;
      const hundred = Math.floor(Math.min(...numbers) / 100) * 100, odd = numbers.filter(v => v % 2).length;
      return `${hundred || 'first'} block of ${road}${odd === numbers.length ? ', odd side' : odd === 0 ? ', even side' : ''}`;
    };
    return label(n);
  };

  const building = (n: RegionNode, lot: RegionNode): string => {
    const front = frontOfLot(lot) ?? at(lot);
    const far = (b: RegionNode) => { const [x, z] = at(b); return Math.hypot(x - front[0], z - front[1]); };
    const label = (b: RegionNode) => (b.attrs.role === 'garage' ? 'garage' : 'main building');
    return clash(lot.children.filter(c => c.kind === 'building'), n, label, (a, b) => far(a) - far(b) || north(at(a), at(b)));
  };

  /** A stored name: it starts the names of everything below it. */
  const named = (path: RegionNode[]): string | undefined => {
    const n = path.at(-1)!;
    if (n.kind === 'site') return shown.city;
    const own = shown.region(n);
    if (n.kind !== 'lot') return own ?? (n.kind === 'subdistrict' ? subdistrict(path) : n.kind === 'block' ? block(n) : undefined);
    const address = typeof n.attrs.address === 'string' ? shown.address(n.attrs.address) : undefined;
    return own && address ? `${own} (${address})` : own ?? address;
  };
  const step = (path: RegionNode[]): string => {
    const n = path.at(-1)!, parent = path.at(-2);
    if (n.kind === 'building' && parent) return building(n, parent);
    const k = numbered(n.id), alone = !parent || parent.children.filter(c => c.kind === n.kind).length < 2;
    return `${kindName(n.kind)}${k === undefined || alone ? '' : ` ${Number(k) + 1}`}`;
  };

  return {
    of(id) {
      const path = ancestry(doc.tree, id), steps: string[] = [];
      for (let i = path.length; i > 0; i--) {
        const here = path.slice(0, i), name = named(here);
        if (name) return [name, ...steps].join(SEP);
        // a superblock is only named for itself
        if (path[i - 1].kind !== 'superblock' || i === path.length) steps.unshift(step(here));
      }
      return steps.join(SEP);
    },
    trail(id) {
      const path = ancestry(doc.tree, id);
      return path.map((n, i) => ({ id: n.id, step: named(path.slice(0, i + 1)) ?? step(path.slice(0, i + 1)) }));
    },
    within(id) {
      const path = ancestry(doc.tree, id);
      return (path.at(-1)?.children ?? []).map(c => named([...path, c]) ?? step([...path, c]));
    },
  };
}

/** A rough size: its outline's box. */
function boundsArea(n: RegionNode): number {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of n.geometry.footprint) for (const [x, z] of p[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return (x1 - x0) * (z1 - z0);
}
