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

/** The deepest piece at a point (where several overlap, the first). */
export function deepestAt(root: RegionNode, p: Point2): RegionNode | undefined {
  let at: RegionNode | undefined;
  for (let n: RegionNode | undefined = root; n; n = n.children.find(c => containsPoint(c.geometry.footprint, p))) at = n;
  return at === root ? undefined : at;
}

export function leaves(root: RegionNode): RegionNode[] {
  const out: RegionNode[] = [];
  walk(root, n => { if (n.children.length === 0) out.push(n); });
  return out;
}

/** Deep copy with every node created by one of `stageIds` removed, along with any
 *  data those stages attached to surviving nodes. */
export function pruneStages(root: RegionNode, stageIds: Set<string>): RegionNode {
  const copy: RegionNode = {
    ...structuredClone({ ...root, children: [] }),
    children: root.children.filter(c => !stageIds.has(c.stage)).map(c => pruneStages(c, stageIds)),
  };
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

/** Deep copy with `children` appended under their parents (keyed by parent id). */
export function attachChildren(root: RegionNode, children: Map<string, RegionNode[]>): RegionNode {
  const copy = structuredClone(root);
  for (const [parentId, kids] of children) {
    const parent = findById(copy, parentId);
    if (!parent) throw new Error(`unknown parent ${parentId}`);
    parent.children.push(...structuredClone(kids));
  }
  return copy;
}
