import { describe, expect, it } from 'vitest';
import { createRng } from '../pipeline/seeds.js';
import { LOT_USES } from '../stages/lots/uses.js';
import { Namer } from './namer.js';
import { placeName, placeStems, type PlaceStem, type ToName } from './places.js';

const namer = () => new Namer({ rng: createRng(3), stems: ['Union'], familiarity: 0.35 });
const USES = [undefined, 'school', 'fire-station', 'worship', 'library'];
const places = (n: number): ToName[] => Array.from({ length: n }, (_, i) => { const use = USES[i % USES.length]; return { key: `p${i}`, kind: use ? 'CV' : 'PK', ...(use ? { use } : {}), district: ['Reed Park', 'the Kiln District', 'Downtown'][i % 3], streets: [`${i % 40}th Street`] }; });

describe('what places are called after', () => {
  const all = places(1500), stems = placeStems(all, namer(), ['Reed Park']);
  it('is never shared within a kind, however many there are', () => {
    const seen = all.map(p => `${p.kind} ${p.use} ${stems.get(p.key)!.text}`.toLowerCase());
    expect(new Set(seen).size).toBe(seen.length);
    const numbers = all.filter(p => p.use === 'fire-station').map(p => stems.get(p.key)!.number);
    expect(new Set(numbers).size).toBe(numbers.length);
  });
  it('is never a park district’s, for a park', () => expect(all.some(p => p.kind === 'PK' && stems.get(p.key)!.text === 'Reed')).toBe(false));
  it('is never a street’s, for a large park', () => {
    const big = places(200).map(p => ({ ...p, large: true }));
    expect([...placeStems(big, namer()).values()].some(s => s.from === 'street')).toBe(false);
  });
  it('seldom changes when another place comes or goes', () => {
    const few = places(300), was = placeStems(few, namer()), now = placeStems(few.filter(p => p.key !== 'p7'), namer());
    expect(few.filter(p => p.key !== 'p7' && was.get(p.key)!.text !== now.get(p.key)!.text).length).toBeLessThan(5);
  });
});

describe('a place’s name', () => {
  const person: PlaceStem = { text: 'Delgado', from: 'person' };
  it('goes by what it’s for, and is the same each time', () => {
    for (const use of LOT_USES) {
      const name = placeName(use, person);
      expect(placeName(use, person), use).toBe(name);
      if (['field', 'pasture', 'orchard', 'farmhouse'].includes(use)) expect(name, use).toBeUndefined();
      else expect(name, use).toContain('Delgado');
    }
    expect(placeName('fire-station', { ...person, number: 12 })).toBe('Fire Station 12');
  });
  it('never says a word twice', () => {
    for (const use of LOT_USES) for (const text of ['Reed Park', 'Oak Hill', 'Union Square', 'Kiln Commons', 'Old Forest', 'Furtado Center']) for (const from of ['district', 'word'] as const) {
      const words = (placeName(use, { text, from }) ?? '').toLowerCase().split(' ').map(w => w.replace(/s$/, ''));
      if (use === 'square' && text === 'Union Square') continue; // (a square has but one form)
      expect(new Set(words).size, words.join(' ')).toBe(words.length);
    }
  });
});
