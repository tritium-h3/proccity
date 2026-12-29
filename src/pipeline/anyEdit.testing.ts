// The checks of `anyEdit.ts`, a share of the decisions to each test file.
import { beforeAll, describe, expect, it } from 'vitest';
import type { CityDoc, RegionNode } from '../doc/types.js';
import { edited, edits, moreEdits, remade, smallCity } from './anyEdit.js';
import type { DroppedOverride } from './overrides.js';

const SWEEP = Number(import.meta.env.VITE_EDITS ?? 0);
/** without what isn't the city: the stages' numbers, and what blocks were made from */
const plain = (n: RegionNode): unknown => {
  const less = (o: object | undefined) => Object.fromEntries(Object.entries(o ?? {}).filter(([k, v]) => v !== undefined && k !== 'made' && !/Stats$|^stats$/.test(k)));
  return { ...n, data: less(n.data), dataStage: less(n.dataStage), children: n.children.map(plain) };
};
const declared = (d: CityDoc) => ({ overrides: [...d.overrides].sort((a, b) => a.id.localeCompare(b.id)), parameters: d.parameters });
/** the messages about the edit; a run that makes only some pieces can't yet judge the values made before it */
const told = (ds: DroppedOverride[]) => ds.filter(d => d.override.id === 'edit' || d.override.id.startsWith('parameters:')).map(d => JSON.stringify({ ...d, places: undefined })).sort();

export function anyEdit(share: number, of: number) {
  const city = smallCity(), mine = [...edits(city, SWEEP), ...moreEdits(city)].filter((_, i) => i % of === share);
  let start: unknown;
  beforeAll(() => { start = plain(city.tree); });
  describe('any edit comes out as making the whole city again', { timeout: 60_000 }, () => {
    it('has edits to make', () => expect(mine.length).toBeGreaterThan(15));
    for (const e of mine) it(`${e.name}: ${JSON.stringify(e.value)} on ${e.on}`, () => {
      const next = e.make(city), part = edited(city, next)!, whole = remade(next);
      expect(plain(part.doc.tree)).toEqual(plain(whole.doc.tree));
      expect(declared(part.doc)).toEqual(declared(whole.doc));
      expect(told(part.result.dropped)).toEqual(told(whole.result.dropped));
      // and undone it's as it was: a value that held nowhere is gone already, and left nothing behind
      const back = edited(part.doc, { ...part.doc, overrides: city.overrides, parameters: city.parameters });
      expect(plain((back ?? part).doc.tree)).toEqual(start);
    });
  });
}
