// The third phase: districts grow from their seeds over the density map, each cell going to the nearest seed, farther where its density
// isn't that type's. A district stays in its terrain region. A downtown has its cells already. Land no seed can take, by density
// or for being too far off, becomes districts of types that suit it.

import type { DistrictType } from './rules.js';
import { allowedOn, outside, RANGE, TYPES, usuallyBeside } from './rules.js';
import type { Land, Seed } from './seeds.js';

export interface Grown { type: DistrictType; /** its seed's first */ cells: number[] }

const LARGEST = 1.6; // × the size districts are meant to be
const SCRAP = 0.4; // × the same: what's left over and smaller joins a neighbor, if one suits it
const ILL_SUITED = 3; // how much farther a cell seems for each step its density is outside the type's

export function growDistricts(land: Land, seeds: Seed[], downtowns: Map<number, number[]>, step: number[], size: number, /** each cell's own draw, 0–1 */ draw: number[]): Grown[] {
  const { cells, graph } = land, owner = Array<number>(cells.length).fill(-1), out: Grown[] = seeds.map(s => ({ type: s.type, cells: [s.cell] })), areas = seeds.map(s => cells[s.cell].area);
  seeds.forEach((s, k) => { owner[s.cell] = k; });
  const take = (k: number, i: number) => { owner[i] = k; out[k].cells.push(i); areas[k] += cells[i].area; };
  seeds.forEach((s, k) => { for (const i of downtowns.get(s.cell) ?? []) if (owner[i] < 0) take(k, i); });
  const suits = (t: DistrictType, i: number) => allowedOn(t, cells[i].terrain) && (!cells[i].declared || cells[i].declared === t);

  // Outward from all seeds at once, the nearest cell first.
  const reach: { k: number; to: number; d: number }[] = [];
  const spread = (k: number, i: number, d: number) => {
    if (cells[i].terrain === 'hills' || out[k].type === 'financial') return;
    for (const e of graph.travel[i]) if (owner[e.to] < 0 && graph.neighbors[i].includes(e.to) && cells[e.to].region === cells[i].region && suits(out[k].type, e.to)) {
      const off = outside(out[k].type, step[e.to]);
      if (off <= 1) reach.push({ k, to: e.to, d: d + e.cost * (1 + ILL_SUITED * off) });
    }
  };
  seeds.forEach((s, k) => spread(k, s.cell, 0));
  for (;;) {
    let next = -1;
    for (let x = reach.length - 1; x >= 0; x--) {
      if (owner[reach[x].to] >= 0 || areas[reach[x].k] + cells[reach[x].to].area > LARGEST * size) { reach[x] = reach.at(-1)!; reach.pop(); if (next === reach.length) next = x; continue; }
      if (next < 0 || reach[x].d < reach[next].d || (reach[x].d === reach[next].d && (reach[x].k - reach[next].k || reach[x].to - reach[next].to) < 0)) next = x;
    }
    if (next < 0) break;
    const { k, to, d } = reach[next];
    take(k, to); spread(k, to, d);
  }

  // The rest, densest first.
  for (const i of [...cells.keys()].filter(c => owner[c] < 0).sort((a, b) => step[b] - step[a] || a - b)) {
    if (owner[i] >= 0) continue;
    const near = graph.neighbors[i].filter(j => owner[j] >= 0).map(j => out[owner[j]].type);
    const fit = TYPES.filter(t => suits(t, i) && (cells[i].declared || (t !== 'financial' && RANGE[t].includes(step[i])))), usual = fit.filter(t => near.every(o => usuallyBeside(t, o)));
    const from = usual.length ? usual : fit, k = out.length, type = from.length ? from[Math.floor(draw[i] * from.length)] : TYPES.filter(t => suits(t, i)).sort((a, b) => outside(a, step[i]) - outside(b, step[i]))[0];
    out.push({ type, cells: [] }); areas.push(0); take(k, i);
    for (;;) {
      const next = [...new Set(out[k].cells.flatMap(c => graph.neighbors[c]))].filter(j => owner[j] < 0 && cells[j].region === cells[i].region && suits(type, j) && outside(type, step[j]) === 0 && areas[k] + cells[j].area <= LARGEST * size)
        // (compact: the one it touches most)
        .sort((a, b) => graph.neighbors[b].filter(x => owner[x] === k).length - graph.neighbors[a].filter(x => owner[x] === k).length || a - b)[0];
      if (next === undefined) break;
      take(k, next);
    }
  }

  // Scraps, smallest first.
  for (const k of [...out.keys()].slice(seeds.length).sort((a, b) => areas[a] - areas[b])) {
    if (areas[k] >= SCRAP * size) continue;
    const mine = out[k].cells, ill = (o: number) => Math.max(...mine.map(i => outside(out[o].type, step[i])));
    const to = [...new Set(mine.flatMap(i => graph.neighbors[i].filter(j => cells[j].region === cells[i].region).map(j => owner[j])))]
      .filter(o => o !== k && out[o].type !== 'financial' && mine.every(i => suits(out[o].type, i)) && ill(o) <= 1).sort((a, b) => ill(a) - ill(b) || areas[a] - areas[b] || a - b)[0];
    if (to === undefined) continue;
    out[k] = { ...out[k], cells: [] };
    for (const i of mine) take(to, i);
    areas[k] = 0;
  }
  return out.filter(d => d.cells.length);
}
