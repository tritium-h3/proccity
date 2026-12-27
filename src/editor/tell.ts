// What the editor says of a value: how it reads (`Style: Craftsman`, `3–10 m`), where it's declared, and
// how it fared (2026-12-27-decisions-inspector-design.md, "Toasts"). Places go by their names, looked up
// as they're told.

import type { CityDoc, Override, RegionNode } from '../doc/types.js';
import { walk } from '../doc/tree.js';
import { containsPoint } from '../grammar/polygon.js';
import { isRange, showDeclared } from '../levels/decide.js';
import { pathLabel } from '../levels/parts.js';
import type { Declared, Entry } from '../levels/types.js';
import { pieceNames, type PieceNames } from '../naming/nameOf.js';
import type { DroppedOverride } from '../pipeline/overrides.js';
import { CATALOG } from '../stages/catalog.js';

export const list = (xs: string[], last = 'or') => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${last} ${xs.at(-1)}`);

/** A declared value as it reads: an option's label, a number with its unit, yes or no. */
export function valueLabel(e: Entry | undefined, v: Declared): string {
  if (!e) return showDeclared(v);
  if (e.type === 'choice') return list((Array.isArray(v) ? v : [String(v)]).map(x => e.options.find(o => o.value === x)?.label ?? x));
  const unit = e.type === 'number' && e.unit ? `${e.unit === '°' ? '' : ' '}${e.unit}` : '';
  return isRange(v) && v.min === v.max ? `${v.min}${unit}` : `${showDeclared(v)}${unit}`;
}
export const labelFor = (name: string) => CATALOG.get(name)?.label ?? name;
export const told = (name: string, v: Declared) => `${labelFor(name)}: ${valueLabel(CATALOG.get(name), v)}`;

/** The piece an edit is on. */
export function pieceOf(tree: RegionNode, o: Pick<Override, 'stage' | 'kind' | 'anchor'>): RegionNode | undefined {
  let found: RegionNode | undefined;
  walk(tree, n => { if (n.stage === o.stage && n.kind === o.kind && containsPoint(n.geometry.footprint, o.anchor) && (!found || n.geometry.height.low < found.geometry.height.low)) found = n; });
  return found;
}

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
