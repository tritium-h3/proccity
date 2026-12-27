// The pipeline: prune everything from `fromStage` on, then run stages
// fromStage … generatedThrough in order, resolving each stage's overrides as
// it goes. Pure; runs in the worker. A generator so the worker can yield
// between stages and abandon superseded work.

import { createSite } from '../doc/create.js';
import { ancestry, attachChildren, findById, leaves, pruneStages, walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import type { Declarations } from '../levels/types.js';
import { checkPartition } from '../grammar/partition.js';
import { resolveAttr, settingsOf, settled } from '../stages/settings.js';
import type { Stage } from '../stages/types.js';
import { settingNamed } from '../stages/values.js';
import { cityKernel } from '../stages/kernel.js';
import { resolveOverrides, type DroppedOverride } from './overrides.js';
import { createRng, stageSeed } from './seeds.js';
import { namingRng, siteNaming } from '../naming/site.js';

export interface GenerateRequest { doc: CityDoc; fromStage: number; stages: Stage[]; devChecks?: boolean }
export interface GenerateResult {
  tree: RegionNode; overrides: Override[]; dropped: DroppedOverride[]; partitionProblems: string[];
}

export function* generateIter(req: GenerateRequest): Generator<{ stageIndex: number }, GenerateResult> {
  const { doc, stages, devChecks = false } = req;
  const from = Math.max(req.fromStage, 0);
  let tree = req.fromStage <= 0
    ? createSite(doc.site.size)
    : pruneStages(doc.tree, new Set(stages.slice(from).map(s => s.id)));

  const stageIndex = new Map(stages.map((s, i) => [s.id, i]));
  // Overrides for stages we won't run stay as they are; processed stages replace theirs.
  let overrides = doc.overrides.filter(o => {
    const i = stageIndex.get(o.stage);
    return i === undefined || i < from || i > doc.generatedThrough;
  });
  const dropped: DroppedOverride[] = [];
  const partitionProblems: string[] = [];
  // Values users set on pieces (Block size on one district), by piece id: landed afresh on every run,
  // first on the pieces earlier stages left, then on each stage's as it makes them.
  const layer = { values: new Map<string, Declarations>(), edits: new Map<string, Record<string, { id: string; at: string }>>() };
  const land = (r: typeof layer) => {
    for (const [id, v] of r.values) layer.values.set(id, { ...layer.values.get(id), ...v });
    for (const [id, v] of r.edits) layer.edits.set(id, { ...layer.edits.get(id), ...v });
  };
  const fieldNamed = (key: string) => settingNamed(stages, key)!.field;
  const madeBy = (stageId: string) => { const out: RegionNode[] = []; walk(tree, n => { if (n.stage === stageId) out.push(n); }); return out; };
  for (let i = 0; i < from && i <= doc.generatedThrough && i < stages.length; i++) land(resolveOverrides(stages[i], madeBy(stages[i].id), doc.overrides, stages));

  for (let i = from; i <= doc.generatedThrough && i < stages.length; i++) {
    yield { stageIndex: i };
    const stage = stages[i];
    const state = doc.stages.find(s => s.id === stage.id);
    const current = tree;
    const seed = stageSeed(doc.seed, stage.id, state?.seedOffset ?? 0);
    const settings = settingsOf(stage.settings, doc.parameters, seed);
    const mine = doc.overrides.filter(o => o.stage === stage.id);
    const kernel = cityKernel({ tree: current, overrides: mine, seed, parameters: doc.parameters, layer });
    const out = stage.run({
      tree: current,
      leaves: leaves(current),
      settings,
      rng: createRng(seed),
      seed,
      kernel,
      attr: (node, key) => resolveAttr(ancestry(current, node.id), key, settings, layer.values, v => settled(fieldNamed(key), v, seed, node.id)),
      overridesForStage: mine,
      naming: { ...siteNaming(doc), rng: namingRng(doc.seed, stage.id, state?.seedOffset ?? 0) },
    });
    tree = attachChildren(tree, out.children);
    for (const [nodeId, data] of out.data ?? []) {
      const node = findById(tree, nodeId);
      if (!node) throw new Error(`stage ${stage.id} annotated unknown region ${nodeId}`);
      node.data = { ...node.data, ...structuredClone(data) };
      node.dataStage = { ...node.dataStage };
      for (const key of Object.keys(data) as (keyof typeof data)[]) node.dataStage[key] = stage.id;
    }

    const created: RegionNode[] = [];
    for (const parentId of out.children.keys()) {
      for (const child of findById(tree, parentId)!.children) walk(child, n => { if (n.stage === stage.id) created.push(n); });
    }
    // The kernel's report: a user's value on a piece that it couldn't take is dropped; one set above
    // that some pieces below couldn't take stays, and the user is told.
    const byId = new Map(doc.overrides.map(o => [o.id, o]));
    const refused = new Set<string>();
    for (const f of kernel.report()) {
      const o = byId.get(f.override);
      if (!o || !f.missed) continue;
      if (f.own) { refused.add(o.id); dropped.push({ override: o, reason: 'invalid-setting', detail: `${f.name}: ${f.value}${f.why ? ` ${f.why}` : ''}` }); }
      else dropped.push({ override: o, reason: 'not-held', detail: `on ${f.missed} of ${f.held + f.missed} ${f.kind}s${f.why ? ` ${f.why}` : ''}` });
    }
    const res = resolveOverrides(stage, created, doc.overrides.filter(o => !refused.has(o.id)), stages);
    for (const [nodeId, settingsApplied] of res.applied) Object.assign(findById(tree, nodeId)!.attrs, settingsApplied);
    land(res);
    overrides = [...overrides, ...res.kept.filter(o => o.stage === stage.id)];
    dropped.push(...res.dropped);

    if (devChecks) {
      for (const [parentId, kids] of out.children) {
        const parent = findById(tree, parentId)!;
        const check = (p: RegionNode, ks: RegionNode[]) => {
          for (const problem of checkPartition(p.geometry, ks.map(k => k.geometry)).problems) partitionProblems.push(`${p.id}: ${problem}`);
          for (const k of ks) if (k.children.length) check(k, k.children);
        };
        check(parent, kids);
      }
    }
  }

  return { tree, overrides, dropped, partitionProblems };
}

export function generate(req: GenerateRequest): GenerateResult {
  const it = generateIter(req);
  for (;;) {
    const step = it.next();
    if (step.done) return step.value;
  }
}
