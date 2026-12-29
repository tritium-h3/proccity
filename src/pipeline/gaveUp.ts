// What gave up at a stage's boundary (docs/architecture.md): refusals climb within a stage and stop at its edge, so a
// stage must never hand down what the next can't make. Where one did, the rule that was handed it says so here: for a log,
// to be fixed where the piece was planned. Never kept in the city. (An empty lot isn't one: it's what a lot falls back to.)

import type { GaveUp } from '../stages/types.js';

export interface Kind { kind: string; count: number; pieces: string[] }

/** The same thing giving up for the same reason, whatever the numbers in it: the most common first. */
export function kindsOf(gaveUp: GaveUp[]): Kind[] {
  const out = new Map<string, Kind>();
  for (const { piece, stage, what, why } of gaveUp) {
    const kind = `${stage}: ${what}: ${why.replace(/\d+(\.\d+)?/g, '#')}`, had = out.get(kind);
    if (!had) out.set(kind, { kind, count: 1, pieces: [piece] });
    else { had.count++; if (had.pieces.length < 3) had.pieces.push(piece); }
  }
  return [...out.values()].sort((a, b) => b.count - a.count || (a.kind < b.kind ? -1 : 1));
}

/** One piece in full, on a line. */
export const inFull = (g: GaveUp): string => `${g.piece}  ${g.what}: ${g.why}  ${JSON.stringify(g.handed)}`;
