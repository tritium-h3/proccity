// The checks of `anyEdit.ts`, a share of the decisions to each test file.
import { beforeAll, describe, expect, it } from 'vitest';
import { edits, moreEdits, smallCity } from './anyEdit.js';
import { declared, edited, plain, remade, told } from './testing.js';

const SWEEP = Number(import.meta.env.VITE_EDITS ?? 0);
export function anyEdit(share: number, of: number) {
  const city = smallCity(), mine = [...edits(city, SWEEP), ...moreEdits(city)].filter((_, i) => i % of === share);
  let start: unknown;
  beforeAll(() => { start = plain(city.tree); });
  describe('any edit comes out as making the whole city again', { timeout: 60_000 }, () => {
    it('has edits to make', () => expect(mine.length).toBeGreaterThan(15));
    for (const e of mine) it(`${e.name}: ${JSON.stringify(e.value)} on ${e.on}`, () => {
      const next = e.make(city), part = edited(city, next)!, whole = remade(next, city);
      expect(plain(part.doc.tree)).toEqual(plain(whole.doc.tree));
      expect(declared(part.doc)).toEqual(declared(whole.doc));
      expect(told(part.result)).toEqual(told(whole.result));
      // and undone it's as it was: a value that held nowhere is gone already, and left nothing behind
      const back = edited(part.doc, { ...part.doc, overrides: city.overrides, parameters: city.parameters });
      expect(plain((back ?? part).doc.tree)).toEqual(start);
    });
  });
}
