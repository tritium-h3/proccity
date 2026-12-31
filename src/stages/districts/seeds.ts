// The first phase: which cells are seeds, and of what type. Each type has its share of the city's districts, and every city
// at least one of each its terrain allows. A seed goes where its density belongs, by how far that is from the main
// center, and leaves room for density to grade between it and the others.

import { travelFrom, type Graph } from './graph.js';
import { allowedOn, DENSEST, mainCenterType, middle, mix, RANK, TYPES, type DistrictType, type TerrainKind } from './rules.js';

export interface Cell {
  /** the terrain region it's part of: a district lies in one */
  region: number;
  terrain: TerrainKind;
  /** m² */
  area: number;
  /** the type declared for it on what holds it */
  declared?: DistrictType;
  /** the type a user gave this very cell */
  set?: DistrictType;
}
export interface Land { cells: Cell[]; graph: Graph; /** m across a cell */ across: number }
export interface Seed { cell: number; type: DistrictType; /** a user's, or hills: it never gives way */ fixed: boolean }
export interface Wanted {
  growth: number;
  /** centers, the main one among them */
  settlements: number;
  /** how many districts to seed */
  districts: number;
  /** × each type's usual share */
  share: Record<DistrictType, number>;
  /** how good a main center each cell makes */
  score: number[];
}
export interface Seeded { seeds: Seed[]; /** the cell of the main center, if there is one */ main: number | null; /** types it has no place for */ missing: DistrictType[] }

const STEPS_A_CELL = 1.7; // how much density may change from one cell to the next
const NEAREST = 1.5; // cells between two seeds, at the least
const FALL = 0.52; // cells of travel over which density usually falls a step
const TOWNS = new Set<DistrictType>(['town-core', 'town-business']);

/** The room two types' seeds need, for density to grade between them (in cells). */
const room = (a: DistrictType, b: DistrictType) => Math.max(NEAREST, Math.abs(middle(a) - middle(b)) / STEPS_A_CELL);

/** The types to seed, in the order they're placed: one of each first, then the rest, densest first. */
export function typesFor(w: Pick<Wanted, 'growth' | 'settlements' | 'districts' | 'share'>, hills: number): DistrictType[] {
  const main = mainCenterType(w.growth), usual = mix(w.growth), parts = { ...usual, 'town-core': 0 } as Record<DistrictType, number>;
  const total = TYPES.reduce((t, k) => t + parts[k], 0), towns = Math.max(0, w.settlements - 1), rest = Math.max(0, w.districts - 1 - towns);
  const count = (t: DistrictType): number => {
    const times = w.share[t];
    if (times === 0) return 0;
    if (t === 'town-core') return Math.round(towns * times);
    if (t === main) return Math.max(1, Math.round(times));
    return parts[t] === 0 ? 0 : Math.max(1, Math.round((rest * parts[t] * times) / total) - (t === 'countryside' ? hills : 0));
  };
  // The main center first: the others are placed by their distance from it. Then the sparsest, or there'd be no room left for them.
  const order = [main, ...(['countryside', 'rural', 'urban', 'low-urban', 'town-business', 'town-core', 'suburban'] as const).filter(t => t !== main)];
  const n = Object.fromEntries(TYPES.map(t => [t, count(t)])) as Record<DistrictType, number>;
  return [...order.filter(t => n[t] > 0), ...[...TYPES].reverse().flatMap(t => Array<DistrictType>(Math.max(0, n[t] - 1)).fill(t))];
}

export function placeSeeds({ cells, graph, across }: Land, w: Wanted, rng: () => number): Seeded {
  const n = cells.length, luck = cells.map(() => rng());
  const away = new Map<number, number[]>(), from = (i: number) => { let d = away.get(i); if (!d) away.set(i, d = travelFrom(graph, [i]).map(x => x / across)); return d; };
  const seeds: Seed[] = cells.flatMap((c, cell) => (c.terrain === 'hills' ? [{ cell, type: 'countryside' as const, fixed: true }] : []));
  const missing = new Set<DistrictType>(), hills = seeds.length;
  let main: number | null = null;

  for (const type of typesFor(w, hills)) {
    let best = -1, most = -Infinity;
    for (let i = 0; i < n; i++) {
      const c = cells[i];
      if (!allowedOn(type, c.terrain) || c.terrain === 'hills' || (c.declared && c.declared !== type)) continue;
      if (seeds.some(s => s.cell === i || (!s.fixed && from(s.cell)[i] < room(s.type, type)))) continue;
      const score = (() => {
        if (main === null) return w.score[i] + 3 * luck[i];
        const d = Math.min(from(main)[i], 1e6), usual = (DENSEST - middle(type)) * FALL;
        // a town may be any way off, but not too near
        return TOWNS.has(type) ? 4 * luck[i] - Math.max(0, usual - d) : 2.5 * luck[i] - Math.abs(usual - d);
      })();
      if (score > most) { most = score; best = i; }
    }
    if (best < 0) { if (!seeds.some(s => s.type === type)) missing.add(type); continue; }
    main ??= best;
    seeds.push({ cell: best, type, fixed: false });
  }

  // A user's holds, and those the rules placed give way where density couldn't grade between them.
  const own = cells.flatMap((c, cell) => (c.set && c.terrain !== 'hills' ? [{ cell, type: c.set, fixed: true }] : []));
  const gap = (a: DistrictType, b: DistrictType) => Math.max(NEAREST, 0.6 * room(a, b));
  const holds = (s: Seed) => cells[s.cell].terrain === 'hills' || !own.some(u => u.cell === s.cell || from(u.cell)[s.cell] < gap(u.type, s.type));
  const kept = [...seeds.filter(holds), ...own];
  // The last of its type moves to the nearest place with room for it.
  for (const s of seeds.filter(x => !holds(x))) {
    let to = -1;
    if (!kept.some(k => k.type === s.type)) cells.forEach((c, i) => {
      if (c.terrain === 'hills' || !allowedOn(s.type, c.terrain) || (c.declared && c.declared !== s.type) || from(s.cell)[i] === Infinity || (to >= 0 && from(s.cell)[i] >= from(s.cell)[to])) return;
      if (kept.every(k => k.cell !== i && (cells[k.cell].terrain === 'hills' || from(k.cell)[i] >= gap(k.type, s.type)))) to = i;
    });
    if (to >= 0) kept.push({ ...s, cell: to }); else if (!kept.some(k => k.type === s.type)) missing.add(s.type);
    if (main === s.cell) main = to >= 0 ? to : null;
  }
  main ??= [...kept].filter(s => cells[s.cell].terrain !== 'hills').sort((a, b) => RANK[b.type] - RANK[a.type] || a.cell - b.cell)[0]?.cell ?? null;
  return { seeds: kept, main, missing: [...missing].filter(t => !kept.some(s => s.type === t)) };
}
