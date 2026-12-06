// A template's parameters as a tree. A choice's alternatives are rules of the grammar, each with
// parameters of its own (which may hold further choices): any depth, any number of alternatives.
// A description holds the parameters its choices make active, and only those. Weights are for
// whoever draws (the bench's variants, later the buildings stage): templates never draw. Pure.

import type { Settings, SettingValue } from '../doc/types.js';
import type { SettingField } from '../stages/types.js';

export interface Alternative {
  /** the rule it chooses */
  value: string;
  label: string;
  /** how likely a draw picks it, relative to its siblings (default 1) */
  weight?: number;
  params?: Param[];
}
type Choice = Extract<SettingField, { type: 'choice' }>;
export type ChoiceParam = Omit<Choice, 'options'> & { options: Alternative[] };
export type Param = Exclude<SettingField, { type: 'choice' }> | ChoiceParam;

/** The fields in force for these values (a choice's own default where it has none), in order:
 *  each choice followed by its chosen alternative's. */
export function activeParams(schema: Param[], values: Settings): Param[] {
  const out: Param[] = [];
  const walk = (ps: Param[]) => {
    for (const f of ps) {
      out.push(f);
      if (f.type === 'choice') {
        const v = values[f.key];
        walk((f.options.find(o => o.value === v) ?? f.options.find(o => o.value === f.default))?.params ?? []);
      }
    }
  };
  walk(schema);
  return out;
}

/** Every field in the tree, active or not. */
export function allParams(schema: Param[]): Param[] {
  return schema.flatMap(f => [f, ...(f.type === 'choice' ? f.options.flatMap(o => allParams(o.params ?? [])) : [])]);
}

/** The choice an alternative's parameter hangs under, with the alternative: for showing which
 *  rule reads a parameter. */
export function owner(schema: Param[], key: string): { choice: ChoiceParam; alternative: Alternative } | null {
  for (const f of schema) if (f.type === 'choice') for (const o of f.options) {
    if ((o.params ?? []).some(p => p.key === key)) return { choice: f, alternative: o };
    const deeper = owner(o.params ?? [], key);
    if (deeper) return deeper;
  }
  return null;
}

const valid = (f: Param, v: SettingValue | undefined): boolean => {
  if (v === undefined) return false;
  switch (f.type) {
    case 'number': return typeof v === 'number' && Number.isFinite(v) && v >= f.min && v <= f.max;
    case 'choice': return f.options.some(o => o.value === v);
    case 'boolean': return typeof v === 'boolean';
    case 'text': return typeof v === 'string';
  }
};

/** The active parameters, keeping each valid value given and defaulting the rest. What a change
 *  of choice goes through: the new alternative's parameters appear, the old one's go. */
export function normalize(schema: Param[], values: Settings): Settings {
  const out: Settings = {};
  const walk = (ps: Param[]) => {
    for (const f of ps) {
      out[f.key] = valid(f, values[f.key]) ? values[f.key] : f.default;
      if (f.type === 'choice') walk(f.options.find(o => o.value === out[f.key])?.params ?? []);
    }
  };
  walk(schema);
  return out;
}

export const defaultParams = (schema: Param[]): Settings => normalize(schema, {});

/** Why these parameters don't fit the schema, or null. A description gives every active
 *  parameter (defaults can change, and a saved thing must not change with them) and no other. */
export function checkParams(schema: Param[], params: unknown): string | null {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return 'parameters must be an object';
  const p = params as Record<string, SettingValue>;
  const known = new Set(allParams(schema).map(f => f.key)), active = activeParams(schema, p);
  const unknown = Object.keys(p).find(k => !known.has(k));
  if (unknown !== undefined) return `unknown parameter ${JSON.stringify(unknown)}`;
  const idle = Object.keys(p).find(k => !active.some(f => f.key === k));
  if (idle !== undefined) return `parameter ${idle} doesn't apply with these choices`;
  for (const f of active) {
    const v = p[f.key];
    if (v === undefined) return `missing parameter ${f.key}`;
    if (valid(f, v)) continue;
    switch (f.type) {
      case 'number': return typeof v === 'number' && Number.isFinite(v) ? `${f.key} is ${v}, outside ${f.min}–${f.max}` : `${f.key} must be a number`;
      case 'choice': return `${f.key} can't be ${JSON.stringify(v)}`;
      case 'boolean': return `${f.key} must be true or false`;
      case 'text': return `${f.key} must be text`;
    }
  }
  return null;
}

/** A random value for a field: a number on its steps, a choice by its weights. */
function drawOne(f: Param, rng: () => number): SettingValue {
  switch (f.type) {
    case 'number': return Number((f.min + f.step * Math.floor(rng() * (Math.round((f.max - f.min) / f.step) + 1))).toFixed(6));
    case 'choice': {
      const total = f.options.reduce((t, o) => t + (o.weight ?? 1), 0);
      let r = rng() * total;
      for (const o of f.options) { r -= o.weight ?? 1; if (r < 0) return o.value; }
      return f.options.at(-1)!.value;
    }
    case 'boolean': return rng() < 0.5;
    case 'text': return f.default;
  }
}

/** Random parameters: all of them, or only `keys` and what hangs under them (the rest kept from
 *  `base`). */
export function drawParams(schema: Param[], rng: () => number, base: Settings = {}, keys?: Set<string>): Settings {
  const out: Settings = {};
  const walk = (ps: Param[], drawing: boolean) => {
    for (const f of ps) {
      const here = drawing || !keys || keys.has(f.key);
      out[f.key] = here ? drawOne(f, rng) : valid(f, base[f.key]) ? base[f.key] : f.default;
      if (f.type === 'choice') walk(f.options.find(o => o.value === out[f.key])?.params ?? [], here && !!keys);
    }
  };
  walk(schema, !keys);
  return out;
}
