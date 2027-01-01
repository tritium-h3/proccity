import { first, NOTHING, together } from '../pipeline/run.js';
import { describe, it, expect } from 'vitest';
import type { Override } from '../doc/types.js';
import { FAKE_STAGES as STAGES } from '../stages/testing.js';
import { History, madeThrough, runBetween, setAfter, type EditState } from './history.js';

const base = (): EditState => ({
  seed: 1, site: { size: 2000 }, generatedThrough: 1, overrides: [],
  parameters: { cells: 6 }, stages: [{ id: 'fake-grid', seedOffset: 0 }, { id: 'fake-split', seedOffset: 0 }],
});
const withCells = (n: number): EditState => {
  const s = base();
  s.parameters.cells = n;
  return s;
};
const O: Override = { id: 'o1', stage: 'fake-grid', kind: 'cell', anchor: [5, 5], settings: { color: 'violet' }, createdAt: '2026-11-20T00:00:00.000Z' };

describe('History', () => {
  it('undoes and redoes', () => {
    const h = new History(base());
    h.push(withCells(4));
    h.push(withCells(8));
    expect(h.undo()?.parameters.cells).toBe(4);
    expect(h.undo()?.parameters.cells).toBe(6);
    expect(h.canUndo).toBe(false);
    expect(h.undo()).toBeNull();
    expect(h.redo()?.parameters.cells).toBe(4);
    expect(h.current.parameters.cells).toBe(4);
  });

  it('clears redo on a new push', () => {
    const h = new History(base());
    h.push(withCells(4));
    h.undo();
    h.push(withCells(9));
    expect(h.canRedo).toBe(false);
    expect(h.redo()).toBeNull();
  });

  it('coalesces consecutive pushes with the same key', () => {
    const h = new History(base());
    h.push(withCells(7), 'cells');
    h.push(withCells(8), 'cells');
    h.push(withCells(9), 'cells');
    expect(h.undo()?.parameters.cells).toBe(6);
  });

  it('restores an override dropped by the undone edit exactly', () => {
    const a = { ...base(), overrides: [O] };
    const h = new History(a);
    h.push({ ...a, site: { size: 10 }, overrides: [] });
    expect(h.undo()?.overrides).toEqual([O]);
  });

  it('does not alias stored states', () => {
    const s = base();
    const h = new History(s);
    s.parameters.cells = 99;
    expect(h.current.parameters.cells).toBe(6);
  });
});

const regenerateFrom = (...x: Parameters<typeof runBetween>) => first(runBetween(...x));
describe('runBetween', () => {
  it('regenerates nothing for a rename (a display-only setting)', () => {
    const stages = STAGES.map(st => st.id === 'fake-grid' ? { ...st, overridable: { cell: [{ key: 'name', label: 'Name', type: 'text' as const, default: '', display: true }, { key: 'color', label: 'Color', type: 'choice' as const, default: 'red', options: [{ value: 'violet', label: 'v' }] }] } } : st);
    const rename: Override = { ...O, id: 'o2', settings: { name: 'Berkowitz Building' } };
    expect(regenerateFrom(base(), { ...base(), overrides: [rename] }, stages)).toBeNull();
    expect(regenerateFrom(base(), { ...base(), overrides: [O] }, stages)).toBe(0);
  });
  it('regenerates everything when the stems or Familiarity change', () => {
    const b = base(); b.site = { ...b.site, stems: ['Union'] };
    expect(regenerateFrom(base(), b, STAGES)).toBe(0);
    const c = base(); c.site = { ...c.site, familiarity: 0.9 };
    expect(regenerateFrom(base(), c, STAGES)).toBe(0);
  });
  it('rebuilds everything when the seed or site changes', () => {
    expect(regenerateFrom(base(), { ...base(), seed: 2 }, STAGES)).toBe(0);
    expect(regenerateFrom(base(), { ...base(), site: { size: 900 } }, STAGES)).toBe(0);
  });
  it('starts at the changed stage', () => {
    const b = base();
    b.parameters.heightLimit = 90;
    expect(regenerateFrom(base(), b, STAGES)).toBe(1);
    const r = base();
    r.stages[1].seedOffset = 1;
    expect(regenerateFrom(base(), r, STAGES)).toBe(1);
  });
  it('starts at an override’s stage when overrides change', () => {
    expect(regenerateFrom(base(), { ...base(), overrides: [O] }, STAGES)).toBe(0);
    expect(regenerateFrom({ ...base(), overrides: [O] }, { ...base(), overrides: [{ ...O, settings: { color: 'red' } }] }, STAGES)).toBe(0);
  });
  it('generates or prunes when generatedThrough moves', () => {
    expect(regenerateFrom({ ...base(), generatedThrough: 0 }, base(), STAGES)).toBe(1);
    expect(regenerateFrom(base(), { ...base(), generatedThrough: 0 }, STAGES)).toBe(1);
  });
  it('returns null when nothing changed', () => {
    expect(regenerateFrom(base(), base(), STAGES)).toBeNull();
  });
});

describe('together', () => {
  it('keeps what an unapplied earlier edit was to make when a later one overtakes it', () => {
    // 6→8 cells (from 0) still in flight, then a height edit (from 1): must rebuild from 0.
    expect(together({ ...NOTHING, site: 0 }, { ...NOTHING, site: 1 })).toEqual({ ...NOTHING, site: 0 });
    expect(together(NOTHING, { ...NOTHING, site: 1 })).toEqual({ ...NOTHING, site: 1 });
    expect(together({ ...NOTHING, block: 6 }, { ...NOTHING, site: 8 })).toEqual({ site: 8, block: 6 });
  });
});

describe('History.depth (review: Important 3)', () => {
  it('tracks how many undo steps exist', () => {
    const h = new History(base());
    expect(h.depth).toBe(0);
    h.push(withCells(4));
    expect(h.depth).toBe(1);
    h.push(withCells(5));
    h.undo();
    expect(h.depth).toBe(1);
  });
});

describe('setAfter', () => {
  it('is what’s set on later stages’ pieces, not on this one’s, earlier ones’ or a retired stage’s', () => {
    const later: Override = { ...O, id: 'o2', stage: 'fake-split', kind: 'room' }, odd: Override = { ...O, id: 'o3', stage: 'retired' };
    expect(setAfter({ overrides: [O, later, odd] }, 0, STAGES)).toEqual([later]);
  });
});

describe('madeThrough', () => {
  const rerolled = (i: number): EditState => { const s = base(); s.stages[i].seedOffset = 1; return s; };
  it('makes a change to the whole city only through the stage shown', () => {
    expect(madeThrough(base(), rerolled(0), 0, STAGES)).toBe(0);
    expect(madeThrough(base(), rerolled(0), 1, STAGES)).toBe(1);
  });
  it('keeps what comes before the change, looking on from earlier still', () => {
    expect(madeThrough(base(), rerolled(1), -1, STAGES)).toBe(0);
  });
  it('never goes past what was made', () => {
    expect(madeThrough({ ...base(), generatedThrough: 0 }, rerolled(0), 1, STAGES)).toBe(0);
  });
  it('leaves all made where nothing is made again', () => {
    expect(madeThrough(base(), base(), 0, STAGES)).toBe(1);
  });
});

describe('History and the stages', () => {
  it('keeps nothing of how far the city was made', () => {
    const h = new History(base());
    h.push(withCells(4));
    expect(h.undo()).not.toHaveProperty('generatedThrough');
    expect(h.redo()).not.toHaveProperty('generatedThrough');
  });
});

describe('putting one name back as it was', () => {
  it('undoes a change spread over a block, and nothing else', async () => {
    const { heldOf, putBack } = await import('./history.js');
    const o = (id: string, settings: Override['settings']): Override => ({ id, stage: 's', kind: 'lot', anchor: [0, 0], settings, createdAt: 't' });
    const s = { overrides: [o('lot', { h: 14, w: 1 }), o('other', { h: 9 })], parameters: { h: 3 } as EditState['parameters'] }, was = heldOf(s, 'h');
    // moved up to the block, which clears the other's; and something else set since
    const now = { overrides: [o('lot', { w: 2 }), o('block', { h: 14 }), o('new', { w: 5 })], parameters: { z: 1 } as EditState['parameters'] };
    putBack(now, 'h', was);
    expect(now.overrides).toEqual([o('lot', { w: 2, h: 14 }), o('new', { w: 5 }), o('other', { h: 9 })]);
    expect(now.parameters).toEqual({ z: 1, h: 3 });
  });
});
