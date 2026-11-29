import { describe, expect, it } from 'vitest';
import { createRng } from '../pipeline/seeds.js';
import { cityName, districtName, streetName, terrainName } from './forms.js';
import { drawStems, inventStem, Namer } from './namer.js';
import { SURNAMES, WORDS as WORDS_ALL } from './words.js';

const namer = (seed = 1, familiarity = 0.35, stems = drawStems(createRng(seed))) => new Namer({ rng: createRng(seed + 100), stems, familiarity });

describe('stems', () => {
  it('draws 12 distinct stems, the same for a seed', () => {
    const a = drawStems(createRng(7)), b = drawStems(createRng(7));
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(12);
  });
  it('invents pronounceable words', () => {
    const r = createRng(3);
    for (let i = 0; i < 200; i++) {
      const w = inventStem(r);
      expect(w).toMatch(/^[A-Z][a-z]{3,8}$/);
    }
  });
});

describe('Namer', () => {
  it('never repeats a full name, even thousands of times over', () => {
    const n = namer();
    const names = Array.from({ length: 3000 }, () => streetName(n, { category: 'L', style: 'town', related: [], curving: false, steep: false }));
    expect(new Set(names.map(x => x.toLowerCase())).size).toBe(3000);
  });
  it('borrows more as Familiarity rises', () => {
    const share = (f: number) => {
      const n = namer(2, f);
      let borrowed = 0;
      for (let i = 0; i < 2000; i++) if (n.choose(['Mitchell'], ['surname']).from !== 'unrelated') borrowed++;
      return borrowed / 2000;
    };
    expect(share(0.35)).toBeGreaterThan(0.3);
    expect(share(0.35)).toBeLessThan(0.7);
    expect(share(0.9)).toBeGreaterThan(0.7);
    expect(share(0)).toBe(0);
  });
  it('is deterministic for a seed', () => {
    const a = namer(5), b = namer(5);
    const run = (n: Namer) => Array.from({ length: 20 }, () => terrainName(n, { kind: 'flat', related: ['Heron'], areaHa: 500, height: 0.5, sun: 0, nearWater: true }));
    expect(run(a)).toEqual(run(b));
  });
});

describe('forms', () => {
  it('names districts by type', () => {
    const n = namer(4);
    for (let i = 0; i < 40; i++) expect(districtName(n, { type: 'financial', related: [], slope: false })).toMatch(/^(Downtown|the \S+ District|\S+ Center|\S+ Plaza)( \d+)?$/);
    for (let i = 0; i < 40; i++) expect(districtName(n, { type: 'rural', related: [], slope: false })).toMatch(/(Corners|Farms|Hollow|Valley|Mills|Station|Crossroads)( \d+)?$/);
  });
  it('gives every terrain kind its own forms', () => {
    const n = namer(6);
    const base = { related: [], areaHa: 50, height: 0.5, sun: 0, nearWater: false };
    expect(terrainName(n, { ...base, kind: 'river' })).toMatch(/River|Creek|Run/);
    expect(terrainName(n, { ...base, kind: 'pond' })).toMatch(/Pond|Lake|Mere|Pool/);
    expect(terrainName(n, { ...base, kind: 'hills' })).toMatch(/Hill|Heights|Ridge|Peak|Mount|Knob/);
  });
  it('names flats from many former landscapes, Flats only now and then', () => {
    const n = namer(10);
    const base = { related: [], areaHa: 300, height: 0.5, sun: 0 };
    const names = Array.from({ length: 400 }, (_, i) => terrainName(n, { ...base, kind: 'flat', nearWater: i % 2 === 0 }));
    const suffixes = new Set(names.map(x => x.split(' ').slice(1).join(' ')));
    expect(suffixes.size).toBeGreaterThanOrEqual(16);
    for (const s of ['Woods', 'Fields', 'Barrens']) expect(suffixes).toContain(s);
    expect(names.filter(x => x.endsWith(' Flats')).length / names.length).toBeLessThan(0.12);
  });
  it('numbers series streets', () => {
    const n = namer(8);
    expect(streetName(n, { category: 'L', style: 'dense', related: [], curving: false, steep: false, series: { kind: 'ordinal', index: 2 } })).toBe('3rd Street');
  });
  it('names a city', () => {
    expect(cityName(namer(9)).length).toBeGreaterThan(3);
  });
  it('draws surnames from North America, not one origin', () => {
    for (const s of ['Nguyen', 'Garcia', 'Washington', 'Kowalski', 'Patel', 'Cohen', 'Tremblay', 'Haddad', 'Okafor', 'Begay']) expect(SURNAMES).toContain(s);
  });
});

describe('lastStem', () => {
  it('reports the stem a name was made from, multi-word ones included', () => {
    const n = new Namer({ rng: createRng(1), stems: ['Van Buren'], familiarity: 1 });
    const name = terrainName(n, { kind: 'flat', related: ['Van Buren'], areaHa: 50, height: 0.5, sun: 0, nearWater: false });
    expect(name.startsWith('Van Buren')).toBe(true);
    expect(n.lastStem).toBe('Van Buren');
  });
});

describe('invented stems', () => {
  it('stay a small share of unrelated names', () => {
    const n = new Namer({ rng: createRng(4), stems: ['Union'], familiarity: 0 });
    const words = new Set(Object.values(WORDS_ALL).flat());
    let invented = 0;
    for (let i = 0; i < 2000; i++) if (!words.has(n.stem([], ['surname', 'tree']))) invented++;
    expect(invented / 2000).toBeLessThan(0.18);
  });
});
