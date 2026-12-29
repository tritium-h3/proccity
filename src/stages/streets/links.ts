// A city's streets block by block: each road from one junction to the next, clear of the corners and the
// crosswalks. For painting them and for what stands along them. Pure, and worked out once a network.

import type { RegionNode } from '../../doc/types.js';
import type { Decisions } from '../../levels/types.js';
import { shapeOf, type Mouth, type Shape } from './junction.js';
import { STREET_KINDS } from './declared.js';
import { networkOf, type Junction, type Network, type Road } from './network.js';
import { junctionPieces, type JunctionPiece } from './pieces.js';

/** A road between two junctions, along its `ext`: past the corners (`from`–`to`), and where lines, parking and
 *  planting run (`a`–`b`). */
export interface Link {
  from: number; to: number; a: number; b: number;
  /** past the corners on its left, and its right */
  sides: [[number, number], [number, number]];
  /** which block of its street's piece it is, from 1 */
  n: number;
  /** what it runs from and to, where that's a junction */
  ends: [Junction | undefined, Junction | undefined];
}

/** A bend's corner is rounded, and that's all. */
const BEND: Decisions = { 'junction.control': 'none', 'junction.crosswalks': false, 'junction.corner-radius': 5 };

export interface Blocks { net: Network; shapes: Map<string, Shape>; /** by road, in order along it */ links: Map<string, Link[]>; /** each junction as a piece of its street */ junctions: Map<string, JunctionPiece>; /** and what was settled there */ answers: Map<string, Decisions> }

/** The last made, and what of the tree it was made from: an edit in the blocks leaves that as it is. */
let last: { from: unknown[]; blocks: Blocks } | undefined;
function madeFrom(tree: RegionNode): unknown[] {
  const out: unknown[] = [tree.data?.roads, tree.data?.streets];
  const visit = (n: RegionNode) => {
    if (n.kind === 'block') return;
    if (STREET_KINDS.has(n.kind)) out.push(n.id, n.geometry, n.attrs, n.data?.along, n.data?.meets, n.data?.sections, n.data?.junctions);
    else n.children.forEach(visit);
  };
  visit(tree);
  return out;
}

export function blocksOf(tree: RegionNode): Blocks {
  const from = madeFrom(tree);
  if (last && last.from.length === from.length && last.from.every((x, i) => x === from[i])) return last.blocks;
  const net = networkOf(tree), junctions = junctionPieces(net);
  const answers = new Map([...junctions].flatMap(([id, { road, path }]) => { const d = road.home.data?.junctions?.[path]; return d ? [[id, d] as const] : []; }));
  const shapes = new Map<string, Shape>(), mouths = new Map<string, [Mouth, Junction][]>(), links = new Map<string, Link[]>();
  for (const j of [...net.junctions, ...net.bends]) {
    const d = j.arms.length > 2 ? answers.get(j.id) : BEND;
    if (!d) continue;
    const shape = shapeOf(j, d);
    shapes.set(j.id, shape);
    for (const m of shape.mouths) { const l = mouths.get(m.arm.road.id); if (l) l.push([m, j]); else mouths.set(m.arm.road.id, [[m, j]]); }
  }
  const numbered = new Map<RegionNode, number>();
  for (const r of net.roads.values()) {
    const l = linksOf(r, mouths.get(r.id) ?? []), before = numbered.get(r.home) ?? 0;
    links.set(r.id, l.map(x => ({ ...x, n: x.n + before })));
    numbered.set(r.home, before + l.length);
  }
  const blocks = { net, shapes, links, junctions, answers };
  last = { from, blocks };
  return blocks;
}

/** The stretches of a road between its junctions. */
export function linksOf(r: Road, mouths: [Mouth, Junction][]): Link[] {
  const at = (way: 1 | -1) => mouths.filter(([m]) => m.arm.way === way).sort(([a], [b]) => a.arm.t - b.arm.t), ups = at(1), downs = at(-1);
  const out: Link[] = [];
  const link = (from: [Mouth, Junction] | undefined, to: [Mouth, Junction] | undefined) => {
    const a = from?.[0], b = to?.[0];
    // an open end keeps its curb round it; one running on into another street goes all the way
    const lo = a ? a.arm.t : r.meets[0] ? 0 : r.before, hi = b ? b.arm.t : r.length - (r.meets[1] ? 0 : r.after), half = (hi - lo) / 2;
    if (half <= 0) return;
    const both = (x: number, y: number) => (x + y > 2 * half ? [Math.min(x, half), Math.min(y, half)] : [x, y]);
    const [ca, cb] = both(a?.corner ?? 0, b?.corner ?? 0), [la, lb] = both(a?.clear ?? 0, b?.clear ?? 0);
    const side = (i: 0 | 1): [number, number] => { const [x, y] = both(a?.sides[i] ?? 0, b?.sides[i] ?? 0); return [lo + x, hi - y]; };
    const junction = (x?: [Mouth, Junction]) => (x && x[1].arms.length > 2 ? x[1] : undefined);
    out.push({ n: out.length + 1, sides: [side(0), side(1)], from: lo + ca, to: hi - cb, a: lo + Math.max(la, ca), b: hi - Math.max(lb, cb), ends: [junction(from), junction(to)] });
  };
  if (downs.length && (!ups.length || downs[0][0].arm.t <= ups[0][0].arm.t)) link(undefined, downs[0]);
  for (const u of ups) link(u, downs.find(([d]) => d.arm.t > u[0].arm.t));
  if (!mouths.length) link(undefined, undefined);
  return out;
}

/** The stretch of its road a mouth opens on; none where it's too short a way to the next junction. */
export const linkOf = (links: Map<string, Link[]>, m: Mouth): Link | undefined =>
  links.get(m.arm.road.id)!.find(l => (m.arm.way === 1 ? Math.abs(l.from - m.arm.t - m.corner) : Math.abs(m.arm.t - m.corner - l.to)) < 0.01);
/** Whether there's room on it for a crosswalk or a stop line. */
export const fits = (m: Mouth, link: Link, x: [number, number]) => x[1] <= (m.arm.way === 1 ? link.a - m.arm.t : m.arm.t - link.b) + 0.01;
