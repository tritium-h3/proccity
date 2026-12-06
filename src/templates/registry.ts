// Every template, by id, and the checks a stored description must pass.

import { barrier } from './barrier.js';
import { build } from './derive.js';
import { checkContext, checkFootprint } from './footprint.js';
import { house } from './house.js';
import { massing } from './massing.js';
import type { Description, Footprint, Model, Template } from './types.js';

export const TEMPLATES: Template[] = [massing, house, barrier];
const BY_ID = new Map(TEMPLATES.map(t => [t.id, t]));

export const templateById = (id: string): Template | undefined => BY_ID.get(id);

/** Why a description can't be built, or null. Its decisions are checked as it's built: one that
 *  no longer fits is replaced by the nearest candidate. */
export function checkDescription(d: unknown): string | null {
  if (!d || typeof d !== 'object') return 'a description must be an object';
  const x = d as Partial<Description>;
  const t = typeof x.template === 'string' ? templateById(x.template) : undefined;
  if (!t) return `unknown template ${JSON.stringify(x.template)}`;
  if (x.version !== t.version) return `${t.id} has no version ${JSON.stringify(x.version)} (current: ${t.version})`;
  if (typeof x.height !== 'number' || !Number.isFinite(x.height) || x.height <= 0) return 'a description gives its volume\'s height, in meters';
  if (!x.decisions || typeof x.decisions !== 'object' || Array.isArray(x.decisions)) return 'a description lists its decisions';
  for (const [k, v] of Object.entries(x.decisions)) {
    if (!/^[\w-]+\.[\w-]+$/.test(k)) return `decision ${JSON.stringify(k)} must be named rule.key`;
    if (typeof v !== 'string' && (typeof v !== 'number' || !Number.isFinite(v))) return `decision ${k} must be text or a number`;
  }
  return checkFootprint(x.footprint) ?? checkContext(x.context, x.footprint as Footprint);
}

/** Builds a description that passed checkDescription (a rule may still refuse: a Refusal). */
export function buildDescription(d: Description, plinth = 0): Model {
  const t = templateById(d.template);
  if (!t) throw new Error(`unknown template ${d.template}`);
  return build(t, { footprint: d.footprint, context: d.context, height: d.height, decisions: d.decisions, plinth });
}
