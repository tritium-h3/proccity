// Block sides (docs/superpowers/specs/2026-12-27-streetscape-design.md, "Street furniture"): each side of a
// street from one junction to the next, and a planted median. They aren't regions: they're worked out from
// the streets, the same way when they're settled, drawn and shown, and known by their road and a path on it
// (`block:3/side:left`, `block:3/median`), which a user's value set on one is stored with.

import type { Decisions } from '../../levels/types.js';
import type { GaveWay, Point2, RegionNode } from '../../doc/types.js';
import { pieceKey } from '../declared.js';
import { containsPoint } from '../../grammar/polygon.js';
import { routeOf, STREET_KINDS } from '../streets/declared.js';
import type { Link } from '../streets/links.js';
import { type Road } from '../streets/network.js';
import { pointAt } from '../../grammar/line.js';
import { blockPath } from '../streets/pieces.js';
import { BY_STREET, stripOf, type Side, type Strip } from './rules.js';

export interface BlockSide {
  road: Road; link: Link; side: Side; path: string;
  /** the road's piece it's on: the way down to it is its own */
  on: RegionNode;
  strip: Strip;
}
export const sideKey = (road: Pick<Road, 'home'>, path: string) => pieceKey(road.home.id, path);
export const pathOf = (block: number, side: Side) => `${blockPath(block)}/${side === 'median' ? side : `side:${side}`}`;

/** The block a side is of, by its path. */
export const blockOf = (path: string) => path.slice(0, path.indexOf('/'));

/** A point of a road's line and the way right of it. */
export function frameAt(line: Point2[], t: number): { p: Point2; right: Point2; dir: Point2 } {
  const p = pointAt(line, t), a = pointAt(line, Math.max(0, t - 0.5)), b = pointAt(line, t + 0.5), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const dir: Point2 = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  return { p, dir, right: [dir[1], -dir[0]] };
}

/** A road's block sides, in order along it. */
export function sidesOf(road: Road, links: Link[]): BlockSide[] {
  return links.flatMap(link => {
    const f = frameAt(road.ext, (link.from + link.to) / 2);
    return (['left', 'right', 'median'] as const).flatMap((side): BlockSide[] => {
      const strip = stripOf(road.x, side);
      if (!strip) return [];
      const by = side === 'median' ? 0 : (side === 'right' ? 1 : -1) * road.width / 4, q: Point2 = [f.p[0] + f.right[0] * by, f.p[1] + f.right[1] * by];
      return [{ road, link, side, path: pathOf(link.n, side), strip, on: road.land.find(l => containsPoint(l.footprint, q))?.on ?? road.home }];
    });
  });
}
/** The district a piece is in (ids are paths). */
export const districtIdOf = (id: string): string => /^.*?\/district:[^/]+/.exec(id)?.[0] ?? '';
/** and the sub-district; none for an arterial, which runs between them */
export const subdistrictIdOf = (id: string): string => /^.*?\/sub:[^/]+/.exec(id)?.[0] ?? '';
export const routeKey = (r: Road) => routeOf(r.home);

/** What the pieces hold of street furniture, by id: the districts, the sub-districts, the streets, and the block sides by `sideKey`. */
export interface Furniture { districts: Record<string, Decisions>; subdistricts: Record<string, Decisions>; routes: Record<string, Decisions>; sides: Record<string, Decisions>; gaveWay: Record<string, GaveWay[]> }
/** None where it hasn't been settled. */
export function furnitureOf(tree: RegionNode): Furniture | null {
  const out: Furniture = { districts: {}, subdistricts: {}, routes: {}, sides: {}, gaveWay: {} };
  let any = false;
  const visit = (n: RegionNode) => {
    if (n.kind === 'block') return;
    const f = n.data?.furniture;
    if (f) {
      any = true;
      if (f.decisions) (STREET_KINDS.has(n.kind) ? out.routes : n.kind === 'district' ? out.districts : out.subdistricts)[STREET_KINDS.has(n.kind) ? routeOf(n) : n.id] = f.decisions;
      for (const [path, { decisions, gaveWay }] of Object.entries(f.inside ?? {})) {
        if (decisions) out.sides[pieceKey(n.id, path)] = decisions;
        if (gaveWay) out.gaveWay[pieceKey(n.id, path)] = gaveWay;
      }
    }
    n.children.forEach(visit);
  };
  visit(tree);
  return any ? out : null;
}

const NONE: Decisions = Object.fromEntries(BY_STREET.map(name => [name, false]));
/** What holds on a piece of a street before its block sides' own. */
export const above = (f: Pick<Furniture, 'districts' | 'subdistricts' | 'routes'>, route: string, on: string): Decisions => ({ ...NONE, ...f.routes[route], ...f.districts[districtIdOf(on)], ...f.subdistricts[subdistrictIdOf(on)] });

/** What holds on a block side: its own answers, over its sub-district's, its district's and its street's (which
 *  are only what's usual: a district with none, or a user's answer for one, comes first). */
export const answersOn = (f: Furniture, b: BlockSide): Decisions => ({ ...above(f, routeKey(b.road), b.on.id), ...f.sides[sideKey(b.road, b.path)] });
