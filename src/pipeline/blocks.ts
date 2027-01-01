// The city's blocks, each made by the stages' rules for a block (2026-12-28-own-rules-design.md) from what it's handed: its
// shape, sides and ground, and what's declared on the way down to it and in it. A block keeps a digest of that
// (`data.handed`), so one handed the same again is left as it is. It must come out as making everything again would
// (`anyEdit.ts`).

import { ancestry, attachTo, near, walk } from '../doc/tree.js';
import type { CityDoc, OutlineSide, Override, Point2, RegionData, RegionNode, StageReport } from '../doc/types.js';
import { checkPartition } from '../grammar/partition.js';
import { containsPoint } from '../grammar/polygon.js';
import { makeSlab } from '../grammar/slab.js';
import { declarer, type Layer } from '../stages/declared.js';
import { cityKernel } from '../stages/kernel.js';
import { resolveAttr, settingsOf, settled } from '../stages/settings.js';
import type { GaveUp, Stage } from '../stages/types.js';
import { fieldsOf, settingNamed } from '../stages/values.js';
import { refusedIn, resolveOverrides, type DroppedOverride, type Resolution } from './overrides.js';
import { createRng, digest, stageSeed } from './seeds.js';

/** Users' declarations as they land on the pieces stages make. */
export class Landed implements Layer {
  values = new Map<string, Resolution['values'] extends Map<string, infer V> ? V : never>();
  edits = new Map<string, Record<string, { id: string; at: string }>>();
  add(r: Pick<Resolution, 'values' | 'edits'>) {
    for (const [id, v] of r.values) this.values.set(id, { ...this.values.get(id), ...v });
    for (const [id, v] of r.edits) this.edits.set(id, { ...this.edits.get(id), ...v });
  }
}

/** Whether an override is for the blocks' rules: on a block, or on something made in one. */
export function inBlocks(o: Override, stages: Stage[]): boolean {
  const s = stages.find(x => x.id === o.stage);
  return !!s?.block && (!s.run || o.kind === 'block');
}

export function blockUnder(tree: RegionNode, p: Point2): RegionNode | undefined {
  let found: RegionNode | undefined;
  near(tree, p, n => { if (n.kind === 'block' && containsPoint(n.geometry.footprint, p)) found ??= n; });
  return found;
}

/** What a block's rules may know of the pieces above it: these names, and nothing else. */
function namesOf(stages: Stage[]): ReadonlySet<string> {
  return new Set(stages.flatMap(s => (s.block ? [...s.block.reads, ...(s.block.settles ?? []), ...(s.run ? [] : fieldsOf(s).map(f => f.key))] : [])));
}
const only = <T>(names: ReadonlySet<string>, o: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(o).filter(([k]) => names.has(k)));

/** A block's sides, without what only its lots' addresses use (they're given again where that moved): the streets' names and
 *  numbers. Which street is which doesn't matter either, only which sides are on the same one. */
function facing(sides: OutlineSide[]): unknown {
  const roads = [...new Set(sides.map(s => s.road))];
  return sides.map(({ from, to, facing, water, rank, road, street, numbers }) => [from, to, water ? 'water' : facing, rank, road === undefined ? -1 : roads.indexOf(road), !!street && !!numbers]);
}

/** A block to be made, with all that making it takes, as plain data: it may be made in another worker. */
export interface ToMake {
  /** the way down to it, and it */
  top: RegionNode; id: string; handed: string; report: Record<string, StageReport>;
  overrides: Override[]; values: Landed['values']; edits: Landed['edits'];
}
/** Blocks to be made together, each through all of these stages' rules (by index). */
export interface Batch { stages: number[]; all: Omit<Blocks, 'stages'>; blocks: ToMake[]; devChecks: boolean }
export interface Finished { block: RegionNode; dropped: DroppedOverride[]; gaveUp: GaveUp[]; partitionProblems: string[] }

/** Makes a batch: the one way blocks are made, here or in a worker of its own (`makers.ts`). */
export function makeBlocks({ stages: through, all, blocks, devChecks }: Batch, stages: Stage[]): Finished[] {
  const withStages = { ...all, stages };
  return blocks.map(b => {
    const made = Made.of(b, withStages), partitionProblems: string[] = [];
    for (const i of through) {
      const created = made.run(stages[i]);
      if (devChecks) for (const n of created) if (n.children.length) check(n, n.children, partitionProblems);
    }
    made.done();
    return { block: made.block, dropped: made.dropped, gaveUp: made.gaveUp, partitionProblems };
  });
}

/** Whether what a piece was divided into fills it, all the way down. */
export function check(p: RegionNode, ks: RegionNode[], problems: string[]): void {
  for (const problem of checkPartition(p.geometry, ks.map(k => k.geometry)).problems) problems.push(`${p.id}: ${problem}`);
  for (const k of ks) if (k.children.length) check(k, k.children, problems);
}

/** A block being made: with a stand-in for the way down to it, holding only what's declared there. */
export class Made {
  readonly dropped: DroppedOverride[] = [];
  readonly gaveUp: GaveUp[] = [];
  readonly report: Record<string, StageReport>;
  readonly handed: string;
  private readonly top: RegionNode;
  private readonly layer = new Landed();

  private constructor(readonly block: RegionNode, private overrides: Override[], private readonly all: Blocks, { top, handed, report, values, edits }: Pick<ToMake, 'top' | 'report' | 'values' | 'edits'> & { handed?: string }) {
    this.top = top;
    this.layer.add({ values, edits });
    this.handed = handed ?? this.digest();
    this.report = report;
  }

  /** One sent to be made. */
  static of({ id, overrides, ...rest }: ToMake, all: Blocks): Made {
    return new Made(ancestry(rest.top, id).at(-1)!, overrides, all, rest);
  }
  toSend(): ToMake {
    return { top: this.top, id: this.block.id, handed: this.handed, report: this.report, overrides: this.overrides, values: this.layer.values, edits: this.layer.edits };
  }

  /** One in the city's tree, under the pieces above it, to be made from a stage on. */
  static under(above: RegionNode[], block: RegionNode, overrides: Override[], layer: Layer, all: Blocks, from: number): Made {
    const { names } = all, landed = new Landed();
    const down = [...above].reverse().reduce<RegionNode>((child, n) => ({ id: n.id, name: n.name, kind: n.kind, stage: n.stage, geometry: NO_SHAPE, attrs: only(names, n.attrs), children: [child] }), block);
    for (const n of above) {
      const v = layer.values.get(n.id);
      if (v) landed.add({ values: new Map([[n.id, only(names, v)]]), edits: new Map([[n.id, only(names, layer.edits.get(n.id)!)]]) });
    }
    const report = Object.fromEntries(Object.entries(block.data?.report ?? {}).filter(([id]) => all.stages.some((s, i) => s.id === id && i < from)));
    return new Made(block, overrides, all, { top: down, report, values: landed.values, edits: landed.edits });
  }

  private digest(): string {
    const { block, all } = this, { sides, relief, aside } = block.data ?? {}, above = ancestry(this.top, block.id).slice(0, -1);
    const given = Object.entries(declarer(all.parameters, this.layer).on(above)).sort(([a], [b]) => (a < b ? -1 : 1));
    const inside = this.overrides.filter(o => Object.keys(o.settings).some(k => k !== 'name')).sort((a, b) => a.id.localeCompare(b.id));
    return digest(JSON.stringify([all.common, block.geometry.footprint, sides && facing(sides), relief ?? null, aside ?? null, given, inside]));
  }

  /** The pieces a stage before made in it, with what users declared on them. */
  land(stage: Stage): void {
    const made: RegionNode[] = [];
    walk(this.block, n => { if (n.stage === stage.id) made.push(n); });
    this.layer.add(resolveOverrides(stage, made, this.overrides.filter(o => o.stage === stage.id), this.all.stages));
  }

  /** What a stage settled on it before, which it's about to settle again: else it would count as declared. */
  forget(stage: Stage): void {
    const again = new Set(stage.block!.settles ?? []);
    this.block.attrs = Object.fromEntries(Object.entries(this.block.attrs).filter(([k]) => !again.has(k)));
  }

  /** Runs a stage's rule on it. */
  run(stage: Stage): RegionNode[] {
    const { block, top, layer, all } = this, seed = all.seeds[stage.id], mine = this.overrides.filter(o => o.stage === stage.id);
    const kernel = cityKernel({ tree: top, overrides: mine, seed, parameters: all.parameters, layer }), settings = settingsOf([...stage.settings, ...(stage.run ? [] : stage.uses ?? [])], all.parameters, seed), way = ancestry(top, block.id);
    const out = stage.block!.make(block, {
      kernel, settings, rng: createRng(seed),
      attr: name => resolveAttr(way, name, settings, layer.values, v => settled(settingNamed(all.stages, name)!.field, v, seed, block.id)),
    });
    if (out.attrs) block.attrs = out.attrs;
    for (const g of out.gaveUp ?? []) this.gaveUp.push({ ...g, stage: stage.id });
    attachTo(block, out.children ?? new Map());
    for (const [id, data] of out.data ?? []) note(ancestry(block, id).at(-1)!, data, stage.id);
    const created: RegionNode[] = stage.run ? [block] : [];
    for (const id of out.children?.keys() ?? []) for (const c of ancestry(block, id).at(-1)!.children) walk(c, n => { if (n.stage === stage.id) created.push(n); });
    const { refused, fared } = refusedIn(kernel.report(), mine);
    const r = resolveOverrides(stage, created, mine.filter(o => !refused.some(d => d.override === o)), all.stages);
    for (const [id, set] of r.applied) Object.assign(ancestry(block, id).at(-1)!.attrs, set);
    layer.add(r);
    this.dropped.push(...refused, ...r.dropped);
    this.report[stage.id] = { ...(out.counts ? { counts: out.counts } : {}), ...(fared.length ? { fared } : {}) };
    return created;
  }

  done(): void {
    // (one of its own that was dropped isn't there the next time)
    const gone = new Set(this.dropped.map(d => d.override));
    if (gone.size) this.overrides = this.overrides.filter(o => !gone.has(o));
    note(this.block, { handed: gone.size ? this.digest() : this.handed, report: this.report }, 'report');
  }
}
const NO_SHAPE = makeSlab([]);

/** Data attached to a piece, by the stage that made it. */
export function note(n: RegionNode, data: RegionData, stage: string): void {
  n.data = { ...n.data, ...data };
  n.dataStage = { ...n.dataStage, ...Object.fromEntries(Object.keys(data).map(k => [k, stage])) };
}

/** What all blocks are made with. */
export interface Blocks {
  stages: Stage[]; names: ReadonlySet<string>; parameters: CityDoc['parameters'];
  /** each stage's, by its id */
  seeds: Record<string, number>;
  /** the part of the digest that's the same for them all */
  common: string;
}
export function blocksOf(doc: CityDoc, stages: Stage[]): Blocks {
  const names = namesOf(stages), seeds = Object.fromEntries(stages.filter(s => s.block).map(s => [s.id, stageSeed(doc.seed, s.id, doc.stages.find(x => x.id === s.id)?.seedOffset ?? 0)]));
  const common = JSON.stringify(stages.slice(0, doc.generatedThrough + 1).filter(s => s.block).map(s => [s.id, seeds[s.id]]));
  return { stages, names, parameters: only(names, doc.parameters), seeds, common };
}

/** What's known of a block beside those sent to be made: what it was handed, and what it tells. */
export interface Had { handed?: string; fared?: Record<string, StageReport> }
export function hadOf(tree: RegionNode): Record<string, Had> {
  const out: Record<string, Had> = {};
  const visit = (n: RegionNode) => {
    if (n.kind !== 'block') { n.children.forEach(visit); return; }
    const told = Object.entries(n.data?.report ?? {}).flatMap(([id, r]) => (r.fared ? [[id, { fared: r.fared }] as const] : []));
    out[n.id] = { handed: n.data?.handed, ...(told.length ? { fared: Object.fromEntries(told) } : {}) };
  };
  visit(tree);
  return out;
}
