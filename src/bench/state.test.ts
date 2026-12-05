import { describe, expect, it } from 'vitest';
import { checkParams, templateById } from '../templates/registry.js';
import { decode, encode, fit, footprintOf, initialState, variants } from './state.js';

describe('bench state', () => {
  it('round-trips through the URL', () => {
    const s = { ...initialState(templateById('gable-house')), width: 14.5, skew: -3, plinth: 1.2, view: 'top' as const, grid: true, draw: 7 };
    s.params = { ...s.params, storeys: 3, ridge: 'across' };
    s.sides = ['front', 'approach', 'rear', 'interior'];
    expect(decode(encode(s))).toEqual(s);
  });

  it('falls back to defaults for anything missing or invalid', () => {
    const s = decode('?t=castle&w=abc&skew=40&sides=rear,rear,rear,rear&view=sideways&p=storeys:9,turrets:4');
    const d = initialState();
    expect(s.template).toBe(d.template);
    expect(s.width).toBe(d.width);
    expect(s.skew).toBe(5); // clamped
    expect(s.sides).toEqual(d.sides);
    expect(s.view).toBe('corner');
    expect(Object.keys(s.params)).toEqual(Object.keys(d.params));
  });

  it('draws valid variants, the same for the same draw', () => {
    const t = templateById('gable-house')!, s = initialState(t), fp = footprintOf(s);
    const a = variants(t, fp, s.sides, 3), b = variants(t, fp, s.sides, 3);
    expect(a).toEqual(b);
    expect(a.params).toHaveLength(12);
    for (const p of a.params) {
      expect(checkParams(t.params, p)).toBeNull();
      expect(t.validate?.(p, fp, s.sides) ?? null).toBeNull();
    }
    expect(variants(t, fp, s.sides, 4)).not.toEqual(a);
  });
});

describe('fitting the footprint', () => {
  it('keeps the footprint within the template, following its parameters', () => {
    const t = templateById('gable-house')!;
    const s = { ...initialState(t), width: 28, depth: 20 }; // fine with the ridge along the front
    expect(fit(s)).toBe(s);
    const turned = fit({ ...s, params: { ...s.params, ridge: 'across' } });
    expect(turned.width).toBe(t.size(turned.params).width[1]); // 28 m wide is now the span
    expect(turned.depth).toBe(20);
  });

  it('fits a footprint from the URL', () => {
    expect(decode('?t=gable-house&d=80').depth).toBe(templateById('gable-house')!.size({ ridge: 'along' }).depth[1]);
  });
});
