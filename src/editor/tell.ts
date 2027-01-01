// What the editor says of a value: how it reads (`Style: Craftsman`, `3–10 m`), where it's declared, and
// how it fared (2026-12-27-decisions-inspector-design.md, "Toasts"). Places go by their names, looked up
// as they're told.

import type { CityDoc, Override, Point2, RegionNode } from '../doc/types.js';
import { isRange, showDeclared } from '../levels/decide.js';
import { pathLabel } from '../levels/parts.js';
import type { Declarations, Declared, Entry } from '../levels/types.js';
import { pieceNames, type PieceNames } from '../naming/nameOf.js';
import type { DroppedOverride } from '../pipeline/overrides.js';
import { pieceUnder } from '../pipeline/edit.js';
import { CATALOG } from '../stages/catalog.js';
import { STAGES } from '../stages/index.js';
import type { Decided } from './history.js';

export const list = (xs: string[], last = 'or') => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${last} ${xs.at(-1)}`);

/** A declared value as it reads: an option's label, a number with its unit, yes or no. */
export function valueLabel(e: Entry | undefined, v: Declared): string {
  if (!e) return showDeclared(v);
  if (e.type === 'choice') return list((Array.isArray(v) ? v : [v]).map(x => e.options.find(o => o.value === x)?.label ?? String(x)));
  const unit = e.type === 'number' && e.unit ? `${e.unit === '°' ? '' : ' '}${e.unit}` : '';
  return isRange(v) && v.min === v.max ? `${v.min}${unit}` : `${showDeclared(v)}${unit}`;
}
/** A value as it's stored: `second-empire`, `3–10`, `true`. */
export const rawValue = (v: Declared): string => (Array.isArray(v) ? v.join(' | ') : isRange(v) ? (v.min === v.max ? String(v.min) : `${v.min}–${v.max}`) : String(v));
export const labelFor = (name: string) => CATALOG.get(name)?.label ?? name;
export const told = (name: string, v: Declared) => `${labelFor(name)}: ${valueLabel(CATALOG.get(name), v)}`;

/** The piece an edit is on. */
export const pieceOf = pieceUnder;

const PLACES = 3;
/** What to say of a value that was dropped, or didn't hold everywhere. */
export function describeDrop(d: DroppedOverride, doc?: CityDoc, names: PieceNames | undefined = doc && pieceNames(doc)): string {
  const k = d.override.kind, s = Object.entries(d.override.settings).map(([n, v]) => told(n, v)).join(', ');
  const on = k !== 'city' && doc ? pieceOf(doc.tree, d.override) : undefined;
  const where = k === 'city' ? 'the whole city' : on && names ? names.of(on.id) + (d.override.piece ? ` › ${pathLabel(d.override.piece)}` : '') : `a ${k}`;
  switch (d.reason) {
    case 'no-region':
      return d.detail ? `Dropped “${s}” on a ${k}: that spot is now a ${d.detail}.` : `Dropped “${s}” on a ${k}: there’s no ${k} at that spot any more.`;
    case 'invalid-setting':
      return `Dropped “${s}” on ${where}: it can’t take ${d.detail}.`;
    case 'superseded':
      return `Dropped “${s}” on ${where}: a newer value replaced it.`;
    case 'nowhere':
      return `“${s}” fits nothing in ${where}, so it was removed.`;
    case 'not-held': {
      const missed = d.missed ?? 0, all = d.places && missed <= PLACES ? d.places : undefined;
      if (all && names) return `“${s}” doesn’t fit ${list(all.map(id => names.of(id)))}.`;
      return `“${s}” doesn’t fit ${missed} of ${d.of} ${d.piece}s in ${where}.`;
    }
  }
}

/** What a change from `a` to `b` was, and the piece it was on: `Relief: 800 m on the whole city`. */
export function describeChange(a: Decided, b: Decided, doc: CityDoc): { text: string; on?: { id: string; stage: string; at: Point2 } } {
  const said: string[] = [], same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  let names: PieceNames | undefined, on: RegionNode | undefined, first: Override | undefined;
  const value = (was: Declared | undefined, now: Declared | undefined, name: string) => (now !== undefined ? told(name, now) : `${labelFor(name)} cleared (${valueLabel(CATALOG.get(name), was!)})`);
  const changed = (x: Declarations, y: Declarations) => [...new Set([...Object.keys(x), ...Object.keys(y)])].filter(k => !same(x[k], y[k]));
  if (a.seed !== b.seed) said.push(`seed ${b.seed}`);
  if (a.site.size !== b.site.size) said.push(`site size ${b.site.size / 1000} km`);
  if (!same(a.site.stems, b.site.stems)) said.push('the name stems');
  if (a.site.familiarity !== b.site.familiarity) said.push(`familiarity ${b.site.familiarity}`);
  for (const s of b.stages) if (!same(s, a.stages.find(x => x.id === s.id))) said.push(`${STAGES.find(x => x.id === s.id)?.title ?? s.id} rerolled`);
  for (const k of changed(a.parameters, b.parameters)) said.push(`${value(a.parameters[k], b.parameters[k], k)} on the whole city`);
  const was = new Map(a.overrides.map(o => [o.id, o])), now = new Map(b.overrides.map(o => [o.id, o]));
  // what was set comes before what that cleared
  for (const id of [...now.keys(), ...[...was.keys()].filter(k => !now.has(k))]) {
    const x = was.get(id), y = now.get(id), o = (y ?? x)!, keys = changed(x?.settings ?? {}, y?.settings ?? {});
    if (!keys.length) continue;
    const at = pieceOf(doc.tree, o);
    if (!first) { first = o; on = at; }
    if (said.length) { said.push(...keys); continue; } // (only counted)
    names ??= pieceNames(doc);
    const where = at ? names.of(at.id) + (o.piece ? ` › ${pathLabel(o.piece)}` : '') : `a ${o.kind}`;
    said.push(...keys.map(k => (k === 'name' ? `${y?.settings.name !== undefined ? `the name ${String(y.settings.name)}` : 'a name cleared'}` : `${value(x?.settings[k], y?.settings[k], k)} on ${where}`)));
  }
  return { text: said.length > 1 ? `${said[0]}, and ${said.length - 1} more` : said[0] ?? 'nothing that shows', ...(on && first ? { on: { id: on.id, stage: on.stage, at: first.anchor } } : {}) };
}
