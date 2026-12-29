// The bench's state, all of it in the URL so a link reproduces what was on screen (and a
// headless screenshot can check a structure). Pure.

import { isLevel } from '../levels/city.js';
import type { SettingsSchema } from '../stages/types.js';
import { derive, isName, levelOf, nodes, Refusal, type DerivationNode } from '../levels/derive.js';
import { checkContext, sampleFootprint, sideLength } from '../levels/footprint.js';
import { LEVELS, startOf, STARTS } from '../levels/library.js';
import { ENTRANCE_KINDS, type Context, type Decision, type Decisions, type Entrance, type EntranceKind, type Footprint, type Start } from '../levels/types.js';

export type View = 'corner' | 'front' | 'side' | 'top';
export const VIEWS: View[] = ['corner', 'front', 'side', 'top'];

/** The panel's selection for the lot: the top-level context the structure is given. */
export const LOT = 'lot';

export interface BenchState {
  /** the level the structure starts from */
  start: string;
  width: number;
  depth: number;
  /** degrees off square, ±5 */
  skew: number;
  /** the volume's height: ground floor to the top of the envelope */
  height: number;
  /** what each side faces, and the entrances */
  context: Context;
  plinth: number;
  /** decisions stored (by name, level.value); the rest take their fallbacks */
  decisions: Decisions;
  /** decisions made above the structure, as the city would give them (a sub-district's style) */
  given: Decisions;
  view: View;
  /** show variants instead of the one */
  grid: boolean;
  /** which set of variants: the bench's own random stream */
  draw: number;
  /** what the panel shows: the lot (`LOT`, the top-level context), or a derivation node by child
   *  indices from the root ('' for the root) */
  node: string;
  /** the node whose decisions (with those below it) the variants redraw, or '' for all of them */
  vary: string;
}

/** The top-level context's own controls, in the stages' settings format so the panel builds
 *  them; width, depth and height take the starting level's ranges. */
export function footprintFields(t: Start): SettingsSchema {
  const r = t.ranges;
  return [
    { key: 'width', label: 'Width (along side 1)', type: 'number', min: r.width[0], max: r.width[1], step: 0.1, default: t.sample.width, unit: 'm' },
    { key: 'depth', label: 'Depth', type: 'number', min: r.depth[0], max: r.depth[1], step: 0.1, default: t.sample.depth, unit: 'm' },
    { key: 'skew', label: 'Skew', type: 'number', min: -5, max: 5, step: 0.5, default: 0, unit: '°' },
    { key: 'height', label: 'Height', type: 'number', min: r.height[0], max: r.height[1], step: 0.1, default: t.sample.height, unit: 'm', help: 'the volume it may use: ground floor to the top' },
    { key: 'plinth', label: 'Ground falls by', type: 'number', min: 0, max: 3, step: 0.1, default: 0, unit: 'm', help: 'how far the ground drops below the ground floor at the lowest corner' },
  ];
}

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

export function initialState(t: Start = STARTS[0]): BenchState {
  const fp = sampleFootprint(t.sample.width, t.sample.depth);
  return { start: t.level, width: t.sample.width, depth: t.sample.depth, skew: 0, height: t.sample.height, context: PRESETS[0].make(fp), plinth: 0, decisions: {}, given: {}, view: 'corner', grid: false, draw: 1, node: LOT, vary: '' };
}

export const footprintOf = (s: BenchState): Footprint => sampleFootprint(s.width, s.depth, s.skew);

/** The state with its footprint pulled inside what its starting level can be built on, and its
 *  entrances inside their sides (moved along, or dropped if the side's too short). */
export function fit(s: BenchState): BenchState {
  const t = startOf(s.start);
  if (!t) return s;
  const r = t.ranges, width = clamp(s.width, ...r.width), depth = clamp(s.depth, ...r.depth), height = clamp(s.height, ...r.height);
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
  if (width === s.width && depth === s.depth && height === s.height && !moved) return s;
  return { ...s, width, depth, height, context: moved ? { ...s.context, entrances } : s.context };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function parseNumber(schema: SettingsSchema, key: string, raw: string): number | undefined {
  const f = schema.find(x => x.key === key), n = Number(raw);
  return f?.type === 'number' && raw !== '' && Number.isFinite(n) ? clamp(n, f.min, f.max) : undefined;
}

export function encode(s: BenchState): string {
  const q = new URLSearchParams();
  q.set('start', s.start);
  const pairs = (d: Decisions) => Object.entries(d).map(([k, v]) => `${k}:${v}`).join(',');
  if (Object.keys(s.decisions).length) q.set('dec', pairs(s.decisions));
  if (Object.keys(s.given).length) q.set('given', pairs(s.given));
  q.set('w', String(s.width)); q.set('d', String(s.depth)); q.set('h', String(s.height)); q.set('skew', String(s.skew));
  q.set('f', s.context.sides.map(x => `${x.facing}:${x.distance}`).join(','));
  q.set('e', s.context.entrances.map(e => [e.side, e.left, e.right, e.low, e.high, e.kind[0], e.main ? 1 : 0].join(':')).join(','));
  q.set('plinth', String(s.plinth)); q.set('view', s.view);
  if (s.grid) { q.set('grid', '1'); q.set('draw', String(s.draw)); }
  if (s.grid && s.vary) q.set('vary', s.vary);
  if (s.node !== LOT) q.set('n', s.node);
  return `?${q.toString()}`;
}

/** A decision's value from text: a number, yes or no (`true`, `false`), else a choice. */
export const parseDecision = (raw: string): Decision =>
  raw === 'true' ? true : raw === 'false' ? false : raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw;

/** Anything missing or invalid falls back to the starting level's defaults. */
export function decode(search: string): BenchState {
  const q = new URLSearchParams(search);
  const t = startOf(q.get('start') ?? '') ?? STARTS[0];
  const s = initialState(t);
  // Decisions are taken as they are: the build replaces stored ones that no longer fit, and refuses
  // given ones it can't take.
  const read = (param: string, into: Decisions, known: (name: string) => boolean) => {
    for (const pair of (q.get(param) ?? '').split(',')) {
      const i = pair.indexOf(':'), key = pair.slice(0, i), raw = pair.slice(i + 1);
      if (i < 0 || !known(key)) continue;
      into[key] = parseDecision(raw);
    }
  };
  read('dec', s.decisions, isName);
  read('given', s.given, k => isName(k) && isLevel(levelOf(k), LEVELS));
  const fields = footprintFields(t);
  const num = (key: string, field: string, fallback: number) => {
    const v = q.get(key);
    return v === null ? fallback : parseNumber(fields, field, v) ?? fallback;
  };
  s.width = num('w', 'width', s.width); s.depth = num('d', 'depth', s.depth); s.height = num('h', 'height', s.height);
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
  const vary = q.get('vary') ?? '';
  if (/^\d+(\.\d+)*$/.test(vary)) s.vary = vary;
  const node = q.get('n');
  if (node !== null && /^(\d+(\.\d+)*)?$/.test(node)) s.node = node;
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

/** The decisions made at a node and below it (not those only checked there, made above). */
export function decisionsBelow(n: DerivationNode): Set<string> {
  const out = new Set<string>();
  for (const x of nodes(n)) for (const d of x.decided) if (!d.above && !d.left) out.add(d.name);
  return out;
}

const without = (d: Decisions, keys?: Set<string>): Decisions => (keys ? Object.fromEntries(Object.entries(d).filter(([k]) => !keys.has(k))) : {});

export interface Lot { footprint: Footprint; context: Context; height: number; plinth: number; given: Decisions }

/** Decisions drawn afresh (the bench's randomness): all of them, or only `keys`, keeping the rest
 *  of `base`. What the derivation recorded, or null if it was refused. */
export function redraw(t: Start, lot: Lot, rng: () => number, base: Decisions, keys?: Set<string>): Decisions | null {
  try { return derive(t.level, { ...lot, decisions: without(base, keys), rng }).decisions; } catch (e) { if (e instanceof Refusal) return null; throw e; }
}

/** Twelve (or `count`) sets of decisions for this lot, drawn by the candidates' weights: of
 *  everything, or of `keys` only. */
export function variants(t: Start, lot: Lot, draw: number, count = 12, base: Decisions = {}, keys?: Set<string>): { decisions: Decisions[]; skipped: number } {
  const rng = benchRng(draw), out: Decisions[] = [];
  let skipped = 0;
  for (let tries = 0; out.length < count && tries < count * 20; tries++) {
    const d = redraw(t, lot, rng, base, keys);
    if (d) out.push(d); else skipped++;
  }
  return { decisions: out, skipped };
}
