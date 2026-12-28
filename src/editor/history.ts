// Undo/redo over the *editable* state. Trees aren't stored: undo restores the
// snapshot and the editor regenerates from the earliest stage that differs —
// per-stage seeds make that exact.

import { fieldsOf, settingNamed } from '../stages/values.js';
import type { CityDoc, Override, StageState } from '../doc/types.js';
import type { Declarations, Declared } from '../levels/types.js';
import type { Stage } from '../stages/types.js';

export interface EditState {
  seed: number;
  site: CityDoc['site'];
  parameters: Declarations;
  stages: StageState[];
  overrides: Override[];
  generatedThrough: number;
}

export function editStateOf(doc: CityDoc): EditState {
  const { seed, site, parameters, stages, overrides, generatedThrough } = doc;
  return structuredClone({ seed, site, parameters, stages, overrides, generatedThrough });
}

/** "Clear after this": later stages are no longer generated, and their overrides go with them
 *  (the owner: pins survive rerolling or changing a stage, not clearing what came after it).
 *  Overrides of stages the registry doesn't know are left alone. */
export function clearAfter(s: EditState, stageIndex: number, stages: Stage[]): EditState {
  const later = new Set(stages.slice(stageIndex + 1).map(st => st.id));
  return { ...s, generatedThrough: stageIndex, overrides: s.overrides.filter(o => !later.has(o.stage)) };
}

export class History {
  private past: EditState[] = [];
  private future: EditState[] = [];
  private now: EditState;
  private lastKey: string | undefined;

  constructor(initial: EditState) {
    this.now = structuredClone(initial);
  }

  get current(): EditState { return structuredClone(this.now); }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }
  /** Number of undo steps available; identifies 'the edit just made' for toast Undo. */
  get depth(): number { return this.past.length; }

  /** Record `next`. A push with the same coalesceKey as the previous one replaces it. */
  push(next: EditState, coalesceKey?: string): void {
    if (!(coalesceKey !== undefined && coalesceKey === this.lastKey && this.past.length)) this.past.push(this.now);
    this.now = structuredClone(next);
    this.future = [];
    this.lastKey = coalesceKey;
  }

  undo(): EditState | null {
    const prev = this.past.pop();
    if (!prev) return null;
    this.future.push(this.now);
    this.now = prev;
    this.lastKey = undefined;
    return this.current;
  }

  redo(): EditState | null {
    const next = this.future.pop();
    if (!next) return null;
    this.past.push(this.now);
    this.now = next;
    this.lastKey = undefined;
    return this.current;
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** What moving a → b makes again: from which stage, and the overrides that changed when nothing else did
 *  (null: the whole city's). */
export interface Rework { from: number; overrides: Override[] | null }
export function rework(a: EditState, b: EditState, stages: Stage[]): Rework | null {
  const from = regenerateFrom(a, b, stages);
  if (from === null) return null;
  const elsewhere = regenerateFrom({ ...a, overrides: [] }, { ...b, overrides: [] }, stages) !== null;
  const had = new Map(a.overrides.map(o => [o.id, o])), has = new Map(b.overrides.map(o => [o.id, o]));
  const changed = [...new Set([...had.keys(), ...has.keys()])].filter(id => !same(had.get(id), has.get(id)));
  return { from, overrides: elsewhere ? null : changed.flatMap(id => [had.get(id) ?? [], has.get(id) ?? []].flat()) };
}

/** Stage index to regenerate from when moving a → b; null = nothing to do. */
export function regenerateFrom(a: EditState, b: EditState, stages: Stage[]): number | null {
  const candidates: number[] = [];
  // Stems and Familiarity rename everything from terrain down.
  if (a.seed !== b.seed || a.site.size !== b.site.size || !same(a.site.stems, b.site.stems) || a.site.familiarity !== b.site.familiarity) candidates.push(0);
  stages.forEach((stage, i) => {
    const x = a.stages.find(s => s.id === stage.id);
    const y = b.stages.find(s => s.id === stage.id);
    if (!same(x, y)) candidates.push(i);
  });
  for (const key of new Set([...Object.keys(a.parameters), ...Object.keys(b.parameters)])) {
    const used = same(a.parameters[key], b.parameters[key]) ? undefined : settingNamed(stages, key);
    if (used) candidates.push(used.index);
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
      const named = settingNamed(stages, key);
      // on a building it only reaches the building: the stage that builds it, not the one that lays out its lot
      const last = o.kind === 'building' ? stages.findLastIndex(st => fieldsOf(st).some(f => f.key === key)) : -1;
      const i = last >= 0 ? last : named && !stages.find(st => st.id === o.stage)?.overridable?.[o.kind]?.some(f => f.key === key) ? named.index : stages.findIndex(st => st.id === o.stage);
      if (i >= 0) candidates.push(i);
    }
  }
  if (a.generatedThrough !== b.generatedThrough) candidates.push(Math.min(a.generatedThrough, b.generatedThrough) + 1);
  return candidates.length ? Math.min(...candidates) : null;
}

/** The stage to regenerate from, given a still-unapplied earlier request (`pending`).
 *  A superseded request never reached the tree, so its stages must be rebuilt too. */
export function combineFrom(pending: number | null, from: number | null): number | null {
  if (pending === null) return from;
  if (from === null) return pending;
  return Math.min(pending, from);
}

/** Everything users declared for one name, wherever it was. */
export interface Held { overrides: Override[]; parameter?: Declared }
export const heldOf = (s: Pick<EditState, 'overrides' | 'parameters'>, name: string): Held => ({ overrides: structuredClone(s.overrides.filter(o => name in o.settings)), parameter: s.parameters[name] });

/** Puts one name back as it was held everywhere, and leaves the rest as it is now. */
export function putBack(s: Pick<EditState, 'overrides' | 'parameters'>, name: string, was: Held): void {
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
