import type { RegionNode, SettingValue, Settings } from '../doc/types.js';
import type { Entry } from '../levels/types.js';
import type { SettingsSchema } from './types.js';

export function defaultsFor(schema: SettingsSchema): Settings {
  return Object.fromEntries(schema.map(f => [f.key, f.default]));
}

/** What a stage's settings are for the whole city: declared on the parameters, else its defaults. */
export function settingsOf(schema: SettingsSchema, parameters: Settings): Settings {
  return Object.fromEntries(schema.map(f => [f.key, parameters[f.key] ?? f.default]));
}

export function isValidValue(field: Entry, v: SettingValue): boolean {
  switch (field.type) {
    case 'number': return typeof v === 'number' && Number.isFinite(v) && v >= field.min && v <= field.max;
    case 'choice': return typeof v === 'string' && (!!field.perPiece || field.options.some(o => o.value === v));
    case 'boolean': return typeof v === 'boolean';
    case 'text': return typeof v === 'string' && v.length <= (field.maxLength ?? 80);
  }
}

/** Values a user set on pieces (`values.ts`), by piece id: held beside the tree, never in it, so
 *  regenerating from a later stage never leaves an old value on an earlier piece. */
export type ValueLayer = ReadonlyMap<string, Settings>;

/** Strongest first: the node's own attrs, then the values set on it, then the nearest ancestor's
 *  (attrs, then values), then the stage setting (the site's value: the panel). */
export function resolveAttr(ancestry: RegionNode[], key: string, stageSettings: Settings, layer?: ValueLayer): SettingValue | undefined {
  for (let i = ancestry.length - 1; i >= 0; i--) {
    if (key in ancestry[i].attrs) return ancestry[i].attrs[key];
    const set = layer?.get(ancestry[i].id);
    if (set && key in set) return set[key];
  }
  return stageSettings[key];
}

/** A stage's settings for one piece, under its code's field names: each as resolved there (a value
 *  set on the piece or above it), else the stage's own (`base`, from `settingsFrom`: the site's). */
export function settingsAt(attr: (key: string) => SettingValue | undefined, names: Names, base: Settings): Settings {
  const out: Settings = { ...base };
  for (const [field, name] of Object.entries(names)) { const v = attr(name); if (v !== undefined) out[field] = v; }
  return out;
}

/** A stage's names: the field names its code reads → the `level.value` names its settings go by
 *  (`docs/superpowers/specs/2026-12-13-one-grammar-design.md`: a decision is named for the level that
 *  uses it). */
export type Names = Record<string, string>;

/** The settings a stage's code reads, under its own field names, from values named `level.value`.
 *  Strict: a value under a name the stage doesn't use is an error (a caller still using an old name
 *  would otherwise run on the default without a word). */
export function settingsFrom(values: Partial<Settings>, names: Names): Settings {
  const back = new Map(Object.entries(names).map(([field, name]) => [name, field]));
  const out: Settings = {};
  for (const [name, v] of Object.entries(values)) {
    const field = back.get(name);
    if (field === undefined) throw new Error(`no setting named ${JSON.stringify(name)} (expected one of ${[...back.keys()].join(', ')})`);
    if (v !== undefined) out[field] = v;
  }
  return out;
}

/** The values under the names a stage uses (the reverse of `settingsFrom`), for tests and scripts written
 *  with the stage's field names. */
export function byName(fields: Partial<Settings>, names: Names): Settings {
  const out: Settings = {};
  for (const [f, v] of Object.entries(fields)) {
    if (!(f in names)) throw new Error(`no field ${JSON.stringify(f)}`);
    if (v !== undefined) out[names[f]] = v;
  }
  return out;
}
