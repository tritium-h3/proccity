import { describe, it, expect, vi } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import type { RegionNode } from '../doc/types.js';
import { CityDocError } from '../doc/validate.js';
import { cityToJson, importCity, importCityAndSave } from './file.js';

const doc = createCityDoc({ name: 'My City', stages: [], seed: 1, now: '2026-11-20T00:00:00.000Z', id: 'orig' });

describe('JSON files', () => {
  it('imports an exported city under a new id', () => {
    const out = importCity(cityToJson(doc), 'new', '2026-11-21T00:00:00.000Z');
    expect(out).toEqual({ ...doc, id: 'new', modifiedAt: '2026-11-21T00:00:00.000Z' });
  });

  it('refuses broken and foreign files without saving anything', async () => {
    const save = vi.fn(async () => {});
    await expect(importCityAndSave('{not json', { stages: [], save, newId: 'n', now: 't' })).rejects.toThrow(CityDocError);
    const old = JSON.stringify({ ...doc, format: 'proccity/0' });
    await expect(importCityAndSave(old, { stages: [], save, newId: 'n', now: 't' })).rejects.toThrow(CityDocError);
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a city whose stages have since changed, and saves nothing', async () => {
    const save = vi.fn(async () => {});
    await expect(importCityAndSave(cityToJson(doc), { stages: [{ id: 'new' }], save, newId: 'n', now: 't' })).rejects.toThrow(/older version/);
    expect(save).not.toHaveBeenCalled();
  });

  it('saves a valid import', async () => {
    const save = vi.fn(async () => {});
    const out = await importCityAndSave(cityToJson(doc), { stages: [], save, newId: 'n', now: 't' });
    expect(save).toHaveBeenCalledWith(out);
  });
});

describe('gzipped files', () => {
  it('writes a city in pieces, the same text as all at once', async () => {
    const { jsonPieces } = await import('./pack.js');
    const kid = (id: string, kind: string, children: RegionNode[] = []): RegionNode => ({ ...doc.tree, id, kind, attrs: { address: '1 “Elm” St' }, children });
    const tree = { ...doc.tree, data: undefined, children: [kid('site/a', 'block', [kid('site/a/l', 'lot', [kid('site/a/l/y', 'yard')]), kid('site/a/m', 'lot')]), kid('site/b', 'flat')] };
    for (const d of [doc, { ...doc, tree }]) expect([...jsonPieces(d)].join('')).toBe(JSON.stringify(d));
  });

  it('opens a gzipped city and a plain one alike', async () => {
    const { pack, unpackText } = await import('./pack.js');
    const gz = await pack(doc);
    expect(importCity(await unpackText(gz), 'n', 't')).toEqual({ ...doc, id: 'n', modifiedAt: 't' });
    expect(await unpackText(new TextEncoder().encode(cityToJson(doc)))).toBe(cityToJson(doc));
  });
});
