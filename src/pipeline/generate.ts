// The pipeline: takes away what's to be made again, then runs the stages' rules in order, the site's over the whole
// site and the blocks' on each block handed something else than before (`blocks.ts`), settling users' declarations
// as pieces are made. Pure; runs in the worker. A generator, so the worker can yield between stages and abandon
// superseded work, and can have the blocks made by others at once (`makers.ts`): it yields them as plain data and is handed
// them back made.

import { createSite } from '../doc/create.js';
import { ancestry, attachTo, findById, leaves, pruneStages, walk } from '../doc/tree.js';
import type { CityDoc, Override, RegionNode, StageReport } from '../doc/types.js';
import type { Declarations } from '../levels/types.js';
import { resolveAttr, settingsOf, settled } from '../stages/settings.js';
import { renumbered } from '../stages/lots/address.js';
import type { Counted, GaveUp, Stage, StageInput } from '../stages/types.js';
import { settingNamed } from '../stages/values.js';
import { PARAMETER } from '../stages/declared.js';
import { cityKernel } from '../stages/kernel.js';
import { blocksOf, blockUnder, check, hadOf, inBlocks, Landed, Made, makeBlocks, note, type Batch, type Finished, type Had } from './blocks.js';
import { refusedIn, resolveOverrides, type DroppedOverride } from './overrides.js';
import { missedOf, summed, toldKey } from './reports.js';
import { handsOut, runFrom, runOfValue, runsBlock, runsSite, together, NOTHING, type Run } from './run.js';
import { createRng, digest, stageSeed } from './seeds.js';
import { namingRng, siteNaming } from '../naming/site.js';

export interface GenerateRequest {
  doc: CityDoc; stages: Stage[]; devChecks?: boolean;
  /** every rule of this stage and the ones after it, or `run` */
  fromStage?: number;
  run?: Run;
  /** what's known of the city's blocks as they were, by id: those handed the same again are left out */
  had?: Record<string, Had>;
  /** the same of its sub-districts, with what was made of each */
  before?: Before;
  /** the tree holds only the blocks an edit reaches, and the way down to them */
  part?: boolean;
  /** how many pieces each value was known to miss: only more is told */
  told?: Record<string, number>;
}
export interface GenerateResult {
  tree: RegionNode; overrides: Override[]; /** less what held nowhere */ parameters: Declarations; dropped: DroppedOverride[]; partitionProblems: string[];
  /** the blocks (ids) made; and those handed the same as before, which the tree holds nothing in */
  made: string[]; kept: string[];
  /** what couldn't be made of what it was handed, in the blocks made */
  gaveUp: GaveUp[];
}

/** Sub-districts as they were, by id: the digest of what each was handed, and what was made of it. */
export type Before = Record<string, { handed: string; made: Counted }>;
export function beforeOf(tree: RegionNode, run: Run, stages: Stage[]): Before {
  const out: Before = {}, rule = stages.find((s, i) => s.subdistrict && runsSite(run, stages, i))?.subdistrict;
  if (rule) for (const [id, made] of rule.made(tree)) { const handed = findById(tree, id)!.data?.handed; if (handed) out[id] = { handed, made }; }
  return out;
}

/** What's about to run: a stage's rule for the site, or its and the next ones' for blocks, which are to be handed back made, in order. */
export interface Step { stageIndex: number; batch?: Batch }
type Steps = Generator<Step, GenerateResult, Finished[] | undefined>;

export function* generateIter(req: GenerateRequest): Steps {
  const { doc, stages, devChecks = false, part = false, told = {} } = req, run = req.run ?? runFrom(stages, Math.max(req.fromStage ?? 0, 0));
  const through = Math.min(doc.generatedThrough, stages.length - 1), had = req.had ?? {}, whole = handsOut(run, stages);
  const again = new Set(stages.filter((s, i) => (whole ? i >= run.site! : s.run ? runsSite(run, stages, i) : runsBlock(run, stages, i))).map(s => s.id));
  const tree = run.site !== null && run.site <= 0 ? createSite(doc.site.size) : pruneStages(doc.tree, again);
  const dropped: DroppedOverride[] = [], partitionProblems: string[] = [], layer = new Landed();
  const seedOf = (s: Stage) => stageSeed(doc.seed, s.id, doc.stages.find(x => x.id === s.id)?.seedOffset ?? 0);
  // What each stage tells of the site; of those not run, what it told before.
  const report: Record<string, StageReport> = Object.fromEntries(Object.entries(tree.data?.report ?? {}).filter(([id]) => stages.some((s, i) => s.id === id && !runsSite(run, stages, i))));

  // Values users set on pieces (Block size on one district), by piece id: landed afresh on every run, first on the
  // pieces earlier stages left, then on each stage's as it makes them. (Those in blocks land there: `blocks.ts`.)
  const forIt = (s: Stage) => doc.overrides.filter(o => o.stage === s.id && !inBlocks(o, stages));
  const settle = (i: number) => {
    const made: RegionNode[] = [];
    walk(tree, n => { if (n.stage === stages[i].id) made.push(n); });
    layer.add(resolveOverrides(stages[i], made, forIt(stages[i]), stages));
  };
  for (let i = 0; i <= through; i++) if (stages[i].run && !runsSite(run, stages, i)) settle(i);

  let blocks: Finished[] | undefined;
  const made: string[] = [], kept: string[] = [];
  for (let i = 0; i <= through; i++) {
    const stage = stages[i], site = runsSite(run, stages, i), each = runsBlock(run, stages, i);
    if (site) {
      yield { stageIndex: i };
      const seed = seedOf(stage);
      const mine = forIt(stage), settings = settingsOf([...stage.settings, ...(stage.uses ?? [])], doc.parameters, seed);
      const kernel = cityKernel({ tree, overrides: mine, seed, parameters: doc.parameters, layer });
      const input: StageInput = {
        tree, leaves: leaves(tree), settings, rng: createRng(seed), seed, kernel,
        attr: (node, key) => resolveAttr(ancestry(tree, node.id), key, settings, layer.values, v => settled(settingNamed(stages, key)!.field, v, seed, node.id)),
        overridesForStage: mine,
        naming: { ...siteNaming(doc), rng: namingRng(doc.seed, stage.id, doc.stages.find(s => s.id === stage.id)?.seedOffset ?? 0) },
      };
      const digests = new Map<string, string>();
      if (stage.subdistrict) {
        const parts = input.parts = new Map<string, { handed: unknown; made: Counted }>();
        for (const [id, handed] of stage.subdistrict.hand(input)) {
          const now = digest(JSON.stringify(handed)), was = req.before?.[id];
          digests.set(id, now);
          parts.set(id, { handed, made: was?.handed === now ? was.made : stage.subdistrict.make(handed) });
        }
      }
      const out = stage.run!(input);
      for (const [id, { made }] of input.parts ?? []) note(findById(tree, id)!, { handed: digests.get(id)!, report: { [stage.id]: { counts: made.counts } } }, stage.id);
      attachTo(tree, out.children);
      for (const [id, data] of out.data ?? []) {
        const node = findById(tree, id);
        if (!node) throw new Error(`stage ${stage.id} annotated unknown region ${id}`);
        note(node, data, stage.id);
      }
      const created: RegionNode[] = [];
      for (const id of out.children.keys()) for (const child of findById(tree, id)!.children) walk(child, n => { if (n.stage === stage.id) created.push(n); });
      const { refused, fared } = refusedIn(kernel.report(), mine), res = resolveOverrides(stage, created, mine.filter(o => !refused.some(d => d.override === o)), stages);
      for (const [id, set] of res.applied) Object.assign(findById(tree, id)!.attrs, set);
      layer.add(res);
      dropped.push(...refused, ...res.dropped);
      report[stage.id] = { ...(out.counts ? { counts: out.counts } : {}), ...(fared.length ? { fared } : {}) };
      if (devChecks) for (const [id, kids] of out.children) check(findById(tree, id)!, kids, partitionProblems);
    }
    if (each) {
      // Every stage's rule for a block up to the next for the site: each block goes through them all at once.
      const these = [i];
      while (i < through && !runsSite(run, stages, i + 1) && runsBlock(run, stages, i + 1)) these.push(++i);
      if (blocks) throw new Error(`stage ${stage.id} has a rule for blocks after the site's rules took them up`);
      const batch = toMake(these);
      blocks = (yield { stageIndex: i, batch })!;
      putIn(blocks);
    }
  }
  // (a city taken back to before a stage keeps nothing of it in its blocks)
  if (!blocks && (run.block !== null || whole)) putIn(blocks = makeBlocks(toMake([]), stages));
  for (const b of blocks ?? []) { dropped.push(...b.dropped); partitionProblems.push(...b.partitionProblems); }
  tree.data = { ...tree.data, report };

  /** The blocks handed something else than before, with what the stages before made in them. */
  function toMake(these: number[]): Batch {
    const all = blocksOf(doc, stages), from = whole ? 0 : run.block!, inside = new Map<string, Override[]>();
    for (const o of doc.overrides) if (inBlocks(o, stages) && stages.findIndex(s => s.id === o.stage) <= through) {
      const at = blockUnder(tree, o.anchor);
      if (at) inside.set(at.id, [...(inside.get(at.id) ?? []), o]);
      else if (!part && stages.findIndex(s => s.id === o.stage) >= from) dropped.push(...resolveOverrides(stages.find(s => s.id === o.stage)!, beside(o), [o], stages).dropped);
    }
    const out: Made[] = [];
    const visit = (n: RegionNode, above: RegionNode[]) => {
      if (n.kind !== 'block') { for (const c of n.children) visit(c, [...above, n]); return; }
      const b = Made.under(above, n, inside.get(n.id) ?? [], layer, all, from);
      if (had[n.id]?.handed === b.handed) { kept.push(n.id); n.children = []; return; }
      made.push(n.id);
      for (const [i, s] of stages.entries()) if (s.block) { if (i < from) b.land(s); else b.forget(s); }
      out.push(b);
    };
    visit(tree, []);
    const { stages: _, ...plain } = all;
    return { stages: these, all: plain, devChecks, blocks: out.map(b => b.toSend()).sort((a, b) => (a.id < b.id ? -1 : 1)) };
  }
  /** Blocks made elsewhere, in the place of what was sent. */
  function putIn(finished: Finished[]): void {
    const by = new Map(finished.map(f => [f.block.id, f.block]));
    const put = (n: RegionNode) => { n.children = n.children.map(c => by.get(c.id) ?? c); for (const c of n.children) if (c.kind !== 'block') put(c); };
    put(tree);
  }
  /** what a stage made where an override misses the blocks, to tell what's there now */
  function beside(o: Override): RegionNode[] {
    const out: RegionNode[] = [];
    walk(tree, n => { if (n.stage === o.stage && n.kind !== 'block') out.push(n); });
    return out;
  }

  // How users' values fared over the whole city: on the pieces made just now and those left as they were. One that
  // some pieces couldn't take stays, and the user is told where; one that held nowhere goes.
  const gone = new Set(dropped.map(d => d.override.id)), now = new Map((blocks ?? []).map(b => [b.block.id, b.block.data!.report!]));
  let overrides = doc.overrides.filter(o => !gone.has(o.id)), parameters = doc.parameters;
  const there = new Set<string>(kept), removed: { name: string; kind: string }[] = [];
  if (part || !whole) for (const id of Object.keys(had)) there.add(id);
  const missed = missedOf(summed([report, ...now.values(), ...[...there].flatMap(id => (now.has(id) || !had[id]?.fared ? [] : [had[id].fared!]))]));
  for (const m of missed) {
    const o = overrides.find(x => x.id === m.override)
      ?? (m.override === PARAMETER + m.name && m.name in parameters ? { id: m.override, stage: 'site', kind: 'city', anchor: [0, 0] as [number, number], settings: { [m.name]: m.value }, createdAt: '' } : undefined);
    if (!o || !(m.name in o.settings) || (!m.nowhere && m.missed <= (told[toldKey(m)] ?? 0))) continue;
    dropped.push({ override: { ...o, settings: { [m.name]: m.value } }, reason: m.nowhere ? 'nowhere' : 'not-held', detail: `${m.nowhere ? '' : `on ${m.missed} of ${m.of} ${m.kind}s`}${m.why ? `${m.nowhere ? '' : ' '}${m.why}` : ''}`,
      missed: m.missed, of: m.of, piece: m.kind, ...(m.places ? { places: m.places } : {}) });
    if (!m.nowhere) continue;
    removed.push({ name: m.name, kind: o.kind });
    const less = (d: Declarations) => Object.fromEntries(Object.entries(d).filter(([k]) => k !== m.name));
    if (o.kind === 'city') parameters = less(parameters);
    else overrides = overrides.flatMap(x => { if (x.id !== o.id) return [x]; const settings = less(x.settings); return Object.keys(settings).length ? [{ ...x, settings }] : []; });
  }
  const result: GenerateResult = { tree, overrides, parameters, dropped, partitionProblems, made, kept, gaveUp: (blocks ?? []).flatMap(b => b.gaveUp) };
  // One that went may have moved something on its way out (a height stretched for the stories it asked for): what it
  // reached is made once more without it.
  return removed.length ? yield* without(result, removed, req) : result;
}

function* without(was: GenerateResult, removed: { name: string; kind: string }[], req: GenerateRequest): Steps {
  const { doc, stages } = req, run = removed.map(({ name, kind }) => runOfValue(stages, settingNamed(stages, name)!.index, name, kind)).reduce(together, NOTHING);
  // (nothing is in the blocks that were kept: one this reaches after all is made from the start)
  if (run.block !== null && was.kept.length) run.block = stages.findIndex(s => s.block);
  const now = hadOf(was.tree), had = { ...(req.part ? req.had : {}), ...now, ...Object.fromEntries(was.kept.map(id => [id, req.had![id]])) };
  const again = yield* generateIter({ ...req, run, had, before: beforeOf(was.tree, run, stages), doc: { ...doc, tree: was.tree, overrides: was.overrides, parameters: was.parameters } });
  const key = (d: DroppedOverride) => `${d.override.id}|${Object.keys(d.override.settings).join()}`, told = new Set(again.dropped.map(key));
  const anew = new Set(again.made), inMade = (g: GaveUp) => { for (let id = g.piece; id; id = id.slice(0, Math.max(0, id.lastIndexOf('/')))) if (anew.has(id)) return true; return false; };
  const result = { ...again, gaveUp: [...was.gaveUp.filter(g => !inMade(g)), ...again.gaveUp], dropped: [...was.dropped.filter(d => !told.has(key(d))), ...again.dropped], partitionProblems: [...was.partitionProblems, ...again.partitionProblems] };
  if (run.block === null && !handsOut(run, stages)) return { ...result, made: was.made, kept: was.kept };
  const before = new Map<string, RegionNode>(), first = new Set(was.made);
  walk(was.tree, n => { if (n.kind === 'block' && first.has(n.id)) before.set(n.id, n); });
  const same = again.kept.filter(id => first.has(id)), put = (n: RegionNode) => { if (n.kind === 'block') return; n.children = n.children.map(c => (same.includes(c.id) ? renumbered(before.get(c.id)!, c) : c)); n.children.forEach(put); };
  if (same.length) put(result.tree);
  return { ...result, made: [...again.made, ...same], kept: again.kept.filter(id => !first.has(id)) };
}

export function generate(req: GenerateRequest): GenerateResult {
  const it = generateIter(req);
  let step = it.next();
  while (!step.done) step = it.next(step.value.batch && makeBlocks(step.value.batch, req.stages));
  return step.value;
}
