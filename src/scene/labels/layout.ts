// Where map labels go for one view of the map. Pure: given what can be labeled, the view and a
// text measure, returns the labels to draw in screen pixels, none overlapping.
//
// Like a modern map app, road names appear by class as you zoom in (arterials first, local streets
// last), run along their road and read upright, and repeat along a long road. District names lead
// when zoomed out and give way to streets when zoomed in. Candidate positions are spaced in ground
// meters from each piece's ends, so labels stay put while the map pans (only zooming moves them).

import type { Point2 } from '../../doc/types.js';
import type { LabelSources, LinePiece, RoadClass } from './sources.js';

export interface MapView {
  /** ground point at the center of the view */
  cx: number; cz: number;
  /** ground meters per CSS pixel */
  gpp: number;
  /** view size in CSS pixels */
  w: number; h: number;
}

export type LabelStyle = 'district' | 'green' | 'place' | RoadClass;
export interface Placed { text: string; style: LabelStyle; x: number; y: number; angle: number }
export type Measure = (text: string, style: LabelStyle) => { w: number; h: number };

/** A road class is labeled once the map is zoomed in past this many meters per pixel. */
export const SHOW_BELOW: Record<RoadClass, number> = { A: 8, C: 2.2, L: 1 };
/** Below this many meters per pixel, streets are placed before district names. */
const STREETS_FIRST = 1.5;
/** a place is named once its land is this much of its name's width across */
const PLACE_ROOM = 0.7;
const PAD = 4; // px kept clear around a label
const REPEAT = 3; // a road's name repeats about every this many label widths
const MIN_REPEAT = 220; // px

interface Box { x: number; y: number; angle: number; hx: number; hy: number }

/** Separating-axis test for two rotated rectangles. */
export function overlaps(a: Box, b: Box): boolean {
  const dx = b.x - a.x, dy = b.y - a.y;
  for (const t of [a.angle, a.angle + Math.PI / 2, b.angle, b.angle + Math.PI / 2]) {
    const ax = Math.cos(t), ay = Math.sin(t);
    const r = (box: Box) => box.hx * Math.abs(Math.cos(box.angle) * ax + Math.sin(box.angle) * ay)
      + box.hy * Math.abs(-Math.sin(box.angle) * ax + Math.cos(box.angle) * ay);
    if (Math.abs(dx * ax + dy * ay) > r(a) + r(b)) return false; // a separating axis
  }
  return true;
}

function pointAt(p: LinePiece, s: number): Point2 {
  const { points, along } = p;
  let i = 1;
  while (i < along.length - 1 && along[i] < s) i++;
  const a = points[i - 1], b = points[i], L = along[i] - along[i - 1];
  const t = L ? Math.max(0, Math.min(1, (s - along[i - 1]) / L)) : 0;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Keeps text upright: an angle in (−90°, 90°]. */
function upright(angle: number): number {
  let a = angle;
  while (a > Math.PI / 2) a -= Math.PI;
  while (a <= -Math.PI / 2) a += Math.PI;
  return a;
}

export function layoutLabels(src: LabelSources, view: MapView, measure: Measure): Placed[] {
  const { cx, cz, gpp, w, h } = view;
  const sx = (x: number) => (x - cx) / gpp + w / 2, sy = (z: number) => (z - cz) / gpp + h / 2;
  const placed: (Placed & { box: Box })[] = [];
  const onScreen = (b: Box) => {
    const c = Math.cos(b.angle), s = Math.sin(b.angle);
    for (const [u, v] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const x = b.x + u * b.hx * c - v * b.hy * s, y = b.y + u * b.hx * s + v * b.hy * c;
      if (x < 0 || y < 0 || x > w || y > h) return false;
    }
    return true;
  };
  const free = (b: Box) => onScreen(b) && !placed.some(p => overlaps(p.box, b));
  const put = (text: string, style: LabelStyle, box: Box) => placed.push({ text, style, x: box.x, y: box.y, angle: box.angle, box });

  const districts = () => {
    for (const a of [...src.areas].sort((p, q) => q.span - p.span)) {
      const m = measure(a.text, 'district');
      // Only when the district is clearly bigger than its name on screen.
      if (a.span / gpp < m.w * 1.3) continue;
      const box = { x: sx(a.at[0]), y: sy(a.at[1]), angle: 0, hx: m.w / 2 + PAD, hy: m.h / 2 + PAD };
      if (free(box)) put(a.text, 'district', box);
    }
  };

  // The largest first, each where there's nearly room for its name on its own land; land in several lots is named once.
  const places = () => {
    const named = new Set<string>();
    for (const a of [...src.places].sort((p, q) => q.span - p.span)) {
      const x = sx(a.at[0]), y = sy(a.at[1]);
      if (named.has(a.text) || x < 0 || y < 0 || x > w || y > h) continue;
      const style = a.green ? 'green' : 'place', m = measure(a.text, style);
      if (a.span / gpp < m.w * PLACE_ROOM) continue;
      const box = { x, y, angle: 0, hx: m.w / 2 + PAD, hy: m.h / 2 + PAD };
      if (free(box)) { put(a.text, style, box); named.add(a.text); }
    }
  };

  // The ground in view, widened a little so labels straddling the edge are still considered.
  const half = { x: (w / 2) * gpp, z: (h / 2) * gpp };
  const roads = (cls: RoadClass) => {
    if (gpp >= SHOW_BELOW[cls]) return;
    const lines = src.lines.filter(l => l.cls === cls).sort((a, b) => b.length - a.length || (a.route < b.route ? -1 : 1));
    for (const line of lines) {
      const m = measure(line.text, cls);
      const need = (m.w + 2 * PAD) * gpp; // ground meters the label covers
      const every = Math.max(m.w * REPEAT, MIN_REPEAT) * gpp;
      const bow = Math.max(1.5, m.h * 0.3) * gpp; // how far the road may curve away from the text
      const mine: Box[] = [];
      for (const p of line.pieces) {
        const L = p.along[p.along.length - 1];
        if (L < need) continue;
        if (p.box.maxX < cx - half.x - need || p.box.minX > cx + half.x + need || p.box.maxZ < cz - half.z - need || p.box.minZ > cz + half.z + need) continue;
        const n = L < 2 * every ? 1 : Math.floor(L / every);
        const first = (L - (n - 1) * every) / 2;
        for (let k = 0; k < n; k++) {
          const s = first + k * every, a = pointAt(p, s - need / 2), b = pointAt(p, s + need / 2);
          const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
          if (len < need * 0.9) continue; // a bend folded the text's stretch of road
          // Straight enough: every vertex in the stretch stays close to the chord.
          let straight = true;
          for (let i = 0; i < p.points.length && straight; i++) {
            if (p.along[i] <= s - need / 2 || p.along[i] >= s + need / 2) continue;
            const q = p.points[i];
            if (Math.abs((q[0] - a[0]) * dz - (q[1] - a[1]) * dx) / len > bow) straight = false;
          }
          if (!straight) continue;
          const box = { x: sx((a[0] + b[0]) / 2), y: sy((a[1] + b[1]) / 2), angle: upright(Math.atan2(dz, dx)), hx: m.w / 2 + PAD, hy: m.h / 2 + PAD / 2 };
          // One road's labels keep their distance from each other, wherever its pieces meet.
          if (mine.some(o => Math.hypot(o.x - box.x, o.y - box.y) < (every / gpp) * 0.7)) continue;
          if (!free(box)) continue;
          put(line.text, cls, box);
          mine.push(box);
        }
      }
    }
  };

  if (gpp >= STREETS_FIRST) { districts(); roads('A'); roads('C'); places(); roads('L'); }
  else { roads('A'); roads('C'); places(); districts(); roads('L'); }
  return placed.map(({ box: _box, ...p }) => p);
}
