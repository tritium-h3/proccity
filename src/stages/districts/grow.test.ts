import { describe, it, expect } from 'vitest';
import { area, centroid, rect } from '../../grammar/polygon.js';
import { createRng } from '../../pipeline/seeds.js';
import { downtownAt, gradeDensity, JUMP, settleDensity } from './density.js';
import { buildGraph } from './graph.js';
import { growDistricts } from './grow.js';
import { allowedOn, outside, RANGE, TYPES, type DistrictType } from './rules.js';
import { placeSeeds, typesFor, type Cell, type Land, type Wanted } from './seeds.js';

const N = 9, SHARE = Object.fromEntries(TYPES.map(t => [t, 1])) as Wanted['share'];
/** N × N square cells of a kilometer, all of one region unless told otherwise. */
function land(of: (x: number, z: number) => Partial<Cell> = () => ({})): Land {
  const at = Array.from({ length: N * N }, (_, i) => [i % N, Math.floor(i / N)] as const);
  const cells = at.map(([x, z]): Cell => ({ region: 0, terrain: 'flat', area: 1e6, ...of(x, z) }));
  return { cells, across: 1000, graph: buildGraph(at.map(([x, z], i) => { const footprint = rect(x * 1000, z * 1000, x * 1000 + 1000, z * 1000 + 1000); return { footprint, terrain: cells[i].terrain, area: area(footprint), centroid: centroid(footprint) }; }), 60, 100) };
}
const middleScore = Array.from({ length: N * N }, (_, i) => -Math.hypot((i % N) - 4, Math.floor(i / N) - 4) * 3);
const wanted = (over: Partial<Wanted> = {}): Wanted => ({ growth: 0.5, settlements: 4, districts: 23, share: SHARE, score: middleScore, ...over });

function city(l: Land, over: Partial<Wanted> = {}, seed = 1) {
  const rng = createRng(seed), { seeds, main, missing } = placeSeeds(l, wanted(over), createRng(seed * 3)), chance = l.cells.map(() => rng());
  const downtowns = new Map(seeds.filter(s => s.type === 'financial').map(s => [s.cell, downtownAt(l, s, seeds, 2.4e6)]));
  const graded = gradeDensity(l, seeds, [...downtowns.values()].flat(), chance), districts = growDistricts(l, seeds, downtowns, graded, 3.5e6, l.cells.map(() => rng()));
  const types: DistrictType[] = []; districts.forEach(d => d.cells.forEach(i => { types[i] = d.type; }));
  return { seeds, main, missing, graded, districts, types, step: settleDensity(l, graded, types) };
}
const SEEDS = [1, 2, 3, 4, 5, 6];

describe('seeds', () => {
  it('has at least one of each type the terrain allows', () => {
    for (const s of SEEDS) {
      const { seeds, missing } = city(land(), {}, s);
      expect(missing, `seed ${s}`).toEqual([]);
      expect(new Set(seeds.map(x => x.type)), `seed ${s}`).toEqual(new Set(TYPES));
    }
  });

  it('says which types have no place', () => {
    expect(city(land(() => ({ terrain: 'slope' }))).missing.sort()).toEqual(['financial', 'low-urban', 'town-business', 'urban']);
  });

  it('counts what is asked for', () => {
    const of = (over: Partial<Wanted>, t: DistrictType) => typesFor(wanted(over), 0).filter(x => x === t).length;
    expect(of({ settlements: 6 }, 'town-core')).toBe(5);
    expect(of({ share: { ...SHARE, urban: 0 } }, 'urban')).toBe(0);
    expect(of({ share: { ...SHARE, suburban: 2 } }, 'suburban')).toBeGreaterThan(of({}, 'suburban'));
    expect(typesFor(wanted({ growth: 0 }), 0).some(t => ['low-urban', 'urban', 'financial'].includes(t))).toBe(false);
  });

  it('keeps a user’s, and has those too near it give way', () => {
    const at = 4 * N + 4, plain = city(land()), set = city(land((x, z) => (z * N + x === at + 3 ? { set: 'rural' } : {})));
    expect(plain.types[at + 3]).not.toBe('rural');
    expect(set.types[at + 3]).toBe('rural');
    expect(set.seeds.filter(s => s.cell !== at + 3 && [1, N].includes(Math.abs(s.cell - at - 3)))).toEqual([]);
  });

  it('moves the last of a type that gives way, rather than lose it', () => {
    for (const seed of SEEDS) {
      const plain = city(land(), {}, seed), downtown = plain.seeds.find(s => s.type === 'financial')!.cell;
      const { seeds, main, missing } = city(land((x, z) => (z * N + x === downtown ? { set: 'suburban' } : {})), {}, seed), now = seeds.find(s => s.type === 'financial');
      expect(missing).toEqual([]);
      expect(now, `seed ${seed}`).toBeDefined();
      expect(now!.cell).not.toBe(downtown);
      expect(main).toBe(now!.cell);
    }
  });

  it('puts only the type declared for a region in it', () => {
    const l = land(x => ({ region: x < 4 ? 0 : 1, ...(x < 4 ? { declared: 'suburban' as const } : {}) })), { types } = city(l);
    types.forEach((t, i) => { if (i % N < 4) expect(t).toBe('suburban'); });
    expect(new Set(types).size).toBeGreaterThan(4);
  });
});

describe('density', () => {
  it('grades from cell to cell, within each district’s range', () => {
    for (const s of SEEDS) {
      const l = land(), { step, types } = city(l, {}, s);
      let steep = 0, borders = 0;
      l.graph.neighbors.forEach((by, i) => by.forEach(j => { if (j > i) { borders++; if (Math.abs(step[i] - step[j]) > JUMP) steep++; } }));
      expect(steep / borders, `seed ${s}`).toBeLessThan(0.1);
      step.forEach((v, i) => expect(outside(types[i], v), `seed ${s} cell ${i}`).toBe(0));
    }
  });

  it('is thinner on slopes, and none on hills', () => {
    const { graded } = city(land((x, z) => (x === 0 && z === 0 ? { terrain: 'hills', region: 1 } : x > 5 ? { terrain: 'slope' } : {})));
    expect(graded[0]).toBe(0);
    graded.forEach((v, i) => { if (i % N > 5) expect(v).toBeLessThanOrEqual(5); });
  });
});

describe('districts', () => {
  it('cover the land once, each in one piece, in one region, where its type may be', () => {
    for (const s of SEEDS) {
      const l = land((x, z) => ({ region: x + z < 7 ? 0 : 1, terrain: x + z < 7 ? 'flat' : x > 6 ? 'slope' : 'flat' })), { districts } = city(l, {}, s);
      expect(districts.flatMap(d => d.cells).sort((a, b) => a - b)).toEqual([...l.cells.keys()]);
      for (const d of districts) {
        const seen = new Set([d.cells[0]]), todo = [d.cells[0]];
        while (todo.length) for (const j of l.graph.neighbors[todo.pop()!]) if (d.cells.includes(j) && !seen.has(j)) { seen.add(j); todo.push(j); }
        expect(seen.size, `seed ${s}`).toBe(d.cells.length);
        expect(new Set(d.cells.map(i => l.cells[i].region)).size).toBe(1);
        d.cells.forEach(i => expect(allowedOn(d.type, l.cells[i].terrain)).toBe(true));
      }
    }
  });

  it('has a downtown that stops at its budget', () => {
    for (const s of SEEDS) {
      const { districts, step } = city(land(), {}, s), core = districts.filter(d => d.type === 'financial');
      expect(core).toHaveLength(1);
      expect(core[0].cells).toHaveLength(2);
      core[0].cells.forEach(i => expect(RANGE.financial).toContain(step[i]));
    }
  });

  it('is the same every time, and another city with another seed', () => {
    expect(city(land(), {}, 2)).toEqual(city(land(), {}, 2));
    expect(city(land(), {}, 2).types).not.toEqual(city(land(), {}, 3).types);
  });
});
