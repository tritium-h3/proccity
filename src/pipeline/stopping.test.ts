import { expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { editStateOf, madeThrough } from '../editor/history.js';
import { STAGES } from '../stages/index.js';
import { declared, edited, gather, on, plain, remade } from './testing.js';

// Working back in a finished city: a stage is changed while looking at it, which leaves the later ones waiting, and they're
// made when they're gone to. What users set on their pieces is kept meanwhile.
it('a city stopped at a stage and gone on with is the one made in one go', () => {
  const last = STAGES.length - 1, at = STAGES.findIndex(s => s.id === 'subdistricts');
  const base = remade({ ...createCityDoc({ name: 'stop', seed: 4, now: 'n', id: 'o', size: 3000, stages: STAGES }), generatedThrough: last }).doc;
  const pinned = remade({ ...base, overrides: [on(gather(base.tree, 'block').at(-1)!, { 'block.zone': 'HO' }, 'zone')] }).doc;
  const next = { ...pinned, stages: pinned.stages.map((s, i) => (i === at ? { ...s, seedOffset: 1 } : s)) };
  const through = madeThrough(editStateOf(pinned), next, at, STAGES);
  expect(through).toBe(at);
  const stopped = edited(pinned, { ...next, generatedThrough: through })!.doc;
  expect(gather(stopped.tree, 'block')).toEqual([]);
  expect(declared(stopped)).toEqual(declared(pinned));
  const on2 = edited(stopped, { ...stopped, generatedThrough: last })!.doc, whole = remade(next).doc;
  expect(plain(on2.tree)).toEqual(plain(whole.tree));
  expect(declared(on2)).toEqual(declared(whole));
}, 120_000);
