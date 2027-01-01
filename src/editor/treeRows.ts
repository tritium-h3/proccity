// The tree's model (2027-01-01-working-through-stages-design.md, "The tree, on the left"): the way down to what's selected, open, with
// its neighbors at each level, and what's inside it. Pure: a flat list of rows, each as deep as it's indented.

import type { CityDoc, Point2, RegionNode } from '../doc/types.js';
import { ancestry } from '../doc/tree.js';
import { centroid } from '../grammar/polygon.js';
import type { Part } from '../levels/parts.js';
import type { PieceNames } from '../naming/nameOf.js';
import type { BlockPart, Met, StreetParts } from '../naming/streetParts.js';
import { pieceUnder } from '../pipeline/edit.js';
import { STREET_KINDS } from '../stages/streets/declared.js';
import type { Stage } from '../stages/types.js';

/** A piece of the city, or (`part`) one inside a building or a street. */
export interface TreePiece {
  key: string; id: string; part?: string; label: string;
  kind: string;
  /** where it lies, for finding the nearest */
  at?: Point2;
  inner?: TreePiece[];
}
/** `user`: a value was set on it, or on something inside it */
export interface PieceRow { piece: TreePiece; depth: number; on?: 'selected' | 'way'; user?: 'here' | 'inside' }
/** A long list, folded (`of`: what's in it): how many of it aren't shown (`open`: all that fit the filter are). */
export interface FoldRow { list: string; of: string; depth: number; hidden: number; open: boolean }
/** Over a long list that's open: where to filter it. */
export interface FilterRow { filter: string; of: string; depth: number }
export type TreeRow = PieceRow | FilterRow | FoldRow;
/** the lists opened, by their keys, each with what its names are filtered by */
export type Opened = ReadonlyMap<string, string>;

/** how many of a kind are shown: beside what's selected and inside it, and beside what holds it */
const NEAR = 10, ASIDE = 3;

export const keyOf = (id: string, part?: string | null) => `${id}#${part ?? ''}`;
/** What a piece is listed among, by what it says of more of them: streets of any size together, and land of any slope. */
const listOf = ({ kind }: TreePiece) => (STREET_KINDS.has(kind) ? 'streets' : MORE[kind] ?? kind);
const MORE: Record<string, string> = {
  flat: 'regions', slope: 'regions', hills: 'regions', pond: 'ponds', district: 'districts', superblock: 'superblocks', subdistrict: 'sub-districts', block: 'blocks', lot: 'lots', building: 'buildings',
  story: 'floors', wall: 'walls', 'window-bay': 'windows', 'door-bay': 'doors', 'plain-bay': 'blank walls', part: 'blocks and junctions',
};
const collator = new Intl.Collator('en', { numeric: true });

/** What's inside a building, for the tree. */
export const buildingPieces = (id: string, parts: Part[]): TreePiece[] =>
  parts.map(p => ({ key: keyOf(id, p.path), id, part: p.path, label: p.label, kind: p.node.rule, inner: buildingPieces(id, p.children) }));

/** What's inside a street: its blocks with their sides, and its junctions, in order along each road it's made of. */
export function streetPieces({ blocks, junctions }: StreetParts): TreePiece[] {
  const roads = [...new Set([...blocks, ...junctions].map(p => p.road))], t = (p: BlockPart | Met) => ('sides' in p ? (p.from + p.to) / 2 : p.t);
  const piece = (p: BlockPart['sides'][number] | BlockPart | Met): TreePiece => ({
    key: keyOf(p.home.id, p.path), id: p.home.id, part: p.path, label: p.label, kind: 'part', at: centroid([[p.ground]]),
    ...('sides' in p ? { inner: p.sides.map(piece) } : {}),
  });
  return [...blocks, ...junctions].sort((p, q) => roads.indexOf(p.road) - roads.indexOf(q.road) || t(p) - t(q)).map(piece);
}

/** Where users have set something: on which pieces, and on which something inside has it. */
export function setBy(doc: Pick<CityDoc, 'tree' | 'overrides' | 'parameters'>): (p: TreePiece) => 'here' | 'inside' | undefined {
  const here = new Set<string>(Object.keys(doc.parameters).length ? [keyOf(doc.tree.id)] : []), inside = new Set<string>();
  for (const o of doc.overrides) {
    const n = pieceUnder(doc.tree, o);
    if (!n) continue;
    here.add(keyOf(n.id, o.piece));
    for (let p = o.piece; p; ) { p = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : undefined; inside.add(keyOf(n.id, p)); }
    for (const a of ancestry(doc.tree, n.id).slice(0, -1)) inside.add(keyOf(a.id));
  }
  return p => (here.has(p.key) ? 'here' : inside.has(p.key) ? 'inside' : undefined);
}

/** `inside`: what's in the building or street selected; `part`: the one of those selected; `near`: where it was clicked. Only what the
 *  stage shown has made is in it. */
export function treeRows({ tree, names, stages, stage, selected, part, inside, near, user, opened }: {
  tree: RegionNode; names: PieceNames; stages: Stage[]; stage: number; selected: string; part: string | null; inside: TreePiece[]; near: Point2 | null;
  user(p: TreePiece): PieceRow['user']; opened: Opened;
}): TreeRow[] {
  const way = ancestry(tree, selected), last = way.at(-1)!, end = keyOf(last.id, part), out: TreeRow[] = [];
  const shown = (n: RegionNode) => stages.findIndex(s => s.id === n.stage) <= stage;
  const pieceOf = (n: RegionNode, label: string): TreePiece => ({ key: keyOf(n.id), id: n.id, label, kind: n.kind, at: centroid(n.geometry.footprint) });
  const within = (n: RegionNode): TreePiece[] => {
    if (n === last && inside.length) return inside;
    const steps = names.within(n.id);
    return n.children.map((c, i) => ({ c, label: steps[i] })).filter(x => shown(x.c)).map(x => pieceOf(x.c, x.label)).sort((a, b) => collator.compare(a.label, b.label));
  };
  const holds = (p: TreePiece): boolean => p.key === end || !!p.inner?.some(holds);

  const list = (from: string, pieces: TreePiece[], depth: number) => {
    const lists = [...new Set(pieces.map(listOf))].sort((a, b) => Number(a === 'streets') - Number(b === 'streets'));
    const on = pieces.find(p => (p.part ? holds(p) : way.some(n => n.id === p.id))), aside = on !== undefined && on.key !== end;
    for (const of of lists) {
      const all = pieces.filter(p => listOf(p) === of), key = `${from}|${of}`, open = opened.has(key), words = (opened.get(key) ?? '').toLowerCase().split(/\s+/).filter(Boolean);
      const most = aside ? ASIDE : NEAR, long = all.length > most + 1;
      const some = !long ? all : open ? all.filter(p => p === on || words.every(w => p.label.toLowerCase().includes(w))) : nearest(all, on ?? null, near, most);
      if (long && open) out.push({ filter: key, of, depth });
      for (const p of some) {
        out.push({ piece: p, depth, ...(p.key === end ? { on: 'selected' as const } : p === on ? { on: 'way' as const } : {}), ...(user(p) ? { user: user(p) } : {}) });
        if (p === on) enter(p, depth + 1);
      }
      if (long) out.push({ list: key, of, depth, hidden: all.length - some.length, open });
    }
  };
  const enter = (p: TreePiece, depth: number) => {
    const inner = p.part ? p.inner ?? [] : within(way.find(n => n.id === p.id)!);
    if (inner.length) list(p.key, inner, depth);
  };

  const top = pieceOf(tree, names.of(tree.id));
  out.push({ piece: top, depth: 0, on: top.key === end ? 'selected' : 'way', ...(user(top) ? { user: user(top) } : {}) });
  enter(top, 1);
  return out;
}

/** Those nearest to one of them, or to a point, still in their order. */
function nearest(all: TreePiece[], on: TreePiece | null, near: Point2 | null, most: number): TreePiece[] {
  const inList = on && all.includes(on) ? on : null, from = inList?.at ?? near, k = inList ? all.indexOf(inList) : 0;
  const off = (p: TreePiece, i: number) => (p === inList ? -1 : from && p.at ? Math.hypot(p.at[0] - from[0], p.at[1] - from[1]) : Math.abs(i - k));
  const kept = new Set(all.map((p, i) => ({ p, d: off(p, i) })).sort((a, b) => a.d - b.d).slice(0, most + (inList ? 1 : 0)).map(x => x.p));
  return all.filter(p => kept.has(p));
}
