import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { parseCityDoc as validateDoc } from '../doc/validate.js';
import { generate } from '../pipeline/generate.js';
import type { Stage } from '../stages/types.js';
import { siteNaming } from './site.js';

const doc = (seed = 1) => createCityDoc({ name: 'A', seed, now: 'n', id: 'a', stages: [{ id: 'probe', defaults: {} }] });

describe('siteNaming', () => {
  it('draws the same stems from the seed when a city has none stored', () => {
    const a = siteNaming(doc()), b = siteNaming(doc());
    expect(a.stems).toHaveLength(12);
    expect(a.stems).toEqual(b.stems);
    expect(siteNaming(doc(2)).stems).not.toEqual(a.stems);
    expect(a.familiarity).toBe(0.35);
  });
  it('uses stored stems and familiarity', () => {
    const d = { ...doc(), site: { size: 10000, stems: ['Union'], familiarity: 0.8 } };
    expect(siteNaming(d)).toEqual({ stems: ['Union'], familiarity: 0.8 });
  });
  it('validates with and without stems', () => {
    const d = doc();
    expect(() => validateDoc(JSON.parse(JSON.stringify(d)))).not.toThrow();
    expect(() => validateDoc(JSON.parse(JSON.stringify({ ...d, site: { size: 10000, stems: ['A', 'B'], familiarity: 0.5 } })))).not.toThrow();
    expect(() => validateDoc(JSON.parse(JSON.stringify({ ...d, site: { size: 10000, stems: [3] } })))).toThrow();
  });
  it('hands stages a naming input', () => {
    let seen: unknown;
    const probe: Stage = { id: 'probe', title: 'Probe', settings: [], run: input => { seen = input.naming; return { children: new Map() }; } };
    generate({ doc: { ...doc(), generatedThrough: 0 }, fromStage: 0, stages: [probe] });
    const n = seen as { stems: string[]; familiarity: number; rng: () => number };
    expect(n.stems).toEqual(siteNaming(doc()).stems);
    expect(typeof n.rng()).toBe('number');
  });
});
