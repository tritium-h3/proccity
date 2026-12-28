// A block side's name, worked out when it's shown: `400 block, odd side`, from the numbers of the lots facing
// it; the way it lies where they don't tell. Its road's name comes before it.

import { walk } from '../doc/tree.js';
import type { RegionNode } from '../doc/types.js';
import { frameAt, sidesOn, type BlockSide } from '../stages/furniture/sides.js';
import { blocksOf } from '../stages/streets/links.js';
import { frontOfLot, whereabouts } from './nameOf.js';

export interface NamedSide { side: BlockSide; path: string; /** `400 block` */ block: string; /** `odd side` */ way: string; label: string }

/** A road's block sides, in order along it, named. */
export function namedSides(tree: RegionNode, road: string): NamedSide[] {
  const sides = sidesOn(tree, road);
  if (!sides.length) return [];
  const { net } = blocksOf(tree), name = sides[0].road.strips[0].attrs.roadName, numbers = new Map<BlockSide, number[]>();
  if (typeof name === 'string') walk(tree, n => {
    if (n.kind !== 'lot' || typeof n.attrs.address !== 'string' || !n.attrs.address.endsWith(` ${name}`)) return;
    const p = frontOfLot(n), e = p && net.edgeAt(p), number = parseInt(n.attrs.address, 10);
    if (!e || e.road.id !== road || !number) return;
    const b = sides.find(s => s.side === (e.side === 1 ? 'right' : 'left') && e.t >= s.link.from - 15 && e.t <= s.link.to + 15);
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
  return sides.map(side => { const block = blocks[links.indexOf(side.link)], way = wayOf(side); return { side, path: side.path, block, way, label: `${block}, ${way}` }; });
}

/** Its ground, for outlining. */
export function groundOfSide({ road, link, side }: BlockSide): [number, number][] {
  const x = road.x, m = x.parts.find(p => p.kind === 'median'), [a, b] = side === 'median' && m ? [m.from, m.to] : side === 'right' ? [x.right, road.width / 2] : [-road.width / 2, x.left];
  const n = Math.max(1, Math.ceil((link.to - link.from) / 10)), at = (off: number) => Array.from({ length: n + 1 }, (_, i): [number, number] => { const f = frameAt(road.ext, link.from + ((link.to - link.from) * i) / n); return [f.p[0] + f.right[0] * off, f.p[1] + f.right[1] * off]; });
  return [...at(a), ...at(b).reverse()];
}
