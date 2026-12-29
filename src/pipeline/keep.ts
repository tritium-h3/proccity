// Keeping what an edit leaves the same (2026-12-28; the owner: an edit should change as little as it can, and
// be correct). An edit to what the city is cut from (a density, a block size, a district's type) runs those
// stages again over the whole site: they're quick, and what they make next to an edit may really change. Lots,
// layouts and buildings take most of the time, and each block's are made only from what's gathered here. So a
// block keeps a digest of it (`data.made`), and one that would be made from the same again is kept as it is.
// It must come out as making everything again would (`keep.test.ts`).

import { ancestry, graft, near, walk } from '../doc/tree.js';
import type { CityDoc, Override, Point2, RegionData, RegionNode } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import { readdressed } from '../stages/lots/address.js';
import type { CityKernel, Stage } from '../stages/types.js';
import { fieldsOf } from '../stages/values.js';
import { digest, stageSeed } from './seeds.js';

/** The first of the stages that make a block alone, all the way to the last. */
export const firstLocal = (stages: Stage[]): number => stages.findIndex((s, i) => s.local === 'block' && stages.slice(i).every(x => x.local || x.overlay));

/** What each block's lots, layouts and buildings are made from, as a digest by block. */
export function madeFrom(tree: RegionNode, doc: CityDoc, stages: Stage[], kernel: CityKernel): Map<string, string> {
  const first = firstLocal(stages), local = stages.slice(first).filter(s => s.local);
  const names = new Set(['district.type', 'subdistrict.step', 'block.zone', ...local.flatMap(s => fieldsOf(s).map(f => f.key))]);
  const common = JSON.stringify([doc.generatedThrough, local.map(s => stageSeed(doc.seed, s.id, doc.stages.find(x => x.id === s.id)?.seedOffset ?? 0))]);

  const inside = new Map<string, Override[]>();
  for (const o of doc.overrides) {
    if (stages.findIndex(s => s.id === o.stage) < first || Object.keys(o.settings).every(k => k === 'name')) continue;
    const at = blockUnder(tree, o.anchor);
    if (at) inside.set(at.id, [...(inside.get(at.id) ?? []), o]);
  }

  const out = new Map<string, string>();
  walk(tree, n => {
    if (n.kind !== 'block') return;
    // (its lots' numbers aren't in it: they're given again where the street's have moved)
    const sides = (n.data?.sides ?? []).map(s => ({ ...s, numbers: undefined }));
    const given = Object.entries(kernel.declaredOn(n)).filter(([name]) => names.has(name)).sort(([p], [q]) => (p < q ? -1 : 1));
    out.set(n.id, digest(common + JSON.stringify([n.geometry.footprint, n.attrs, n.data?.relief ?? null, given, inside.get(n.id) ?? [], sides])));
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
 *  objects, but where the street's numbers have moved. `tree` is new, and is changed in place. */
export function restored(tree: RegionNode, before: RegionNode, kept: string[], stages: Stage[]): RegionNode {
  const keep = new Set(kept), had = new Map<string, RegionNode>();
  const gather = (n: RegionNode) => { if (n.kind === 'block') { if (keep.has(n.id)) had.set(n.id, n); } else n.children.forEach(gather); };
  gather(before);
  const back = (c: RegionNode) => { const b = had.get(c.id), sides = c.data?.sides; return !b ? c : !sides || JSON.stringify(sides) === JSON.stringify(b.data?.sides) ? b : readdressed(b, sides); };
  const put = (n: RegionNode) => { if (n.kind !== 'block') { n.children = n.children.map(back); n.children.forEach(put); } };
  put(tree);
  // the numbers those stages report stay the last whole run's
  const local = new Set(stages.filter(s => s.local).map(s => s.id));
  for (const [key, by] of Object.entries(before.dataStage ?? {}) as [keyof RegionData, string][])
    if (local.has(by) && tree.data?.[key] === undefined) { tree.data = { ...tree.data, [key]: before.data![key] }; tree.dataStage = { ...tree.dataStage, [key]: by }; }
  return tree;
}

/** A city with some of its pieces made again (`redone`) put in. The blocks they're in are no longer said to be made
 *  from what they were. */
export function mended(tree: RegionNode, redone: RegionNode[]): RegionNode {
  return editedIn(graft(tree, redone), redone.map(n => n.id));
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
