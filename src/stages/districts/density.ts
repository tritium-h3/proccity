// The second phase: each cell's step of density, 0 to 9. A seed has its type's; the land between grades from one to the next, thinner on
// slopes, and no more than two steps from one cell to the next where that can be. Hills are open land, and stand beside any density.

import { travelFrom } from './graph.js';
import { capOn, DENSEST, middle, within, type DistrictType } from './rules.js';
import type { Land, Seed } from './seeds.js';

/** the most density usually changes from one cell to the next */
export const JUMP = 2;
const CHANCE = 0.85; // steps it strays by chance
const ON_SLOPE = 0.7; // steps thinner
const NEAR = 0.3; // cells: a seed's pull is even this close to it
const PULL = 4; // how fast it weakens with distance

const beside = ({ cells, graph }: Land, i: number) => (cells[i].terrain === 'hills' ? [] : graph.neighbors[i].filter(j => cells[j].terrain !== 'hills'));

/** The cells of a downtown: its seed's and the nearest round it, in one piece, up to `most` m². */
export function downtownAt(land: Land, seed: Seed, seeds: Seed[], most: number): number[] {
  const { cells, graph } = land, out = [seed.cell], d = travelFrom(graph, [seed.cell]);
  let sum = cells[seed.cell].area;
  for (;;) {
    const next = [...new Set(out.flatMap(i => graph.neighbors[i]))].filter(j => !out.includes(j) && cells[j].region === cells[seed.cell].region && cells[j].terrain === 'flat'
      && (!cells[j].declared || cells[j].declared === seed.type) && !seeds.some(s => s.cell === j) && sum + cells[j].area <= 1.1 * most).sort((a, b) => d[a] - d[b] || a - b)[0];
    if (next === undefined) return out;
    out.push(next); sum += cells[next].area;
  }
}

export function gradeDensity(land: Land, seeds: Seed[], downtown: number[], chance: number[]): number[] {
  const { cells, graph, across } = land, real = seeds.filter(s => cells[s.cell].terrain !== 'hills');
  const fixed = new Map(downtown.map(i => [i, DENSEST - 1]));
  for (const s of real) fixed.set(s.cell, s.type === 'financial' ? DENSEST : Math.round(middle(s.type)));
  const pulls = real.map(s => ({ at: middle(s.type), d: travelFrom(graph, [s.cell]) }));
  const drawn = cells.map((c, i) => {
    let sum = 0, all = 0;
    for (const { at, d } of pulls) { if (d[i] === Infinity) continue; const k = (NEAR + d[i] / across) ** -PULL; sum += k * at; all += k; }
    return (all ? sum / all : middle('rural')) + CHANCE * (2 * chance[i] - 1) - (c.terrain === 'slope' ? ON_SLOPE : 0);
  });
  // The least and the most each may be, for the grade to reach what's fixed.
  const least = cells.map((_, i) => fixed.get(i) ?? 0), most = cells.map((c, i) => fixed.get(i) ?? capOn(c.terrain));
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < cells.length; i++) for (const j of beside(land, i)) {
      if (least[i] < least[j] - JUMP) { least[i] = least[j] - JUMP; changed = true; }
      if (most[i] > most[j] + JUMP) { most[i] = most[j] + JUMP; changed = true; }
    }
  }
  // Only a downtown reaches the top step.
  const step = cells.map((c, i) => (c.terrain === 'hills' ? 0 : fixed.get(i)
    ?? (least[i] > most[i] ? Math.min(capOn(c.terrain), Math.round((least[i] + most[i]) / 2)) : Math.max(least[i], Math.min(most[i], DENSEST - 1, Math.max(0, Math.round(drawn[i])))))));
  return ease(land, step, () => true, new Set(fixed.keys()));
}

/** Lowers and raises cells to within two steps of those beside them, as far as `may` lets each go. */
function ease(land: Land, from: number[], may: (i: number, step: number) => boolean, fixed: Set<number>): number[] {
  const step = [...from];
  for (let round = 0; round < 40; round++) {
    let changed = false;
    for (let i = 0; i < step.length; i++) {
      const by = beside(land, i).map(j => step[j]);
      if (fixed.has(i) || !by.length) continue;
      const lo = Math.max(...by) - JUMP, hi = Math.min(...by) + JUMP, to = lo > hi ? step[i] : Math.max(0, lo, Math.min(hi, step[i]));
      if (to !== step[i] && may(i, to)) { step[i] = to; changed = true; }
    }
    if (!changed) break;
  }
  return step;
}

/** The steps once each cell has its district: within its type's range, and as near the grade as that allows. */
export const settleDensity = (land: Land, step: number[], types: DistrictType[]): number[] =>
  ease(land, step.map((s, i) => within(types[i], s)), (i, s) => within(types[i], s) === s && s <= capOn(land.cells[i].terrain), new Set());
