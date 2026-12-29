// The pipeline: prune everything from `fromStage` on, then run stages
// fromStage … generatedThrough in order, resolving each stage's overrides as
// it goes. Pure; runs in the worker. A generator so the worker can yield
// between stages and abandon superseded work.

import { createSite } from '../doc/create.js';
import { ancestry, attachTo, findById, leaves, pruneStages, related, walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import type { Declarations } from '../levels/types.js';
import { containsPoint } from '../grammar/polygon.js';
import { checkPartition } from '../grammar/partition.js';
import { resolveAttr, settingsOf, settled } from '../stages/settings.js';
import type { Stage, StageInput, StageOutput } from '../stages/types.js';
import { blockUnder, digestsOf, firstLocal, madeFrom, restored } from './keep.js';
import { localTo } from './within.js';
import { settingNamed } from '../stages/values.js';
import { PARAMETER } from '../stages/declared.js';
import { showDeclared } from '../levels/decide.js';
import { cityKernel, type Fared } from '../stages/kernel.js';
import { resolveOverrides, type DroppedOverride } from './overrides.js';
import { createRng, stageSeed } from './seeds.js';
import { namingRng, siteNaming } from '../naming/site.js';

export interface GenerateRequest {
  doc: CityDoc; fromStage: number; stages: Stage[]; devChecks?: boolean;
  /** the pieces (ids) an edit is on, when it reaches nothing outside them: only what's in them is made
   *  again, from a tree cut down to them (`within.ts`) */
  within?: string[];
  /** the digests of the blocks there already (`keep.ts`): those that would be made from the same again are left out */
  had?: Record<string, string>;
}
export interface GenerateResult {
  tree: RegionNode; overrides: Override[]; /** less what held nowhere */ parameters: Declarations; dropped: DroppedOverride[]; partitionProblems: string[];
  /** made again within an edit's pieces: `tree` holds only these and the way down to them */
  redone?: RegionNode[];
  /** the blocks (ids) left as they are: `tree` holds nothing in them */
  kept?: string[];
}

export function* generateIter(req: GenerateRequest): Generator<{ stageIndex: number }, GenerateResult> {
  const { doc, stages, devChecks = false, within, had } = req;
  const from = Math.max(req.fromStage, 0);
  // A stage that isn't local keeps the pieces it made, and only settles them again.
  const settles = within && !stages[from].local ? stages[from].settles : undefined;
  let tree = req.fromStage <= 0
    ? createSite(doc.site.size)
    : pruneStages(doc.tree, new Set(stages.slice(settles ? from + 1 : from).map(s => s.id)));

  // The blocks or lots to make again, whole.
  const redone: RegionNode[] = [];
  if (within) walk(tree, n => { if (n.kind === localTo(stages[from]) && within.some(id => related(id, n.id))) redone.push(n); });
  // (what's settled again isn't yet: left on the piece, it would count as declared there)
  if (settles) for (const n of redone) n.attrs = Object.fromEntries(Object.entries(n.attrs).filter(([k]) => !settles.names.includes(k)));
  const inside = (id: string) => [...within!, ...redone.map(n => n.id)].some(p => id === p || id.startsWith(`${p}/`));
  const here = (o: Override) => redone.some(n => containsPoint(n.geometry.footprint, o.anchor));

  const stageIndex = new Map(stages.map((s, i) => [s.id, i]));
  // Overrides for stages we won't run stay as they are; processed stages replace theirs.
  let overrides = doc.overrides.filter(o => {
    const i = stageIndex.get(o.stage);
    return i === undefined || i < from || i > doc.generatedThrough || (within && !here(o));
  });
  // Each block's digest, once its stages are run from; and the blocks that come to the one they had.
  const first = firstLocal(stages), marks = !within && from >= 0 && first >= 0 && !stages[from]?.overlay ? Math.max(from, first) : -1, kept = new Set<string>();
  const under = (o: Override) => { if (!kept.size) return false; const b = blockUnder(tree, o.anchor); return !!b && kept.has(b.id); };
  const dropped: DroppedOverride[] = [], fared: Fared[] = [];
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
    if (within && stages[i].overlay) continue; // it reads nothing of theirs
    yield { stageIndex: i };
    const stage = stages[i];
    const state = doc.stages.find(s => s.id === stage.id);
    const current = tree;
    const seed = stageSeed(doc.seed, stage.id, state?.seedOffset ?? 0);
    const settings = settingsOf([...stage.settings, ...(stage.uses ?? [])], doc.parameters, seed);
    const mine = doc.overrides.filter(o => o.stage === stage.id);
    const kernel = cityKernel({ tree: current, overrides: mine, seed, parameters: doc.parameters, layer });
    if (i === marks) for (const [id, made] of madeFrom(current, doc, stages, kernel)) {
      const block = findById(tree, id)!;
      block.data = { ...block.data, made };
      block.dataStage = { ...block.dataStage, made: stages[first - 1].id };
      if (from <= first && had?.[id] === made) kept.add(id);
    }
    const some = kept.size > 0 && !!stage.local;
    const input: StageInput = {
      tree: current,
      leaves: within ? redone.flatMap(leaves) : some ? leaves(current).filter(n => !kept.has(n.id)) : leaves(current),
      settings,
      rng: createRng(seed),
      seed,
      kernel,
      attr: (node, key) => resolveAttr(ancestry(current, node.id), key, settings, layer.values, v => settled(fieldNamed(key), v, seed, node.id)),
      overridesForStage: mine,
      naming: { ...siteNaming(doc), rng: namingRng(doc.seed, stage.id, state?.seedOffset ?? 0) },
    };
    const again = settles && i === from;
    if (again) for (const n of redone) n.attrs = settles.run(n, input, ancestry(current, n.id).at(-2)!);
    const out: StageOutput = again ? { children: new Map() } : stage.run(input);
    tree = attachTo(tree, out.children);
    for (const [nodeId, data] of out.data ?? []) {
      if ((within || some) && nodeId === tree.id) continue; // the city's stats stay the last whole run's
      const node = findById(tree, nodeId);
      if (!node) throw new Error(`stage ${stage.id} annotated unknown region ${nodeId}`);
      node.data = { ...node.data, ...data };
      node.dataStage = { ...node.dataStage };
      for (const key of Object.keys(data) as (keyof typeof data)[]) node.dataStage[key] = stage.id;
    }

    const created: RegionNode[] = again ? [...redone] : [];
    for (const parentId of out.children.keys()) {
      for (const child of findById(tree, parentId)!.children) walk(child, n => { if (n.stage === stage.id) created.push(n); });
    }
    // The kernel's report: a user's value the very piece it's on can't take is dropped at once; how the
    // others fared is added up over the stages that use them.
    const byId = new Map(doc.overrides.map(o => [o.id, o]));
    const refused = new Set<string>();
    for (const f of kernel.report()) {
      const o = byId.get(f.override);
      if (f.own && f.missed && o) { refused.add(o.id); dropped.push({ override: o, reason: 'invalid-setting', detail: `${f.name}: ${showDeclared(f.value)}${f.why ? ` ${f.why}` : ''}` }); }
      else if (!f.own) fared.push(f);
    }
    const res = resolveOverrides(stage, created, doc.overrides.filter(o => !refused.has(o.id) && (!within || o.stage !== stage.id || here(o)) && !(some && o.stage === stage.id && under(o))), stages);
    if (some) overrides = [...overrides, ...doc.overrides.filter(o => o.stage === stage.id && under(o))];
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

  // A value that some pieces couldn't take stays, and the user is told where; one that held nowhere goes.
  let parameters = doc.parameters;
  const removed: string[] = [];
  const seen = new Set<string>();
  // Made again in part: how a value declared on something larger fares elsewhere isn't known, so only
  // those wholly inside are judged.
  const judged = new Set<string>();
  if (within) for (const [id, made] of layer.edits) if (inside(id.split('#')[0])) for (const e of Object.values(made)) judged.add(e.id);
  // (nor is it where some of what it holds for was left as it is)
  const partly = new Set<string>();
  if (kept.size) for (const [id, made] of layer.edits) if ([...kept].some(k => k.startsWith(`${id}/`) || k === id)) for (const e of Object.values(made)) partly.add(e.id);
  for (const f of fared) {
    const key = `${f.override}|${f.name}`;
    if (seen.has(key) || (within && !judged.has(f.override)) || partly.has(f.override) || (kept.size && f.override.startsWith(PARAMETER))) continue;
    seen.add(key);
    const all = fared.filter(x => `${x.override}|${x.name}` === key);
    if (!all.some(x => x.missed)) continue;
    // told by the kind of piece it reached most of (a row's style: its buildings, not its blocks)
    const most = all.reduce((a, x) => (x.held + x.missed > a.held + a.missed ? x : a));
    const nowhere = all.every(x => !x.held), worst = most.missed ? most : all.find(x => x.missed)!;
    const o = overrides.find(x => x.id === f.override)
      ?? (f.override === PARAMETER + f.name ? { id: f.override, stage: 'site', kind: 'city', anchor: [0, 0] as [number, number], settings: { [f.name]: f.value }, createdAt: '' } : undefined);
    if (!o) continue;
    dropped.push({ override: { ...o, settings: { [f.name]: f.value } }, reason: nowhere ? 'nowhere' : 'not-held', detail: `${nowhere ? '' : `on ${worst.missed} of ${worst.held + worst.missed} ${worst.kind}s`}${worst.why ? `${nowhere ? '' : ' '}${worst.why}` : ''}`,
      missed: worst.missed, of: worst.held + worst.missed, piece: worst.kind, ...(worst.places ? { places: worst.places } : {}) });
    if (!nowhere) continue;
    removed.push(f.name);
    const less = (d: Declarations) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== f.name));
    if (o.kind === 'city') parameters = less(parameters);
    else overrides = overrides.flatMap(x => { if (x.id !== o.id) return [x]; const settings = less(x.settings); return Object.keys(settings).length ? [{ ...x, settings }] : []; });
  }
  const made = { tree, overrides, parameters, dropped, partitionProblems, ...(within ? { redone } : {}), ...(kept.size ? { kept: [...kept] } : {}) };
  // One that went may have moved something on its way out (a height stretched for the stories it asked for): what it
  // reached is made once more without it.
  return removed.length ? yield* without(made, removed, req) : made;
}

function* without(made: GenerateResult, names: string[], req: GenerateRequest): Generator<{ stageIndex: number }, GenerateResult> {
  const { doc, stages, within } = req, from = Math.max(req.fromStage, Math.min(...names.map(n => settingNamed(stages, n)!.index)), 0);
  // (what was kept isn't in the tree: it stays kept)
  const again = yield* generateIter({ ...req, doc: { ...doc, tree: made.tree, overrides: made.overrides, parameters: made.parameters }, fromStage: from, ...(within ? {} : { had: { ...digestsOf(made.tree), ...req.had } }) });
  const was = new Set(made.kept), kept = (again.kept ?? []).filter(id => was.has(id));
  const tree = again.kept ? restored(again.tree, made.tree, again.kept.filter(id => !was.has(id)), stages) : again.tree;
  const told = new Set(again.dropped.map(d => `${d.override.id}|${Object.keys(d.override.settings).join()}`));
  return {
    ...again, tree, dropped: [...made.dropped.filter(d => !told.has(`${d.override.id}|${Object.keys(d.override.settings).join()}`)), ...again.dropped],
    ...(within ? { redone: made.redone!.map(n => findById(tree, n.id)!) } : {}), kept: kept.length ? kept : undefined,
  };
}

export function generate(req: GenerateRequest): GenerateResult {
  const it = generateIter(req);
  for (;;) {
    const step = it.next();
    if (step.done) return step.value;
  }
}
