import { describe, expect, it } from 'vitest';
import { checkParams, templateById } from '../templates/registry.js';
import { checkContext } from '../templates/footprint.js';
import { decode, encode, fit, footprintOf, initialState, PRESETS, variants } from './state.js';

describe('bench state', () => {
  it('round-trips through the URL', () => {
    const s = { ...initialState(templateById('house')), width: 14.5, skew: -3, plinth: 1.2, view: 'top' as const, grid: true, draw: 7 };
    s.params = { ...s.params, stories: 3, ridge: 'across', roof: 'mansard', lowerPitch: 70, upperPitch: 20, breakHeight: 2.6 };
    delete s.params.pitch;
    s.node = '0.1.2'; s.vary = 'roof';
    s.context = PRESETS.find(x => x.id === 'corner')!.make(footprintOf(s));
    expect(decode(encode(s))).toEqual(s);
  });

  it('falls back to defaults for anything missing or invalid', () => {
    const s = decode('?t=castle&w=abc&skew=40&f=street-L:6,inside:0,open:1,open:1&view=sideways&p=stories:9,turrets:4');
    const d = initialState();
    expect(s.template).toBe(d.template);
    expect(s.width).toBe(d.width);
    expect(s.skew).toBe(5); // clamped
    expect(s.context).toEqual(d.context);
    expect(s.view).toBe('corner');
    expect(Object.keys(s.params)).toEqual(Object.keys(d.params));
  });

  it('draws valid variants, the same for the same draw', () => {
    const t = templateById('house')!, s = initialState(t), fp = footprintOf(s);
    const a = variants(t, fp, s.context, 3), b = variants(t, fp, s.context, 3);
    expect(a).toEqual(b);
    expect(a.params).toHaveLength(12);
    for (const p of a.params) {
      expect(checkParams(t.params, p)).toBeNull();
      expect(t.validate?.(p, fp, s.context) ?? null).toBeNull();
    }
    expect(variants(t, fp, s.context, 4)).not.toEqual(a);
  });

  it('can vary one choice, keeping the rest', () => {
    const t = templateById('house')!, s = initialState(t), fp = footprintOf(s);
    const { params } = variants(t, fp, s.context, 2, 12, { ...s.params, stories: 3 }, 'roof');
    expect(new Set(params.map(p => p.roof)).size).toBeGreaterThan(1);
    for (const p of params) expect(p.stories).toBe(3);
  });
});

describe('fitting the footprint', () => {
  it('keeps the footprint within the template, following its parameters', () => {
    const t = templateById('house')!;
    const s = { ...initialState(t), width: 28, depth: 20 }; // fine with the ridge along the front
    expect(fit(s)).toBe(s);
    const turned = fit({ ...s, params: { ...s.params, ridge: 'across' } });
    expect(turned.width).toBe(t.size(turned.params).width[1]); // 28 m wide is now the span
    expect(turned.depth).toBe(20);
  });

  it('fits a footprint from the URL', () => {
    expect(decode('?t=house&d=80').depth).toBe(templateById('house')!.size({ ridge: 'along' }).depth[1]);
  });
});

describe('contexts', () => {
  it('every preset is a valid context on every template\'s sample', () => {
    for (const p of PRESETS) for (const id of ['massing', 'house', 'barrier']) {
      const s = initialState(templateById(id)), fp = footprintOf(s);
      expect(checkContext(p.make(fp), fp), `${p.id} on ${id}`).toBeNull();
    }
  });

  it('moves entrances along a side that shrinks, and drops those that no longer fit', () => {
    const t = templateById('house')!, s = { ...initialState(t), width: 20 };
    s.context = { ...s.context, entrances: [{ side: 0, left: 17, right: 18, low: 0, high: 2.1, kind: 'pedestrian', main: true }, { side: 0, left: 1, right: 6, low: 0, high: 2.3, kind: 'vehicle', main: false }] };
    const f = fit({ ...s, width: 4.5 });
    expect(f.context.entrances).toHaveLength(1);
    expect(f.context.entrances[0].right).toBeLessThanOrEqual(4.5);
    expect(f.context.entrances[0].right - f.context.entrances[0].left).toBeCloseTo(1);
  });
});
