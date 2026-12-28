// A bridge: a deck from bank to bank, meeting the ground at each end and arching a little between, with its
// street's lanes and sidewalks across it, a railing along each edge, and piers. Pure.

import type { MultiPolygon, Point2 } from '../../doc/types.js';
import { footOn, lengthOf, pointAt } from '../../stages/streets/network.js';
import type { Section } from '../../stages/streets/section.js';
import type { Rgba } from '../paint/index.js';
import { COLOR } from './paint.js';
import { HIGH } from './raised.js';

const ROW = 3; // m: along it, a dash's length and a railing post's spacing
const DEEP = 1.1, RAIL = 1.1, POST = 0.1; // m
const LINE = 0.12, CURB = 0.15, GUTTER = 0.3; // m
const CONCRETE: Rgba = [150, 148, 142, 255], STEEL: Rgba = [62, 66, 70, 255];

export interface Deck {
  pos: number[];
  /** sRGB, 0–255, per corner */
  rgb: number[];
  /** the height you'd stand at; null off it */
  topAt(x: number, z: number): number | null;
}
/** A strip along the deck, `from` to `to` meters right of its line, lifted over it, in one color or by row. */
interface Lane { from: number; to: number; lift: number; color: (row: number) => Rgba }

/** What crosses it: no parking or planting on a bridge, their room goes to the roadway and the sidewalks. */
export function lanesOf(x: Section | null, half: number, plain: Rgba): Lane[] {
  const one = (from: number, to: number, c: Rgba, lift = 0): Lane => ({ from, to, lift, color: () => c });
  if (!x) return [one(-half, half, plain)];
  const lanes = x.parts.filter(p => p.kind === 'lane'), mid = lanes.length / 2, median = x.parts.find(p => p.kind === 'median');
  const lines: Lane[] = [];
  const line = (at: number, c: Rgba, dashed = false) => lines.push({ from: at - LINE / 2, to: at + LINE / 2, lift: 0, color: row => (dashed && row % 4 ? COLOR.asphalt : c) });
  if (!median && lanes.length > 1) { line(lanes[mid].from - LINE, COLOR.yellow); line(lanes[mid].from + LINE, COLOR.yellow); }
  lanes.forEach((l, i) => { if (i && i !== mid) line(l.from, COLOR.white, true); });
  if (median) lines.push(one(median.from, median.to, CONCRETE, HIGH));
  if (x.curbed) lines.push(one(x.left, x.left + GUTTER, COLOR.gutter), one(x.right - GUTTER, x.right, COLOR.gutter));
  lines.sort((a, b) => a.from - b.from);
  const out: Lane[] = [], left = x.curbed ? x.left : -half, right = x.curbed ? x.right : half;
  let at = left;
  for (const l of lines) { if (l.from > at + 1e-6) out.push(one(at, l.from, COLOR.asphalt)); out.push(l); at = l.to; }
  if (right > at) out.push(one(at, right, COLOR.asphalt));
  if (!x.curbed) return out;
  return [one(-half, left - CURB, COLOR.sidewalk, HIGH), one(left - CURB, left, COLOR.curb, HIGH), ...out, one(right, right + CURB, COLOR.curb, HIGH), one(right + CURB, half, COLOR.sidewalk, HIGH)];
}

export function deckOf(footprint: MultiPolygon, line: Point2[], x: Section | null, groundAt: (x: number, z: number) => number, plain: Rgba): Deck {
  const pos: number[] = [], rgb: number[] = [], pts = footprint.flat(2), across = (p: Point2) => { const f = footOn(line, p), q = pointAt(line, f.t); return (p[0] - q[0]) * f.dir[1] - (p[1] - q[1]) * f.dir[0]; };
  const half = Math.max(...pts.map(p => Math.abs(across(p)))), lanes = lanesOf(x, half, plain), length = lengthOf(line), rows = Math.max(4, Math.round(length / ROW));
  const arch = Math.min(2, length * 0.02), right = (t: number): Point2 => { const d = footOn(line, pointAt(line, t)).dir; return [d[1], -d[0]]; };
  /** a point `u` of the way over (0–1) and `s` meters right of the line, on the footprint's own ends */
  const ends = new Map<number, [number, number]>();
  const endsAt = (s: number): [number, number] => {
    let e = ends.get(s);
    if (e) return e;
    const n0 = right(0), n1 = right(length), a: Point2 = pointAt(line, 0), b: Point2 = pointAt(line, length), d0: Point2 = [-n0[1], n0[0]], d1: Point2 = [-n1[1], n1[0]];
    // where the edge of the footprint crosses this offset, near each end
    const reach = (o: Point2, dir: Point2, n: Point2) => {
      const p: Point2 = [o[0] + n[0] * Math.max(-half + 0.01, Math.min(half - 0.01, s)), o[1] + n[1] * Math.max(-half + 0.01, Math.min(half - 0.01, s))], hits: number[] = [];
      for (const ring of footprint.flat()) ring.forEach((q, i) => {
        const r = ring[(i + 1) % ring.length], e2: Point2 = [r[0] - q[0], r[1] - q[1]], den = dir[0] * e2[1] - dir[1] * e2[0];
        if (Math.abs(den) < 1e-9) return;
        const t = ((q[0] - p[0]) * e2[1] - (q[1] - p[1]) * e2[0]) / den, k = ((q[0] - p[0]) * dir[1] - (q[1] - p[1]) * dir[0]) / den;
        if (k >= -1e-6 && k <= 1 + 1e-6) hits.push(t);
      });
      const t = hits.sort((u, v) => Math.abs(u) - Math.abs(v))[0] ?? 0;
      return Math.abs(t) < half * 2 ? t : 0;
    };
    ends.set(s, e = [reach(a, d0, n0), length + reach(b, d1, n1)]);
    return e;
  };
  const flat = (u: number, s: number): Point2 => {
    const [a, b] = endsAt(s), t = a + (b - a) * u, inside = Math.max(0, Math.min(length, t)), o = pointAt(line, inside), n = right(inside), past = t - inside;
    return [o[0] + n[0] * s - n[1] * past, o[1] + n[1] * s + n[0] * past];
  };
  const bank = new Map<string, number>();
  const heightAt = (u: number, s: number): number => {
    const end = (k: 0 | 1) => { const key = `${k},${s}`; let h = bank.get(key); if (h === undefined) { const p = flat(k, s); bank.set(key, h = groundAt(p[0], p[1])); } return h; };
    return end(0) + (end(1) - end(0)) * u + arch * 4 * u * (1 - u);
  };
  const c3 = (c: Rgba) => { for (let i = 0; i < 3; i++) rgb.push(c[0], c[1], c[2]); };
  type V = [number, number, number];
  const quad = (a: V, b: V, c: V, d: V, color: Rgba) => { pos.push(...a, ...b, ...c, ...a, ...c, ...d); c3(color); c3(color); };
  const v = (u: number, s: number, up: number): V => { const p = flat(u, s); return [p[0], heightAt(u, s) + up, p[1]]; };
  // At the banks the sidewalk's outer edge comes down to the ground, as it is beside the street.
  const lifted = (l: Lane, s: number, row: number) => (l.lift && Math.abs(s) > half - 1e-6 && (!row || row === rows) ? 0.012 : l.lift);
  for (let r = 0; r < rows; r++) {
    const a = r / rows, b = (r + 1) / rows;
    lanes.forEach((l, i) => {
      if (l.to - l.from < 1e-6) return;
      quad(v(a, l.from, lifted(l, l.from, r)), v(b, l.from, lifted(l, l.from, r + 1)), v(b, l.to, lifted(l, l.to, r + 1)), v(a, l.to, lifted(l, l.to, r)), l.color(r));
      const next = lanes[i + 1];
      if (next && Math.abs(next.lift - l.lift) > 1e-6) quad(v(a, l.to, l.lift), v(b, l.to, l.lift), v(b, l.to, next.lift), v(a, l.to, next.lift), COLOR.curb);
    });
    for (const s of [-half, half]) {
      const l = s < 0 ? lanes[0] : lanes.at(-1)!;
      quad(v(a, s, lifted(l, s, r)), v(b, s, lifted(l, s, r + 1)), v(b, s, -DEEP), v(a, s, -DEEP), CONCRETE);
      if (!x) continue;
      const q = s - Math.sign(s) * 0.12, w = POST / 2;
      for (const h of [RAIL, RAIL * 0.55]) box([v(a, q - w, h), v(b, q - w, h), v(b, q + w, h), v(a, q + w, h)], 0.08);
      if (r) { const p = v(a, q, 0); box([[p[0] - w, p[1] + RAIL, p[2] - w], [p[0] + w, p[1] + RAIL, p[2] - w], [p[0] + w, p[1] + RAIL, p[2] + w], [p[0] - w, p[1] + RAIL, p[2] + w]], RAIL); }
    }
    quad(v(a, -half, -DEEP), v(b, -half, -DEEP), v(b, half, -DEEP), v(a, half, -DEEP), CONCRETE);
  }
  /** a slab hanging `deep` under four corners */
  function box(t: V[], deep: number, color = STEEL) {
    const d = t.map(([x0, y, z]): V => [x0, y - deep, z]);
    quad(t[0], t[1], t[2], t[3], color);
    for (let i = 0; i < 4; i++) quad(t[i], t[(i + 1) % 4], d[(i + 1) % 4], d[i], color);
  }
  const piers = Math.max(0, Math.round(length / 40) - 1);
  for (let k = 1; k <= piers; k++) {
    const u = k / (piers + 1), w = 0.8 / length, c = [v(u - w, -half * 0.75, -DEEP), v(u + w, -half * 0.75, -DEEP), v(u + w, half * 0.75, -DEEP), v(u - w, half * 0.75, -DEEP)], foot = Math.min(...c.map(p => groundAt(p[0], p[2])));
    box(c, Math.max(0.5, Math.max(...c.map(p => p[1])) - foot + 0.5), CONCRETE);
  }
  return {
    pos, rgb,
    topAt(px, pz) {
      const p: Point2 = [px, pz], s = across(p);
      if (Math.abs(s) > half + 0.01) return null;
      const f = footOn(line, p), l = lanes.find(q => s >= q.from - 1e-6 && s <= q.to + 1e-6), [a, b] = [0, length];
      return heightAt((f.t - a) / (b - a), Math.sign(s) * Math.round(Math.abs(s) * 2) / 2) + (l?.lift ?? 0);
    },
  };
}
