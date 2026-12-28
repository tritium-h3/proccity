// Keeping what an edit leaves the same (2026-12-28; the owner: an edit should change as little as it can, and
// be correct). An edit to what the city is cut from (a density, a block size, a district's type) runs those
// stages again over the whole site: they're quick, and what they make next to an edit may really change. Lots,
// layouts and buildings take most of the time, and each block's are made only from what's gathered here. So a
// block keeps a digest of it (`data.made`), and one that would be made from the same again is kept as it is.
// It must come out as making everything again would (`keep.test.ts`).

import { ancestry, graft, near, walk } from '../doc/tree.js';
import type { CityDoc, Override, Point2, RegionData, RegionNode } from '../doc/types.js';
import { bounds, centroid, containsPoint } from '../grammar/polygon.js';
import { addressing, around } from '../stages/lots/address.js';
import { rankedRoads } from '../stages/lots/rank.js';
import type { CityKernel, Stage } from '../stages/types.js';
import { fieldsOf } from '../stages/values.js';
import { digest, stageSeed } from './seeds.js';

/** The first of the stages that make a block alone, all the way to the last. */
export const firstLocal = (stages: Stage[]): number => stages.findIndex((s, i) => s.local === 'block' && stages.slice(i).every(x => x.local || x.overlay));

/** Roads and ground as far as this from a block may matter to its lots, m. */
const REACH = 50, CELL = 200;

/** What each block's lots, layouts and buildings are made from, as a digest by block. */
export function madeFrom(tree: RegionNode, doc: CityDoc, stages: Stage[], kernel: CityKernel): Map<string, string> {
  const first = firstLocal(stages), local = stages.slice(first).filter(s => s.local);
  const names = new Set(['district.type', 'subdistrict.step', 'block.zone', ...local.flatMap(s => fieldsOf(s).map(f => f.key))]);
  const common = JSON.stringify([doc.generatedThrough, local.map(s => stageSeed(doc.seed, s.id, doc.stages.find(x => x.id === s.id)?.seedOffset ?? 0))]);

  // The roads by where they run, in the order they're looked up in.
  const { lines, rankOf } = rankedRoads(tree.data, around(tree).arterialHalf);
  type Stretch = { i: number; text: string; key: string; rank: number; box: [number, number, number, number] };
  const cells = new Map<string, Stretch[]>();
  let i = 0;
  for (const r of lines) for (let k = 0; k + 1 < r.points.length; k++) {
    const [a, b] = [r.points[k], r.points[k + 1]], g = r.half + REACH;
    const box: Stretch['box'] = [Math.min(a[0], b[0]) - g, Math.min(a[1], b[1]) - g, Math.max(a[0], b[0]) + g, Math.max(a[1], b[1]) + g];
    const s: Stretch = { i: i++, text: `${a}|${b}|${r.half}`, key: `${r.category}|${r.id}|${r.name ?? ''}`, rank: rankOf(r), box };
    for (let x = Math.floor(box[0] / CELL); x <= Math.floor(box[2] / CELL); x++) for (let z = Math.floor(box[1] / CELL); z <= Math.floor(box[3] / CELL); z++) {
      const c = `${x},${z}`, l = cells.get(c);
      if (l) l.push(s); else cells.set(c, [s]);
    }
  }
  // The ground, which buildings' plinths are read from (as far off as `heightRaster` fills a gap from).
  const facets: { box: [number, number, number, number]; text: string; level?: number }[] = [];
  walk(tree, n => {
    const g = n.stage === 'terrain' ? n.data?.ground : undefined;
    for (const t of g?.triangles ?? []) {
      const p = t.map(k => g!.points[k]), xs = p.map(q => q[0]), zs = p.map(q => q[1]);
      facets.push({ box: [Math.min(...xs) - REACH, Math.min(...zs) - REACH, Math.max(...xs) + REACH, Math.max(...zs) + REACH], text: p.join('|'), ...(p.every(q => q[2] === p[0][2]) ? { level: p[0][2] } : {}) });
    }
  });
  const over = (box: [number, number, number, number], b: ReturnType<typeof bounds>) => box[0] <= b.maxX && box[2] >= b.minX && box[1] <= b.maxZ && box[3] >= b.minZ;
  const inside = new Map<string, Override[]>();
  for (const o of doc.overrides) {
    if (stages.findIndex(s => s.id === o.stage) < first || Object.keys(o.settings).every(k => k === 'name')) continue;
    const at = blockUnder(tree, o.anchor);
    if (at) inside.set(at.id, [...(inside.get(at.id) ?? []), o]);
  }

  const out = new Map<string, string>();
  walk(tree, n => {
    if (n.kind !== 'block') return;
    const b = bounds(n.geometry.footprint), close = new Set<Stretch>();
    for (let x = Math.floor(b.minX / CELL); x <= Math.floor(b.maxX / CELL); x++) for (let z = Math.floor(b.minZ / CELL); z <= Math.floor(b.maxZ / CELL); z++)
      for (const s of cells.get(`${x},${z}`) ?? []) if (over(s.box, b)) close.add(s);
    const roads = [...close].sort((p, q) => p.i - q.i), ranked = [...new Set([...roads].sort((p, q) => q.rank - p.rank).map(s => s.key))];
    // level ground is the same to a building at any height
    const under = facets.filter(f => over(f.box, b)), ground = under.every(f => f.level !== undefined && f.level === under[0].level) ? 'level' : under.map(f => f.text);
    const given = Object.entries(kernel.declaredOn(n)).filter(([name]) => names.has(name)).sort(([p], [q]) => (p < q ? -1 : 1));
    out.set(n.id, digest(common + JSON.stringify([n.geometry.footprint, n.attrs, ground, given, inside.get(n.id) ?? [], ranked, roads.map(s => [ranked.indexOf(s.key), s.text])])));
  });
  return out;
}

export function blockUnder(tree: RegionNode, p: Point2): RegionNode | undefined {
  let found: RegionNode | undefined;
  near(tree, p, n => { if (n.kind === 'block' && containsPoint(n.geometry.footprint, p)) found ??= n; });
  return found;
}

/** The digests of a city's blocks, for the worker to compare with. */
export function digestsOf(tree: RegionNode): Record<string, string> {
  const out: Record<string, string> = {};
  const visit = (n: RegionNode) => { if (n.kind === 'block') { if (n.data?.made) out[n.id] = n.data.made; } else n.children.forEach(visit); };
  visit(tree);
  return out;
}

/** A city made again but for some blocks (`kept`, by id), with those put back from the one before: the very same
 *  objects, but for a lot's number where the numbering has moved. `tree` is new, and is changed in place. */
export function restored(tree: RegionNode, before: RegionNode, kept: string[], stages: Stage[]): RegionNode {
  const keep = new Set(kept), had = new Map<string, RegionNode>();
  const gather = (n: RegionNode) => { if (n.kind === 'block') { if (keep.has(n.id)) had.set(n.id, n); } else n.children.forEach(gather); };
  gather(before);
  const put = (n: RegionNode) => { if (n.kind !== 'block') { n.children = n.children.map(c => had.get(c.id) ?? c); n.children.forEach(put); } };
  put(tree);
  // the numbers those stages report stay the last whole run's
  const local = new Set(stages.filter(s => s.local).map(s => s.id));
  for (const [key, by] of Object.entries(before.dataStage ?? {}) as [keyof RegionData, string][])
    if (local.has(by) && tree.data?.[key] === undefined) { tree.data = { ...tree.data, [key]: before.data![key] }; tree.dataStage = { ...tree.dataStage, [key]: by }; }
  return numbered(tree);
}

/** Every lot's address again, as the lots stage gives them all: a number depends on the whole of its road, and on
 *  the numbers taken before it. Blocks where one moves are copied; the rest stay the very same. */
function numbered(tree: RegionNode): RegionNode {
  const routes = new Map<string, string>(), blocks: RegionNode[] = [], moved: RegionNode[] = [];
  for (const r of [...(tree.data?.roads ?? []), ...(tree.data?.streets ?? [])]) if (r.name) routes.set(r.name, r.route ?? r.id);
  const visit = (n: RegionNode) => { if (n.kind === 'block') blocks.push(n); else n.children.forEach(visit); };
  visit(tree);
  const addressOf = addressing(tree.data, around(tree));
  for (const n of blocks.sort((a, b) => a.id.localeCompare(b.id))) {
    let any = false;
    const children = n.children.map(l => {
      const was = l.kind === 'lot' ? l.attrs.address : undefined;
      if (typeof was !== 'string') return l;
      const address = addressOf(routes.get(was.slice(was.indexOf(' ') + 1))!, centroid(l.geometry.footprint))!;
      if (address === was) return l;
      any = true;
      return { ...l, attrs: { ...l.attrs, address } };
    });
    if (any) moved.push({ ...n, children });
  }
  return graft(tree, moved);
}

/** A city with some of its pieces made again (`redone`) put in. The blocks they're in are no longer said to be made
 *  from what they were, and where lots were cut again the city's are numbered again. */
export function mended(tree: RegionNode, redone: RegionNode[], from: Stage): RegionNode {
  const next = editedIn(graft(tree, redone), redone.map(n => n.id));
  return from.id === 'lots' || !from.local ? numbered(next) : next;
}

/** A tree with the blocks round some pieces no longer said to be made from what they were: they've been edited since. */
function editedIn(tree: RegionNode, pieces: string[]): RegionNode {
  const blocks = new Set(pieces.flatMap(id => ancestry(tree, id).find(n => n.kind === 'block' && n.data?.made)?.id ?? []));
  if (!blocks.size) return tree;
  const visit = (n: RegionNode): RegionNode => {
    if (blocks.has(n.id)) { const { made: _, ...data } = n.data!, { made: __, ...dataStage } = n.dataStage!; return { ...n, data, dataStage }; }
    return [...blocks].some(id => id.startsWith(`${n.id}/`)) ? { ...n, children: n.children.map(visit) } : n;
  };
  return visit(tree);
}
