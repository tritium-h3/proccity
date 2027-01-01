// What the tour's finders look over: the city's buildings, places, streets and land, gathered once from the tree.

import type { Point2, RegionNode } from '../doc/types.js';
import { area, centroid } from '../grammar/polygon.js';
import type { PieceNames } from '../naming/nameOf.js';
import type { GroundAt } from '../scene/controls/maths.js';
import { blocksOf, type Blocks } from '../stages/streets/links.js';

/** What a piece is in. */
export interface In { district?: RegionNode; subdistrict?: RegionNode; block?: RegionNode; lot?: RegionNode }
export interface Standing extends In { node: RegionNode; at: Point2; high: number; stories?: number; lot: RegionNode }
export interface Place extends In { node: RegionNode; at: Point2; use: string; ha: number; name?: string }
export interface City {
  tree: RegionNode; names: PieceNames; ground: GroundAt;
  /** main buildings, the tallest first */
  buildings: Standing[];
  /** lots with a use of their own: parks, schools, fields */
  places: Place[];
  districts: RegionNode[]; bridges: RegionNode[];
  /** rivers, ponds and the sea */
  waters: RegionNode[];
  /** (worked out when asked for) */
  readonly streets: Blocks;
}

const LAND = new Set(['flat', 'slope', 'hills']), WATER = new Set(['sea', 'river', 'pond']);
const STORIES = ['stack.shop-stories', 'stack.office-stories', 'stack.home-stories', 'body.stories'];

export function factsOf(tree: RegionNode, names: PieceNames, ground: GroundAt): City {
  const out: City = { tree, names, ground, buildings: [], places: [], districts: [], bridges: [], waters: [], get streets() { return blocksOf(tree); } };
  const visit = (n: RegionNode, within: In) => {
    if (WATER.has(n.kind)) out.waters.push(n);
    if (n.kind === 'bridge') out.bridges.push(n);
    if (n.kind === 'district') { out.districts.push(n); within = { district: n }; }
    if (n.kind === 'subdistrict') within = { ...within, subdistrict: n };
    if (n.kind === 'block') within = { ...within, block: n };
    if (n.kind === 'lot') {
      within = { ...within, lot: n };
      const use = n.attrs['lot.use'];
      if (typeof use === 'string') out.places.push({ ...within, node: n, at: centroid(n.geometry.footprint), use, ha: area(n.geometry.footprint) / 1e4, ...(typeof n.attrs.placeName === 'string' ? { name: n.attrs.placeName } : {}) });
    }
    if (n.kind === 'building' && within.lot && n.attrs.role !== 'garage') {
      const made = within.lot.data?.layout ?? {}, stories = STORIES.reduce((t, k) => t + Number(made[k] ?? 0), 0);
      out.buildings.push({ ...within, lot: within.lot, node: n, at: centroid(n.geometry.footprint), high: Number(n.attrs.height ?? 6), ...(stories ? { stories } : {}) });
    }
    n.children.forEach(c => visit(c, within));
  };
  visit(tree, {});
  out.buildings.sort((a, b) => b.high - a.high || (a.node.id < b.node.id ? -1 : 1));
  return out;
}
export const isLand = (n: RegionNode) => LAND.has(n.kind);

/** A district's name, and what kind it is in words: `low-urban` is `a low urban district`. */
export const nameOf = (c: City, n: RegionNode) => c.names.of(n.id);
const TYPE: Record<string, string> = { countryside: 'countryside', rural: 'rural land', suburban: 'a suburb', 'town-core': 'the core of a town', 'town-business': 'a town’s business district', 'low-urban': 'a low urban district', urban: 'an urban district', financial: 'the financial district' };
export const typeOf = (c: City, d: RegionNode) => {
  const type = String(d.attrs['district.type']), several = c.districts.filter(x => x.attrs['district.type'] === type).length > 1;
  return type === 'financial' && several ? 'a financial district' : TYPE[type] ?? type;
};
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
/** The tallest, the second-tallest, and so on, as far as it's worth saying. */
export const NTH = ['', 'second-', 'third-', 'fourth-', 'fifth-'];
