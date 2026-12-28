// The names of the pieces inside a street, worked out when they're shown: `400 block`, from the numbers of the
// lots facing it, its `odd side`, or the way it lies where they don't tell, and `junction with Oak Street`. The
// street's name comes before them.

import { walk } from '../doc/tree.js';
import type { RegionNode } from '../doc/types.js';
import { blockOf, frameAt, sidesOf, type BlockSide } from '../stages/furniture/sides.js';
import { roadsOf, routeOf } from '../stages/streets/declared.js';
import type { Mouth } from '../stages/streets/junction.js';
import { blocksOf } from '../stages/streets/links.js';
import type { Junction, Road } from '../stages/streets/network.js';
import type { JunctionPiece } from '../stages/streets/pieces.js';
import { frontOfLot, whereabouts } from './nameOf.js';

type Ground = [number, number][];
/** A piece inside a street. `home`: the street's piece whose it is (another street's, for some junctions, and the
 *  other half of one along a district's border); `on`: the one whose land it's on, for what's declared above it. */
export interface StreetPart { path: string; label: string; home: RegionNode; on: RegionNode; /** for outlining */ ground: Ground }
export interface SidePart extends StreetPart { side: BlockSide }
export interface BlockPart extends StreetPart { sides: SidePart[]; road: Road; /** m along its road */ from: number; to: number; /** the junctions at its ends */ ends: (JunctionPart | undefined)[] }
export interface JunctionPart extends StreetPart { piece: JunctionPiece }
/** A junction met by a street's piece: where along which of its roads. */
export interface Met extends JunctionPart { road: Road; t: number }
export interface StreetParts { /** in order along it, road by road */ blocks: BlockPart[]; junctions: Met[] }

/** What's inside a street's piece, named. `shown`: a street's name, by its route. */
export function streetParts(tree: RegionNode, node: RegionNode, shown: (route: string) => string | undefined = () => undefined): StreetParts {
  const { net, links, shapes, junctions } = blocksOf(tree), mine = new Set(roadsOf(node)), roads = [...net.roads.values()].filter(r => mine.has(r.id));
  const nameOf = (r: Road) => { const n = r.home; return shown(routeOf(n)) ?? (typeof n.attrs.roadName === 'string' ? n.attrs.roadName : undefined); };
  const met = [...new Set(roads.flatMap(r => net.on.get(r.id) ?? []))].flatMap((j): Met[] => {
    const piece = junctions.get(j.id), shape = shapes.get(j.id);
    if (!piece || !shape) return [];
    const own = routeOf(node), arm = j.arms.find(a => roads.includes(a.road))!;
    const others = [...new Set(j.arms.filter(a => routeOf(a.road.home) !== own).flatMap(a => nameOf(a.road) ?? []))];
    return [{ piece, road: arm.road, t: arm.t, path: piece.path, home: piece.road.home, on: piece.road.home, ground: groundOfJunction(shape.mouths), label: others.length ? `junction with ${others.join(' and ')}` : piece.path.replace(':', ' ') }];
  });
  met.sort((a, b) => roads.indexOf(a.road) - roads.indexOf(b.road) || a.t - b.t);
  // one road meeting the same street twice
  const seen = met.map(p => p.label);
  met.forEach((p, i) => { if (seen.filter(l => l === seen[i]).length > 1) p.label = `${seen[i]} (${seen.slice(0, i + 1).filter(l => l === seen[i]).length})`; });
  const at = (j?: Junction) => met.find(p => p.piece.junction === j);
  const blocks: BlockPart[] = [];
  for (const s of namedSides(tree, node, roads.flatMap(r => sidesOf(r, links.get(r.id)!)))) {
    const { link, road } = s.side, path = blockOf(s.path), had = blocks.at(-1)?.sides[0].side.link === link ? blocks.at(-1) : undefined;
    if (had) had.sides.push(s);
    else blocks.push({ path, label: s.block, home: s.home, on: s.on, road, ground: strip(road, link, -road.width / 2, road.width / 2), sides: [s], from: link.from, to: link.to, ends: link.ends.map(at) });
  }
  return { blocks, junctions: met };
}

function namedSides(tree: RegionNode, node: RegionNode, sides: BlockSide[]): (SidePart & { block: string })[] {
  if (!sides.length) return [];
  const { net } = blocksOf(tree), name = node.attrs.roadName, numbers = new Map<BlockSide, number[]>();
  if (typeof name === 'string') walk(tree, n => {
    if (n.kind !== 'lot' || typeof n.attrs.address !== 'string' || !n.attrs.address.endsWith(` ${name}`)) return;
    const p = frontOfLot(n), e = p && net.edgeAt(p), number = parseInt(n.attrs.address, 10);
    if (!e || !number) return;
    const b = sides.find(s => s.road === e.road && s.side === (e.side === 1 ? 'right' : 'left') && e.t >= s.link.from - 15 && e.t <= s.link.to + 15);
    if (b) numbers.set(b, [...(numbers.get(b) ?? []), number]);
  });
  const links = [...new Set(sides.map(s => s.link))];
  const hundred = links.map(l => { const all = sides.filter(s => s.link === l).flatMap(s => numbers.get(s) ?? []); return all.length ? Math.floor(Math.min(...all) / 100) * 100 : null; });
  const blocks = links.map((_, i) => {
    const h = hundred[i];
    if (h === null) return `block ${i + 1}`;
    // the same hundred may run on past a side street
    const same = links.map((_, k) => k).filter(k => hundred[k] === h), base = h ? `${h} block` : 'first block';
    return same.length > 1 ? `${base} (${same.indexOf(i) + 1})` : base;
  });
  const wayOf = (s: BlockSide): string => {
    if (s.side === 'median') return 'median';
    const ns = numbers.get(s) ?? [], odd = ns.filter(n => n % 2).length;
    if (ns.length && (odd === ns.length || odd === 0)) return odd ? 'odd side' : 'even side';
    const { right } = frameAt(s.road.ext, (s.link.from + s.link.to) / 2), k = s.side === 'right' ? 1 : -1;
    return `${whereabouts([0, 0], [right[0] * k, right[1] * k], 0)} side`;
  };
  return sides.map(side => { const block = blocks[links.indexOf(side.link)], way = wayOf(side); return { side, path: side.path, block, label: way, home: side.road.home, on: side.on, ground: groundOfSide(side) }; });
}

function groundOfSide({ road, link, side }: BlockSide): Ground {
  const x = road.x, m = x.parts.find(p => p.kind === 'median'), [a, b] = side === 'median' && m ? [m.from, m.to] : side === 'right' ? [x.right, road.width / 2] : [-road.width / 2, x.left];
  return strip(road, link, a, b);
}
/** A road's ground along a block, from `a` to `b` m right of its line. */
function strip(road: Road, link: BlockSide['link'], a: number, b: number): Ground {
  const n = Math.max(1, Math.ceil((link.to - link.from) / 10)), at = (off: number) => Array.from({ length: n + 1 }, (_, i): [number, number] => { const f = frameAt(road.ext, link.from + ((link.to - link.from) * i) / n); return [f.p[0] + f.right[0] * off, f.p[1] + f.right[1] * off]; });
  return [...at(a), ...at(b).reverse()];
}
/** The ground between the corners of a junction, out to the lots. */
const groundOfJunction = (mouths: Mouth[]): Ground => mouths.flatMap(({ arm: { from, dir, road }, corner }): Ground => {
  const p = [from[0] + dir[0] * corner, from[1] + dir[1] * corner], h = road.width / 2;
  return [[p[0] + dir[1] * h, p[1] - dir[0] * h], [p[0] - dir[1] * h, p[1] + dir[0] * h]];
});
