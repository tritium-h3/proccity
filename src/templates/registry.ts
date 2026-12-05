// Every template, by id, and the checks a stored description must pass.

import type { Settings } from '../doc/types.js';
import type { SettingsSchema } from '../stages/types.js';
import { barrier } from './barrier.js';
import { build } from './derive.js';
import { checkContext, checkFootprint } from './footprint.js';
import { gableHouse } from './gableHouse.js';
import { massing } from './massing.js';
import type { Context, Description, Footprint, Model, Template } from './types.js';

export const TEMPLATES: Template[] = [massing, gableHouse, barrier];
const BY_ID = new Map(TEMPLATES.map(t => [t.id, t]));

export const templateById = (id: string): Template | undefined => BY_ID.get(id);

export const defaultParams = (schema: SettingsSchema): Settings => Object.fromEntries(schema.map(f => [f.key, f.default]));

/** Why these parameters don't fit the schema, or null. A description must give every
 *  parameter: defaults can change, and a saved thing must not change with them. */
export function checkParams(schema: SettingsSchema, params: unknown): string | null {
  if (!params || typeof params !== 'object' || Array.isArray(params)) return 'parameters must be an object';
  const p = params as Record<string, unknown>;
  const known = new Set(schema.map(f => f.key));
  const unknown = Object.keys(p).find(k => !known.has(k));
  if (unknown !== undefined) return `unknown parameter ${JSON.stringify(unknown)}`;
  for (const f of schema) {
    const v = p[f.key];
    if (v === undefined) return `missing parameter ${f.key}`;
    switch (f.type) {
      case 'number':
        if (typeof v !== 'number' || !Number.isFinite(v)) return `${f.key} must be a number`;
        if (v < f.min || v > f.max) return `${f.key} is ${v}, outside ${f.min}–${f.max}`;
        break;
      case 'choice':
        if (!f.options.some(o => o.value === v)) return `${f.key} can't be ${JSON.stringify(v)}`;
        break;
      case 'boolean':
        if (typeof v !== 'boolean') return `${f.key} must be true or false`;
        break;
      case 'text':
        if (typeof v !== 'string') return `${f.key} must be text`;
        break;
    }
  }
  return null;
}

/** Why a description can't be built, or null. */
export function checkDescription(d: unknown): string | null {
  if (!d || typeof d !== 'object') return 'a description must be an object';
  const x = d as Partial<Description>;
  const t = typeof x.template === 'string' ? templateById(x.template) : undefined;
  if (!t) return `unknown template ${JSON.stringify(x.template)}`;
  if (x.version !== t.version) return `${t.id} has no version ${JSON.stringify(x.version)} (current: ${t.version})`;
  return checkParams(t.params, x.params) ?? checkFootprint(x.footprint) ?? checkContext(x.context, x.footprint as Footprint)
    ?? t.validate?.(x.params as Settings, x.footprint as Footprint, x.context as Context) ?? null;
}

/** Builds a description that passed checkDescription. */
export function buildDescription(d: Description, plinth = 0): Model {
  const t = templateById(d.template);
  if (!t) throw new Error(`unknown template ${d.template}`);
  return build(t, { footprint: d.footprint, context: d.context, params: d.params, plinth });
}
