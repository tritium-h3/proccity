// Every template, by id, and the checks a stored description must pass.

import type { Settings } from '../doc/types.js';
import { barrier } from './barrier.js';
import { build } from './derive.js';
import { checkContext, checkFootprint } from './footprint.js';
import { house } from './house.js';
import { massing } from './massing.js';
import { checkParams } from './params.js';
import type { Context, Description, Footprint, Model, Template } from './types.js';

export const TEMPLATES: Template[] = [massing, house, barrier];
const BY_ID = new Map(TEMPLATES.map(t => [t.id, t]));

export const templateById = (id: string): Template | undefined => BY_ID.get(id);

export { checkParams, defaultParams } from './params.js';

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
