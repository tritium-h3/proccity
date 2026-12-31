// The report's pictures, as SVG: each stands on its own white card, so it reads the same on a light page and a dark one.

import { TYPE_LABEL, TYPES, type DistrictType } from '../../src/stages/districts/rules.js';
import { CLIFF, LAND_USES, type LandUse, type Measured } from './measure.js';

const INK = '#191919', SOFT = '#666666', GRID = '#e6e6e6', EMPTY = '#fbd3b5', WATER = '#d3d8dc';
/** pale to deep, a density step each, 1–9; the countryside stands apart */
const STEP = [EMPTY, '#cce3fd', '#b6d5f8', '#9dc8f7', '#6aabf1', '#519ced', '#338ced', '#2370cd', '#1757ac', '#0e3d7e'];
const USE: Record<LandUse, { label: string; fill: string; dark?: boolean }> = {
  homes: { label: 'Homes', fill: '#257de0', dark: true }, shops: { label: 'Shops', fill: '#f47230' }, offices: { label: 'Offices', fill: '#00b894' },
  mixed: { label: 'Mixed', fill: '#f2a600' }, streets: { label: 'Streets', fill: '#8c8c8c' }, parks: { label: 'Parks', fill: '#008a17', dark: true },
  services: { label: 'Services', fill: '#9a4fd0', dark: true }, open: { label: 'Open space', fill: '#86c440' }, farms: { label: 'Farms', fill: '#a8690f', dark: true },
  spare: { label: 'Spare', fill: '#e2e2e2' }, empty: { label: 'Empty', fill: EMPTY },
};
export const pct = (v: number, of: number) => (of ? `${Math.round((100 * v) / of)}%` : '–');
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);

const text = (x: number, y: number, s: string, o: { size?: number; fill?: string; at?: 'start' | 'middle' | 'end'; bold?: boolean } = {}) =>
  `<text x="${x}" y="${y}" font-size="${o.size ?? 13}" fill="${o.fill ?? INK}" text-anchor="${o.at ?? 'start'}"${o.bold ? ' font-weight="600"' : ''}>${s}</text>`;
const box = (x: number, y: number, w: number, h: number, fill: string, r = 0) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(0, w).toFixed(1)}" height="${h.toFixed(1)}" fill="${fill}"${r ? ` rx="${r}"` : ''}/>`;
const card = (w: number, h: number, title: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${title}" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif">${box(0, 0, w, h, '#ffffff', 8)}${text(24, 34, title, { size: 16, bold: true })}${body}</svg>\n`;
/** Swatches in a row, with their names. */
function legend(x: number, y: number, items: { label: string; fill: string }[]): string {
  let at = x;
  return items.map(i => { const s = box(at, y - 10, 12, 12, i.fill, 3) + text(at + 18, y, i.label, { size: 12, fill: SOFT }); at += 34 + i.label.length * 6.7; return s; }).join('');
}

/** Every city small, by density. */
export function maps(all: Measured[]): string {
  const cols = 5, w = 176, gap = 16, rows = Math.ceil(all.length / cols), W = 48 + cols * w + (cols - 1) * gap, top = 76;
  const one = (m: Measured, i: number) => {
    const x = 24 + (i % cols) * (w + gap), y = top + Math.floor(i / cols) * (w + 36), k = w / m.map.size, at = ([a, b]: readonly number[]) => `${(w / 2 + a * k).toFixed(1)} ${(w / 2 + b * k).toFixed(1)}`;
    const line = (r: readonly (readonly number[])[], close: boolean) => `M${r.map(at).join('L')}${close ? 'Z' : ''}`;
    return `<g transform="translate(${x} ${y})">${box(0, 0, w, w, '#f4f4f4')}${m.map.shapes.map(s => `<path fill-rule="evenodd" fill="${s.step === 'water' ? WATER : STEP[s.step]}" d="${s.rings.map(r => line(r, true)).join('')}"/>`).join('')}`
      + `<path fill="none" stroke="#ffffff" stroke-width="0.8" d="${m.map.roads.map(r => line(r, false)).join('')}"/>${text(0, w + 17, `Seed ${m.seed}`, { size: 12, fill: SOFT })}</g>`;
  };
  const ramp = [text(24, 58, 'Density step', { size: 12, fill: SOFT }), ...STEP.map((c, i) => box(106 + i * 22, 47, 21, 13, c) + text(116.5 + i * 22, 57.5, String(i), { size: 10, at: 'middle', fill: i > 4 ? '#ffffff' : INK }))].join('');
  return card(W, top + rows * (w + 36) + 4, 'The cities, by density', ramp + legend(330, 58, [{ label: 'Water', fill: WATER }]) + all.map(one).join(''));
}

/** What land is used for, in the whole city and in each type of district. */
export function landUse(all: Measured[]): string {
  const of = (types: readonly DistrictType[]) => LAND_USES.map(u => sum(all.flatMap(m => types.map(t => m.uses[t][u]))));
  const rows = [{ label: 'Whole city', v: of(TYPES) }, ...TYPES.map(t => ({ label: TYPE_LABEL[t], v: of([t]) }))].filter(r => sum(r.v) > 0);
  const W = 928, x0 = 140, wide = W - x0 - 24, line = 40, top = 82;
  const shown = LAND_USES.filter((_, i) => rows.some(r => r.v[i] > 0));
  const body = rows.map((r, k) => {
    const total = sum(r.v), y = top + k * line + (k ? 14 : 0);
    let x = x0;
    return text(x0 - 12, y + 18, r.label, { at: 'end', bold: !k }) + r.v.map((v, i) => {
      const w = (v / total) * wide, u = USE[LAND_USES[i]], s = w > 1 ? box(x, y, w - 2, 26, u.fill, Math.min(4, w / 3)) + (w > 34 ? text(x + 7, y + 17.5, pct(v, total), { size: 12, fill: u.dark ? '#ffffff' : INK }) : '') : '';
      x += w;
      return s;
    }).join('');
  }).join('');
  return card(W, top + rows.length * line + 22, 'What land is used for', legend(24, 60, shown.map(u => USE[u])) + body);
}

/** Bars up from a line, one series. */
function columns(title: string, note: string, bars: { label: string; v: number; fill: string }[], below: string): string {
  const W = 928, H = 300, x0 = 24, wide = W - 48, y0 = H - 56, high = 150, most = Math.max(...bars.map(b => b.v)), slot = wide / bars.length, w = Math.min(56, slot * 0.6), total = sum(bars.map(b => b.v));
  return card(W, H, title, text(24, 58, note, { size: 12, fill: SOFT }) + `<path d="M${x0} ${y0}H${x0 + wide}" stroke="${GRID}"/>` + bars.map((b, i) => {
    const h = most ? (b.v / most) * high : 0, x = x0 + slot * (i + 0.5);
    return (h > 0.5 ? `<path fill="${b.fill}" d="M${(x - w / 2).toFixed(1)} ${y0}v${(-Math.max(0, h - 4)).toFixed(1)}q0 -4 4 -4h${(w - 8).toFixed(1)}q4 0 4 4v${Math.max(0, h - 4).toFixed(1)}z"/>` : '') + text(x, y0 - h - 8, pct(b.v, total), { size: 12, at: 'middle' }) + text(x, y0 + 18, b.label, { size: 12, at: 'middle', fill: SOFT });
  }).join('') + text(W / 2, H - 14, below, { size: 12, at: 'middle', fill: SOFT }));
}
export const density = (all: Measured[]) => columns('Land at each density', 'Share of land, streets between districts left out', STEP.map((fill, i) => ({ label: i ? String(i) : '0: Countryside', v: sum(all.map(m => m.steps[i])), fill })), 'Density step, sparsest to densest');
export const jumps = (all: Measured[]) => columns('How far density jumps across a border', `Share of all borders between land of different densities. ${CLIFF} steps or more is a cliff`,
  Array.from({ length: 9 }, (_, i) => ({ label: String(i + 1), v: sum(all.map(m => m.jumps[i + 1])), fill: i + 1 >= CLIFF ? '#f47230' : '#257de0' })), 'Steps between one side and the other');
export const downtown = (all: Measured[]) => {
  const v = TYPES.filter(t => t !== 'financial').map(t => ({ label: TYPE_LABEL[t], v: sum(all.map(m => m.downtown[t])), fill: t === 'countryside' ? '#f47230' : '#257de0' }));
  return columns('What stands beside downtown', 'Share of the border of Financial districts', v, 'Type of district on the other side');
};
