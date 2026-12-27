// The catalog: every decision in the grammar, once, by name, with its kind and the widest value it can
// take (docs/architecture.md). The stages list the city's beside their rules, the library's levels list
// a structure's (`levels/library.ts`). What's usual and what fits one piece aren't here: they're the
// rules'.

import { DECISIONS } from '../levels/library.js';
import type { Decision, Entry } from '../levels/types.js';
import { STAGES } from './index.js';
import { fieldsOf } from './values.js';

function gather(): Map<string, Entry> {
  const out = new Map<string, Entry>();
  // A stage may settle one of the library's (`lot.empty`): it lists the library's own entry.
  for (const e of [...STAGES.flatMap(fieldsOf), ...DECISIONS]) {
    const had = out.get(e.key);
    if (had && had !== e) throw new Error(`decision ${JSON.stringify(e.key)} is listed twice`);
    out.set(e.key, e);
  }
  return out;
}

export const CATALOG: ReadonlyMap<string, Entry> = gather();

/** Whether a value is within the widest a decision can take. */
export function allows(e: Entry, v: Decision): boolean {
  switch (e.type) {
    case 'number': return typeof v === 'number' && Number.isFinite(v) && v >= e.min - 1e-9 && v <= e.max + 1e-9;
    case 'choice': return e.perPiece ? true : typeof v === 'string' && e.options.some(o => o.value === v);
    case 'boolean': return typeof v === 'boolean';
    case 'text': return typeof v === 'string';
  }
}
