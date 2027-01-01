// Undo/redo over what users decided, and what a change makes again. Trees aren't stored: undo restores the
// snapshot and the editor regenerates from the earliest stage that differs (per-stage seeds make that exact).
// How far the city is made isn't decided, so going through the stages is never undone.

import { first, handsOut, NOTHING, runOf, runOfValue, together, type Run } from '../pipeline/run.js';
import { nameKnown, fieldsOf, settingNamed } from '../stages/values.js';
import type { CityDoc, Override, StageState } from '../doc/types.js';
import type { Declarations, Declared } from '../levels/types.js';
import type { Stage } from '../stages/types.js';

/** What users decided: all that undo takes back. */
export interface Decided {
  seed: number;
  site: CityDoc['site'];
  parameters: Declarations;
  stages: StageState[];
  overrides: Override[];
}
/** That, and how far the city is made: what its tree follows from. */
export interface EditState extends Decided { generatedThrough: number }

export function decidedOf({ seed, site, parameters, stages, overrides }: Decided): Decided {
  return structuredClone({ seed, site, parameters, stages, overrides });
}
export const editStateOf = (doc: EditState): EditState => ({ ...decidedOf(doc), generatedThrough: doc.generatedThrough });

/** What's set on the pieces of later stages (not those of stages the registry doesn't know). */
export function setAfter(s: Pick<Decided, 'overrides'>, stageIndex: number, stages: Stage[]): Override[] {
  const later = new Set(stages.slice(stageIndex + 1).map(st => st.id));
  return s.overrides.filter(o => later.has(o.stage));
}

/** How far the city is made once a → b, looking on at the stage `shown`. A change that reaches the whole city is made only
 *  through there: what comes after waits until it's gone to (and what comes before the change stays). One that
 *  reaches some blocks alone is soon made all the way down. */
export function madeThrough(a: EditState, b: Decided, shown: number, stages: Stage[]): number {
  const made = a.generatedThrough, work = rework(a, { ...b, generatedThrough: made }, stages);
  if (!work || (work.overrides && !handsOut(work.run, stages))) return made;
  return Math.min(made, Math.max(shown, first(work.run)! - 1));
}

export class History {
  private past: Decided[] = [];
  private future: Decided[] = [];
  private now: Decided;
  private lastKey: string | undefined;

  constructor(initial: Decided) {
    this.now = decidedOf(initial);
  }

  get current(): Decided { return decidedOf(this.now); }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  /** Number of undo steps available; identifies 'the edit just made' for toast Undo. */
  get depth(): number { return this.past.length; }

  /** Record `next`. A push with the same coalesceKey as the previous one replaces it. */
  push(next: Decided, coalesceKey?: string): void {
    if (!(coalesceKey !== undefined && coalesceKey === this.lastKey && this.past.length)) this.past.push(this.now);
    this.now = decidedOf(next);
    this.future = [];
    this.lastKey = coalesceKey;
  }

  undo(): Decided | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(this.now);
    this.now = prev;
    this.lastKey = undefined;
    return this.current;
  }

  redo(): Decided | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(this.now);
    this.now = next;
    this.lastKey = undefined;
    return this.current;
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What moving a → b makes again: which rules (none: nothing to do), and on which edits' account when nothing else changed
 *  (null: the whole city's). */
export interface Rework { run: Run; overrides: Override[] | null }
export function rework(a: EditState, b: EditState, stages: Stage[]): Rework | null {
  const run = runBetween(a, b, stages);
  if (first(run) === null) return null;
  const elsewhere = first(runBetween({ ...a, overrides: [] }, { ...b, overrides: [] }, stages)) !== null;
  const had = new Map(a.overrides.map(o => [o.id, o])), has = new Map(b.overrides.map(o => [o.id, o]));
  const changed = [...new Set([...had.keys(), ...has.keys()])].filter(id => !same(had.get(id), has.get(id)));
  return { run, overrides: elsewhere ? null : changed.flatMap(id => [had.get(id) ?? [], has.get(id) ?? []].flat()) };
}

/** The rules that moving a → b touches. */
export function runBetween(a: EditState, b: EditState, stages: Stage[]): Run {
  let run = NOTHING;
  const take = (i: number, name?: string) => { run = together(run, runOf(stages, i, name)); };
  // Stems and Familiarity rename everything from terrain down.
  if (a.seed !== b.seed || a.site.size !== b.site.size || !same(a.site.stems, b.site.stems) || a.site.familiarity !== b.site.familiarity) take(0);
  stages.forEach((stage, i) => {
    const x = a.stages.find(s => s.id === stage.id);
    const y = b.stages.find(s => s.id === stage.id);
    if (!same(x, y)) take(i);
  });
  for (const key of new Set([...Object.keys(a.parameters), ...Object.keys(b.parameters)])) {
    const used = same(a.parameters[key], b.parameters[key]) ? undefined : settingNamed(stages, key);
    if (used) take(used.index, key);
  }
  const byId = (os: Override[]) => new Map(os.map(o => [o.id, o]));
  const ao = byId(a.overrides), bo = byId(b.overrides);
  // A display-only setting (a rename) is shown, never generated from: it regenerates nothing.
  const displayOnly = (o: Override | undefined) => {
    if (!o) return true;
    const schema = stages.find(st => st.id === o.stage)?.overridable?.[o.kind] ?? [];
    return Object.keys(o.settings).every(k => schema.find(f => f.key === k)?.display);
  };
  for (const id of new Set([...ao.keys(), ...bo.keys()])) {
    if (same(ao.get(id), bo.get(id))) continue;
    if (displayOnly(ao.get(id)) && displayOnly(bo.get(id))) continue;
    // A pin regenerates from the stage it's on; a setting's value from the stage that uses it (Block
    // size set on a district regenerates the blocks, not the districts).
    for (const o of [ao.get(id), bo.get(id)]) if (o) for (const key of Object.keys(o.settings)) {
      if (!nameKnown(stages, key)) continue; // nothing reads it
      const named = settingNamed(stages, key);
      // on a building it only reaches the building: the stage that builds it, not the one that lays out its lot
      const last = o.kind === 'building' ? stages.findLastIndex(st => fieldsOf(st).some(f => f.key === key)) : -1;
      const i = last >= 0 ? last : named && !stages.find(st => st.id === o.stage)?.overridable?.[o.kind]?.some(f => f.key === key) ? named.index : stages.findIndex(st => st.id === o.stage);
      if (i >= 0) run = together(run, runOfValue(stages, i, key, o.kind));
    }
  }
  for (let i = Math.min(a.generatedThrough, b.generatedThrough) + 1; i <= Math.max(a.generatedThrough, b.generatedThrough); i++) take(i);
  return run;
}

/** Everything users declared for one name, wherever it was. */
export interface Held { overrides: Override[]; parameter?: Declared }
export const heldOf = (s: Pick<Decided, 'overrides' | 'parameters'>, name: string): Held => ({ overrides: structuredClone(s.overrides.filter(o => name in o.settings)), parameter: s.parameters[name] });

/** Puts one name back as it was held everywhere, and leaves the rest as it is now. */
export function putBack(s: Pick<Decided, 'overrides' | 'parameters'>, name: string, was: Held): void {
  s.overrides = s.overrides.flatMap(o => {
    if (!(name in o.settings)) return [o];
    const { [name]: _, ...settings } = o.settings;
    return Object.keys(settings).length ? [{ ...o, settings }] : [];
  });
  for (const o of was.overrides) {
    const had = s.overrides.find(x => x.id === o.id);
    if (had) had.settings = { ...had.settings, [name]: o.settings[name] };
    else s.overrides.push({ ...o, settings: { [name]: o.settings[name] } });
  }
  if (was.parameter === undefined) delete s.parameters[name]; else s.parameters[name] = was.parameter;
}
