// The bench's state, all of it in the URL so a link reproduces what was on screen (and a
// headless screenshot can check a template). Pure.

import type { Settings } from '../doc/types.js';
import type { SettingsSchema } from '../stages/types.js';
import { checkContext, sampleFootprint, sideLength } from '../templates/footprint.js';
import { allParams, checkParams, defaultParams, drawParams, normalize } from '../templates/params.js';
import { templateById, TEMPLATES } from '../templates/registry.js';
import { ENTRANCE_KINDS, type Context, type Entrance, type EntranceKind, type Footprint, type Template } from '../templates/types.js';

export type View = 'corner' | 'front' | 'side' | 'top';
export const VIEWS: View[] = ['corner', 'front', 'side', 'top'];

export interface BenchState {
  template: string;
  params: Settings;
  width: number;
  depth: number;
  /** degrees off square, ±5 */
  skew: number;
  /** what each side faces, and the entrances */
  context: Context;
  plinth: number;
  view: View;
  /** show variants instead of the one */
  grid: boolean;
  /** which set of variants: the bench's own random stream, never a template's */
  draw: number;
  /** the derivation node shown in the panel: child indices from the root, '' for the root */
  node: string;
  /** the choice the variants vary (keeping every other parameter), or '' for all of them */
  vary: string;
}

/** The footprint's own controls, in the stages' settings format so the panel builds them. */
export const FOOTPRINT_FIELDS: SettingsSchema = [
  { key: 'width', label: 'Width (along side 1)', type: 'number', min: 0.3, max: 80, step: 0.1, default: 12, unit: 'm' },
  { key: 'depth', label: 'Depth', type: 'number', min: 0.3, max: 80, step: 0.1, default: 9, unit: 'm' },
  { key: 'skew', label: 'Skew', type: 'number', min: -5, max: 5, step: 0.5, default: 0, unit: '°' },
  { key: 'plinth', label: 'Ground falls by', type: 'number', min: 0, max: 3, step: 0.1, default: 0, unit: 'm', help: 'how far the ground drops below the ground floor at the lowest corner' },
];

const entrance = (fp: Footprint, side: number, at: number, width: number, kind: EntranceKind = 'pedestrian', main = false): Entrance[] => {
  const L = sideLength(fp, side);
  if (L < width + 0.6) return [];
  const left = Math.min(Math.max(0.3, L * at - width / 2), L - 0.3 - width);
  return [{ side, left: round(left), right: round(left + width), low: 0, high: kind === 'vehicle' ? 2.3 : 2.1, kind, main }];
};
const round = (v: number) => Math.round(v * 100) / 100;

/** Contexts to start from, set up for a footprint. */
export const PRESETS: { id: string; label: string; make(fp: Footprint): Context }[] = [
  { id: 'suburban', label: 'Suburban', make: fp => ({
    sides: [{ facing: 'street-L', distance: 6 }, { facing: 'neighbor', distance: 2 }, { facing: 'neighbor', distance: 12 }, { facing: 'neighbor', distance: 2 }],
    entrances: entrance(fp, 0, 0.5, 1, 'pedestrian', true),
  }) },
  { id: 'corner', label: 'Corner lot', make: fp => ({
    sides: [{ facing: 'street-L', distance: 6 }, { facing: 'street-L', distance: 3 }, { facing: 'neighbor', distance: 10 }, { facing: 'neighbor', distance: 2 }],
    entrances: [...entrance(fp, 0, 0.5, 1, 'pedestrian', true), ...entrance(fp, 1, 0.65, 2.6, 'vehicle'), ...entrance(fp, 2, 0.3, 0.9)],
  }) },
  { id: 'row', label: 'Town-core row', make: fp => ({
    sides: [{ facing: 'street-C', distance: 0 }, { facing: 'neighbor', distance: 0 }, { facing: 'neighbor', distance: 6 }, { facing: 'neighbor', distance: 0 }],
    entrances: [...entrance(fp, 0, 0.3, 1.6, 'pedestrian', true), ...entrance(fp, 0, 0.82, 0.9)],
  }) },
  { id: 'rural', label: 'Rural', make: fp => ({
    sides: [{ facing: 'street-L', distance: 15 }, { facing: 'open', distance: 20 }, { facing: 'open', distance: 25 }, { facing: 'open', distance: 20 }],
    entrances: [...entrance(fp, 0, 0.4, 1, 'pedestrian', true), ...entrance(fp, 1, 0.5, 3, 'vehicle')],
  }) },
];

export function initialState(t: Template = TEMPLATES[0]): BenchState {
  const fp = sampleFootprint(t.sample.width, t.sample.depth);
  return { template: t.id, params: defaultParams(t.params), width: t.sample.width, depth: t.sample.depth, skew: 0, context: PRESETS[0].make(fp), plinth: 0, view: 'corner', grid: false, draw: 1, node: '', vary: '' };
}

export const footprintOf = (s: BenchState): Footprint => sampleFootprint(s.width, s.depth, s.skew);

/** The footprint fields, their width and depth ranges the template's. */
export function footprintFields(t: Template, params: Settings): SettingsSchema {
  const size = t.size(params);
  return FOOTPRINT_FIELDS.map(f => f.type === 'number' && (f.key === 'width' || f.key === 'depth')
    ? { ...f, min: size[f.key][0], max: size[f.key][1] } : f);
}

/** The state with its footprint pulled inside what its template can be built on, and its
 *  entrances inside their sides (moved along, or dropped if the side's too short). */
export function fit(s: BenchState): BenchState {
  const t = templateById(s.template);
  if (!t) return s;
  // A change of choice brings in its alternative's parameters and drops the old one's.
  const params = normalize(t.params, s.params);
  if (JSON.stringify(params) !== JSON.stringify(s.params)) s = { ...s, params };
  if (s.vary && !allParams(t.params).some(f => f.key === s.vary && f.type === 'choice')) s = { ...s, vary: '' };
  const size = t.size(s.params);
  const width = clamp(s.width, ...size.width), depth = clamp(s.depth, ...size.depth);
  const fp = sampleFootprint(width, depth, s.skew);
  let moved = false;
  const entrances = s.context.entrances.flatMap(e => {
    const L = sideLength(fp, e.side), w = e.right - e.left;
    if (e.left >= 0 && e.right <= L + 1e-6) return [e];
    moved = true;
    if (w > L) return [];
    const left = round(clamp(e.left, 0, L - w));
    return [{ ...e, left, right: round(left + w) }];
  });
  if (width === s.width && depth === s.depth && !moved) return s;
  return { ...s, width, depth, context: moved ? { ...s.context, entrances } : s.context };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function parseValue(schema: SettingsSchema, key: string, raw: string): Settings[string] | undefined {
  const f = allParams(schema).find(x => x.key === key);
  if (!f) return undefined;
  if (f.type === 'number') { const n = Number(raw); return Number.isFinite(n) ? clamp(n, f.min, f.max) : undefined; }
  if (f.type === 'boolean') return raw === 'true';
  if (f.type === 'choice') return f.options.some(o => o.value === raw) ? raw : undefined;
  return raw;
}

export function encode(s: BenchState): string {
  const q = new URLSearchParams();
  q.set('t', s.template);
  q.set('p', Object.entries(s.params).map(([k, v]) => `${k}:${v}`).join(','));
  q.set('w', String(s.width)); q.set('d', String(s.depth)); q.set('skew', String(s.skew));
  q.set('f', s.context.sides.map(x => `${x.facing}:${x.distance}`).join(','));
  q.set('e', s.context.entrances.map(e => [e.side, e.left, e.right, e.low, e.high, e.kind[0], e.main ? 1 : 0].join(':')).join(','));
  q.set('plinth', String(s.plinth)); q.set('view', s.view);
  if (s.grid) { q.set('grid', '1'); q.set('draw', String(s.draw)); }
  if (s.grid && s.vary) q.set('vary', s.vary);
  if (s.node) q.set('n', s.node);
  return `?${q.toString()}`;
}

/** Anything missing or invalid falls back to the template's defaults. */
export function decode(search: string): BenchState {
  const q = new URLSearchParams(search);
  const t = templateById(q.get('t') ?? '') ?? TEMPLATES[0];
  const s = initialState(t);
  for (const pair of (q.get('p') ?? '').split(',')) {
    const i = pair.indexOf(':');
    if (i < 0) continue;
    const v = parseValue(t.params, pair.slice(0, i), pair.slice(i + 1));
    if (v !== undefined) s.params[pair.slice(0, i)] = v;
  }
  const num = (key: string, field: string, fallback: number) => {
    const v = q.get(key);
    return v === null ? fallback : (parseValue(FOOTPRINT_FIELDS, field, v) as number | undefined) ?? fallback;
  };
  s.width = num('w', 'width', s.width); s.depth = num('d', 'depth', s.depth);
  s.skew = num('skew', 'skew', s.skew); s.plinth = num('plinth', 'plinth', s.plinth);
  if (q.has('f')) {
    const ctx: Context = {
      sides: (q.get('f') ?? '').split(',').map(x => { const [facing, d] = x.split(':'); return { facing: facing as Context['sides'][number]['facing'], distance: Number(d) }; }),
      entrances: (q.get('e') ?? '').split(',').filter(Boolean).map(x => {
        const [side, left, right, low, high, kind, main] = x.split(':');
        return { side: Number(side), left: Number(left), right: Number(right), low: Number(low), high: Number(high), kind: ENTRANCE_KINDS.find(k => k[0] === kind) ?? ('?' as EntranceKind), main: main === '1' };
      }),
    };
    // Entrances off their sides are moved on by fit; anything else wrong falls back.
    const fp = sampleFootprint(400, 400);
    if (!checkContext(ctx, fp)) s.context = ctx;
  }
  const view = q.get('view') as View;
  if (VIEWS.includes(view)) s.view = view;
  s.grid = q.get('grid') === '1';
  const draw = Number(q.get('draw'));
  if (Number.isInteger(draw) && draw > 0) s.draw = draw;
  s.vary = q.get('vary') ?? '';
  const node = q.get('n') ?? '';
  if (/^\d+(\.\d+)*$/.test(node)) s.node = node;
  return fit(s);
}

function mulberry32(a: number) {
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const benchRng = (seed: number) => mulberry32(seed * 7919 + 17);

/** Random parameter sets drawn by the choices' weights, keeping those it can build on this
 *  footprint: all of them, or only one choice and what hangs under it (`vary`, the rest from
 *  `base`). The bench's randomness: templates never see it. */
export function variants(t: Template, fp: Footprint, context: Context, draw: number, count = 12, base: Settings = {}, vary = ''): { params: Settings[]; skipped: number } {
  const rng = benchRng(draw), out: Settings[] = [];
  let skipped = 0;
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    const p = drawParams(t.params, rng, base, vary ? new Set([vary]) : undefined);
    if (checkParams(t.params, p) || t.validate?.(p, fp, context)) { skipped++; continue; }
    out.push(p);
  }
  return { params: out, skipped };
}
