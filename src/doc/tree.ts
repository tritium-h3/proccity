import { containsPoint } from '../grammar/polygon.js';
import type { Point2, RegionData, RegionNode } from './types.js';

export function childId(parentId: string, name: string): string {
  return `${parentId}/${name}`;
}

export function walk(root: RegionNode, fn: (n: RegionNode) => void): void {
  fn(root);
  for (const c of root.children) walk(c, fn);
}

export function findById(root: RegionNode, id: string): RegionNode | undefined {
  return ancestry(root, id).at(-1);
}

/** Nodes from the root down to `id`, inclusive; [] when not found. */
export function ancestry(root: RegionNode, id: string): RegionNode[] {
  // ids are paths, so only one child can lead there (compared from the end, where siblings differ)
  const leads = (n: RegionNode) => (id.length === n.id.length || id.charCodeAt(n.id.length) === 47) && id.startsWith(n.id);
  const path: RegionNode[] = [];
  for (let n: RegionNode | undefined = leads(root) ? root : undefined; n; n = n.children.find(leads)) {
    path.push(n);
    if (n.id.length === id.length) return path;
  }
  return [];
}

/** Looks up the attribute `key` that pieces of `kind` hold, for any piece within one, by its id (ids are
 *  paths): a block's district type is stored once, on its district. */
export function heldBy(root: RegionNode, kind: string, key: string): (id: string) => unknown {
  const at = new Map<string, unknown>();
  const visit = (n: RegionNode) => { if (n.kind === kind) at.set(n.id, n.attrs[key]); else n.children.forEach(visit); };
  visit(root);
  return id => {
    for (let i = id.length; i > 0; i = id.lastIndexOf('/', i - 1)) { const k = id.slice(0, i); if (at.has(k)) return at.get(k); }
    return undefined;
  };
}

/** The pieces at a point, from below the root down (where several overlap, the first). */
export function pathAt(root: RegionNode, p: Point2): RegionNode[] {
  const path: RegionNode[] = [];
  for (let n = root.children.find(c => containsPoint(c.geometry.footprint, p)); n; n = n.children.find(c => containsPoint(c.geometry.footprint, p))) path.push(n);
  return path;
}

export function leaves(root: RegionNode): RegionNode[] {
  const out: RegionNode[] = [];
  walk(root, n => { if (n.children.length === 0) out.push(n); });
  return out;
}

/** A node that may be annotated and given children without touching the one it's from. What it was made
 *  with (its geometry, each piece of its data) is shared: nothing changes those once made. */
const copied = (n: RegionNode, children: RegionNode[]): RegionNode =>
  ({ ...n, attrs: { ...n.attrs }, ...(n.data ? { data: { ...n.data } } : {}), ...(n.dataStage ? { dataStage: { ...n.dataStage } } : {}), children });

/** A copy with every node created by one of `stageIds` removed, along with any
 *  data those stages attached to surviving nodes. */
export function pruneStages(root: RegionNode, stageIds: Set<string>): RegionNode {
  const copy = copied(root, root.children.filter(c => !stageIds.has(c.stage)).map(c => pruneStages(c, stageIds)));
  if (copy.data && copy.dataStage) {
    for (const key of Object.keys(copy.dataStage) as (keyof RegionData)[]) {
      if (stageIds.has(copy.dataStage[key]!)) {
        delete copy.data[key];
        delete copy.dataStage[key];
      }
    }
    if (Object.keys(copy.data).length === 0) delete copy.data;
    if (Object.keys(copy.dataStage).length === 0) delete copy.dataStage;
  }
  return copy;
}

/** Appends `children` under their parents (keyed by parent id), in place. */
export function attachTo(root: RegionNode, children: Map<string, RegionNode[]>): RegionNode {
  for (const [parentId, kids] of children) {
    const parent = findById(root, parentId);
    if (!parent) throw new Error(`unknown parent ${parentId}`);
    parent.children.push(...kids);
  }
  return root;
}

/** Deep copy with `children` appended under their parents (keyed by parent id). */
export const attachChildren = (root: RegionNode, children: Map<string, RegionNode[]>): RegionNode => attachTo(structuredClone(root), structuredClone(children));

/** Whether one of two pieces is the other or lies inside it (ids are paths). */
export const related = (a: string, b: string): boolean => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);

/** The tree with some of its pieces replaced (each by the one of its id). Only the pieces on the way down
 *  to them are new: everything else is the very same object, so what's unchanged can be told at a glance. */
export function graft(root: RegionNode, pieces: RegionNode[]): RegionNode {
  if (!pieces.length) return root;
  const own = pieces.find(p => p.id === root.id);
  if (own) return own;
  const left = new Set(pieces);
  const children = root.children.map(c => {
    const mine = [...left].filter(p => p.id === c.id || p.id.startsWith(`${c.id}/`));
    mine.forEach(p => left.delete(p));
    return graft(c, mine);
  });
  if (left.size) throw new Error(`no piece ${[...left][0].id} to replace`);
  return { ...root, children };
}

/** (what a block was made from says nothing about how it is) */
const sameData = (a: RegionData | undefined, b: RegionData | undefined) => a === b
  || (Object.keys({ ...a, ...b }) as (keyof RegionData)[]).every(k => k === 'made' || a?.[k] === b?.[k]);

/** The pieces that differ between a tree and one grafted from it: the highest whose own contents changed. */
export function changedPieces(a: RegionNode, b: RegionNode): { before: RegionNode; after: RegionNode }[] {
  if (a === b) return [];
  const same = a.id === b.id && a.geometry === b.geometry && a.attrs === b.attrs && sameData(a.data, b.data) && a.children.length === b.children.length && a.children.every((c, i) => c.id === b.children[i].id);
  return same ? a.children.flatMap((c, i) => changedPieces(c, b.children[i])) : [{ before: a, after: b }];
}

/** Every piece with a point in it or within a meter of its box, from the root down: the few worth testing
 *  closely, without going through the whole tree. */
export function near(root: RegionNode, [x, z]: Point2, fn: (n: RegionNode) => void): void {
  fn(root);
  for (const c of root.children) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const poly of c.geometry.footprint) for (const [px, pz] of poly[0] ?? []) { if (px < x0) x0 = px; if (px > x1) x1 = px; if (pz < z0) z0 = pz; if (pz > z1) z1 = pz; }
    if (x >= x0 - 1 && x <= x1 + 1 && z >= z0 - 1 && z <= z1 + 1) near(c, [x, z], fn);
  }
}
