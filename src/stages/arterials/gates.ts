// The links chosen, and where each crosses its border: its gateways.

import type { Point2 } from '../../doc/types.js';
import { footOn, lengthOf } from '../../grammar/line.js';
import { cellOf } from './grid.js';
import { placeOnBorder } from './gateways.js';
import { chooseLinks } from './links.js';
import type { Land } from './land.js';
import type { Cand } from './candidates.js';

/** `normal`: the shared border's normal there (either way), when placement gave one */
export interface Gateway { at: Point2; cand: number; exit: boolean; normal?: Point2 }
export type Gates = ReturnType<typeof placeGates>;

/** Gateways are placed as links are chosen (tree, exits, no-leaf links, loops), each the spacing from its districts' other gateways where possible. */
export function placeGates({ dists, s, g, params, n, developed, gradeAt }: Land, cands: Cand[], exitOrder: number[]) {
  const gates: Gateway[][] = dists.map(() => []);
  let crowded = 0;
  const gradeAtP = (p: Point2) => gradeAt(cellOf(g, p[0], p[1]));
  const links = chooseLinks(n, developed, cands, {
    exits: s.exits, redundancy: s.redundancy, exitOrder,
    place(ci, required) {
      const c = cands[ci];
      if (gates[c.a].some(x => x.cand === ci)) return true; // placed already
      const on = c.b === n ? [c.a] : [c.a, c.b];
      const avoid = on.flatMap(k => gates[k].map(x => x.at));
      if (c.kind === 'river') {
        const [p, q] = c.bridge!;
        const tight = gates[c.a].some(x => Math.hypot(x.at[0] - p[0], x.at[1] - p[1]) < s.spacing) || gates[c.b].some(x => Math.hypot(x.at[0] - q[0], x.at[1] - q[1]) < s.spacing);
        if (tight && !required) return false;
        if (tight) crowded++;
        gates[c.a].push({ at: p, cand: ci, exit: false });
        gates[c.b].push({ at: q, cand: ci, exit: false });
        return true;
      }
      // Exits also keep the spacing from each other, along the whole edge.
      const others = c.kind === 'exit' ? gates.flat().filter(x => x.exit).map(x => x.at) : [];
      const line = c.line!, L = lengthOf(line);
      const placed = placeOnBorder(line, {
        margin: Math.min(s.usableWidth, (L - s.roadWidth) / 2), avoid: [...avoid, ...others], minGap: s.spacing, straight: 2 * s.roadWidth,
        // Flat ground, and toward the border's middle.
        score: p => gradeAtP(p) / params.maxGrade + Math.abs(footOn(line, p).t - L / 2) / L,
      });
      if (!placed || (placed.crowded && !required)) return false;
      if (placed.crowded) crowded++;
      // A crowded gateway on the very spot of another is the same gateway (a junction): one
      // gateway twice was paired twice, and two roads came in along the same stub.
      for (const k of on) if (!gates[k].some(x => Math.hypot(x.at[0] - placed.at[0], x.at[1] - placed.at[1]) < 2 * s.roadWidth)) gates[k].push({ at: placed.at, cand: ci, exit: c.kind === 'exit', normal: placed.normal });
      return true;
    },
  });

  // Links dropped after placing (to avoid a district with one link) take their gateways along.
  {
    const kept = new Set(links.chosen);
    for (let k = 0; k < n; k++) gates[k] = gates[k].filter(x => kept.has(x.cand));
  }
  return { gates, links, crowded };
}
