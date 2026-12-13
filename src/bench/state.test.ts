import { describe, expect, it } from 'vitest';
import { derive, nodes } from '../levels/derive.js';
import { checkContext } from '../levels/footprint.js';
import { startOf } from '../levels/library.js';
import { decisionsBelow, decode, encode, fit, footprintOf, initialState, LOT, PRESETS, variants, type BenchState } from './state.js';

const lotOf = (s: BenchState) => ({ footprint: footprintOf(s), context: s.context, height: s.height, plinth: s.plinth, given: s.given });

describe('bench state', () => {
  it('round-trips through the URL', () => {
    const s = { ...initialState(startOf('building')), width: 14.5, skew: -3, height: 11.5, plinth: 1.2, view: 'top' as const, grid: true, draw: 7, node: '1.2', vary: '1' };
    s.decisions = { 'building.style': 'second-empire', 'body.stories': 3, 'roof.lower-pitch': 72 };
    s.given = { 'roof.color': 'slate', 'body.stories': 2 };
    s.context = PRESETS.find(x => x.id === 'corner')!.make(footprintOf(s));
    expect(decode(encode(s))).toEqual(s);
  });

  it('tells the lot from the root node in the URL', () => {
    const s = initialState(startOf('building'));
    expect(s.node).toBe(LOT);
    expect(decode(encode(s)).node).toBe(LOT);
    expect(decode(encode({ ...s, node: '' })).node).toBe('');
  });

  it('keeps only given decisions named for a known level', () => {
    expect(decode('?start=building&given=building.style:craftsman,castle.moat:wide,roof.pitch:30').given).toEqual({ 'building.style': 'craftsman', 'roof.pitch': 30 });
  });

  it('variants keep the given decisions', () => {
    const t = startOf('building')!, s = { ...initialState(t), given: { 'building.style': 'craftsman' } };
    for (const d of variants(t, lotOf(s), 5).decisions) expect(['sage', 'brown', 'cream']).toContain(d['wall.color']);
  });

  it('falls back to defaults for anything missing or invalid', () => {
    const s = decode('?start=castle&w=abc&skew=40&f=street-L:6,inside:0,open:1,open:1&view=sideways&dec=stories:9,wall.color:sage');
    const d = initialState();
    expect(s.start).toBe(d.start);
    expect(s.width).toBe(d.width);
    expect(s.skew).toBe(5); // clamped
    expect(s.context).toEqual(d.context);
    expect(s.view).toBe('corner');
    expect(s.decisions).toEqual({ 'wall.color': 'sage' }); // a name that isn't level.value is dropped
  });

  it('draws variants that build, the same for the same draw', () => {
    const t = startOf('building')!, s = initialState(t), lot = lotOf(s);
    const a = variants(t, lot, 3), b = variants(t, lot, 3);
    expect(a).toEqual(b);
    expect(a.decisions).toHaveLength(12);
    for (const d of a.decisions) expect(() => derive(t.level, { ...lot, decisions: d })).not.toThrow();
    expect(variants(t, lot, 4)).not.toEqual(a);
  });

  it('can vary one node and what is below it, keeping the rest', () => {
    const t = startOf('building')!, s = initialState(t), lot = lotOf(s);
    const base = derive(t.level, { ...lot, decisions: { 'building.style': 'craftsman' } });
    const roof = [...nodes(base.tree)].find(n => n.rule === 'roof')!, keys = decisionsBelow(roof);
    expect(keys.has('roof.form')).toBe(true);
    const { decisions } = variants(t, lot, 2, 12, base.decisions, keys);
    expect(new Set(decisions.map(d => d['roof.form'])).size).toBeGreaterThan(1);
    for (const d of decisions) {
      expect(d['building.style']).toBe('craftsman');
      expect(d['body.stories']).toBe(base.decisions['body.stories']);
    }
  });
});

describe('fitting the lot', () => {
  it('keeps the footprint and height within the starting level\'s ranges', () => {
    const t = startOf('building')!;
    const s = fit({ ...initialState(t), width: 80, depth: 1, height: 99 });
    expect([s.width, s.depth, s.height]).toEqual([t.ranges.width[1], t.ranges.depth[0], t.ranges.height[1]]);
  });

  it('fits a footprint from the URL', () => {
    expect(decode('?start=building&d=80').depth).toBe(startOf('building')!.ranges.depth[1]);
  });
});

describe('contexts', () => {
  it('every preset is a valid context on every starting level\'s sample', () => {
    for (const p of PRESETS) for (const id of ['massing', 'building', 'barrier']) {
      const s = initialState(startOf(id)), fp = footprintOf(s);
      expect(checkContext(p.make(fp), fp), `${p.id} on ${id}`).toBeNull();
    }
  });

  it('moves entrances along a side that shrinks, and drops those that no longer fit', () => {
    const t = startOf('building')!, s = { ...initialState(t), width: 20 };
    s.context = { ...s.context, entrances: [{ side: 0, left: 17, right: 18, low: 0, high: 2.1, kind: 'pedestrian', main: true }, { side: 0, left: 1, right: 6, low: 0, high: 2.3, kind: 'vehicle', main: false }] };
    const f = fit({ ...s, width: 4.5 });
    expect(f.context.entrances).toHaveLength(1);
    expect(f.context.entrances[0].right).toBeLessThanOrEqual(4.5);
    expect(f.context.entrances[0].right - f.context.entrances[0].left).toBeCloseTo(1);
  });
});
