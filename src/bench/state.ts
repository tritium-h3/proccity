// The bench's state, all of it in the URL so a link reproduces what was on screen (and a
// headless screenshot can check a template). Pure.

import type { Settings } from '../doc/types.js';
import type { SettingsSchema } from '../stages/types.js';
import { checkSides, sampleFootprint } from '../templates/footprint.js';
import { checkParams, defaultParams, templateById, TEMPLATES } from '../templates/registry.js';
import { SIDE_ROLES, type Footprint, type Sides, type Template } from '../templates/types.js';

export type View = 'corner' | 'front' | 'side' | 'top';
export const VIEWS: View[] = ['corner', 'front', 'side', 'top'];

export interface BenchState {
  template: string;
  params: Settings;
  width: number;
  depth: number;
  /** degrees off square, ±5 */
  skew: number;
  sides: Sides;
  plinth: number;
  view: View;
  /** show variants instead of the one */
  grid: boolean;
  /** which set of variants: the bench's own random stream, never a template's */
  draw: number;
}

export const PLAIN_SIDES: Sides = ['front', 'interior', 'rear', 'interior'];

/** The footprint's own controls, in the stages' settings format so the panel builds them. */
export const FOOTPRINT_FIELDS: SettingsSchema = [
  { key: 'width', label: 'Width (along the front)', type: 'number', min: 0.3, max: 80, step: 0.1, default: 12, unit: 'm' },
  { key: 'depth', label: 'Depth', type: 'number', min: 0.3, max: 80, step: 0.1, default: 9, unit: 'm' },
  { key: 'skew', label: 'Skew', type: 'number', min: -5, max: 5, step: 0.5, default: 0, unit: '°' },
  { key: 'plinth', label: 'Ground falls by', type: 'number', min: 0, max: 3, step: 0.1, default: 0, unit: 'm', help: 'how far the ground drops below the ground floor at the lowest corner' },
];
export const SIDE_FIELDS: SettingsSchema = [0, 1, 2, 3].map(i => ({
  key: `side${i}`, label: ['Side 1 (at the front edge)', 'Side 2', 'Side 3', 'Side 4'][i], type: 'choice' as const, default: PLAIN_SIDES[i],
  options: SIDE_ROLES.map(r => ({ value: r, label: r[0].toUpperCase() + r.slice(1) })),
}));

export function initialState(t: Template = TEMPLATES[0]): BenchState {
  return { template: t.id, params: defaultParams(t.params), width: t.sample.width, depth: t.sample.depth, skew: 0, sides: [...PLAIN_SIDES], plinth: 0, view: 'corner', grid: false, draw: 1 };
}

export const footprintOf = (s: BenchState): Footprint => sampleFootprint(s.width, s.depth, s.skew);

/** The footprint fields, their width and depth ranges the template's. */
export function footprintFields(t: Template, params: Settings): SettingsSchema {
  const size = t.size(params);
  return FOOTPRINT_FIELDS.map(f => f.type === 'number' && (f.key === 'width' || f.key === 'depth')
    ? { ...f, min: size[f.key][0], max: size[f.key][1] } : f);
}

/** The state with its footprint pulled inside what its template can be built on. */
export function fit(s: BenchState): BenchState {
  const t = templateById(s.template);
  if (!t) return s;
  const size = t.size(s.params);
  const width = clamp(s.width, ...size.width), depth = clamp(s.depth, ...size.depth);
  return width === s.width && depth === s.depth ? s : { ...s, width, depth };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function parseValue(schema: SettingsSchema, key: string, raw: string): Settings[string] | undefined {
  const f = schema.find(x => x.key === key);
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
  q.set('sides', s.sides.join(',')); q.set('plinth', String(s.plinth)); q.set('view', s.view);
  if (s.grid) { q.set('grid', '1'); q.set('draw', String(s.draw)); }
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
  const sides = (q.get('sides') ?? '').split(',');
  if (!checkSides(sides)) s.sides = sides as Sides;
  const view = q.get('view') as View;
  if (VIEWS.includes(view)) s.view = view;
  s.grid = q.get('grid') === '1';
  const draw = Number(q.get('draw'));
  if (Number.isInteger(draw) && draw > 0) s.draw = draw;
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

/** Random parameter sets from a template's ranges, keeping those it can build on this
 *  footprint. The bench's randomness: templates never see it. */
export function variants(t: Template, fp: Footprint, sides: Sides, draw: number, count = 12): { params: Settings[]; skipped: number } {
  const rng = mulberry32(draw * 7919 + 17), out: Settings[] = [];
  let skipped = 0;
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    const p: Settings = {};
    for (const f of t.params) {
      if (f.type === 'number') p[f.key] = Number((f.min + f.step * Math.floor(rng() * (Math.round((f.max - f.min) / f.step) + 1))).toFixed(6));
      else if (f.type === 'choice') p[f.key] = f.options[Math.floor(rng() * f.options.length)].value;
      else if (f.type === 'boolean') p[f.key] = rng() < 0.5;
      else p[f.key] = f.default;
    }
    if (checkParams(t.params, p) || t.validate?.(p, fp, sides)) { skipped++; continue; }
    out.push(p);
  }
  return { params: out, skipped };
}
