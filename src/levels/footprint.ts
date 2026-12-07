// Footprints: checks, side frames and the sample shapes the bench uses.

import { frame, type Frame } from './mesh.js';
import { ENTRANCE_KINDS, OUTSIDE_FACINGS, type Context, type Footprint, type P2, type V3 } from './types.js';

export const MIN_CORNER = 85, MAX_CORNER = 95;
const MIN_SIDE = 0.2;

const len = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Twice the signed area in (x, z): negative for the orientation footprints use. */
function signedArea2(fp: Footprint) {
  let s = 0;
  for (let i = 0; i < fp.length; i++) { const a = fp[i], b = fp[(i + 1) % fp.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return s;
}

/** The interior angle at corner i, in degrees. */
export function cornerAngle(fp: Footprint, i: number) {
  const n = fp.length, p = fp[i], a = fp[(i + n - 1) % n], b = fp[(i + 1) % n];
  const ux = a[0] - p[0], uz = a[1] - p[1], vx = b[0] - p[0], vz = b[1] - p[1];
  return (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz))))) * 180) / Math.PI;
}

/** Why this footprint isn't usable, or null. */
export function checkFootprint(fp: unknown): string | null {
  if (!Array.isArray(fp) || fp.length !== 4 || !fp.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))
    return 'a footprint is four [x, z] corners'; // four for now: wings are parked
  const f = fp as Footprint;
  for (let i = 0; i < 4; i++) if (len(f[i], f[(i + 1) % 4]) < MIN_SIDE) return `side ${i} is shorter than ${MIN_SIDE} m`;
  if (signedArea2(f) >= 0) return 'corners run the wrong way round';
  for (let i = 0; i < 4; i++) {
    const a = cornerAngle(f, i);
    if (a < MIN_CORNER - 1e-6 || a > MAX_CORNER + 1e-6) return `corner ${i} is ${a.toFixed(1)}°, outside ${MIN_CORNER}–${MAX_CORNER}°`;
  }
  return null;
}

/** Why this footprint isn't a convex polygon in order (a lot's), or null. */
export function checkConvexFootprint(fp: unknown): string | null {
  if (!Array.isArray(fp) || fp.length < 3 || !fp.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))
    return 'a footprint is three or more [x, z] corners';
  const f = fp as Footprint, n = f.length;
  for (let i = 0; i < n; i++) if (len(f[i], f[(i + 1) % n]) < MIN_SIDE) return `side ${i} is shorter than ${MIN_SIDE} m`;
  if (signedArea2(f) >= 0) return 'corners run the wrong way round';
  for (let i = 0; i < n; i++) {
    const a = f[i], b = f[(i + 1) % n], c = f[(i + 2) % n];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 1e-6 * len(a, c) ** 2) return `corner ${(i + 1) % n} turns inwards: a footprint here is convex`;
  }
  return null;
}

/** Why a description's context isn't usable on this footprint, or null. */
export function checkContext(ctx: unknown, fp: Footprint): string | null {
  if (!ctx || typeof ctx !== 'object') return 'a context must be an object';
  const c = ctx as Partial<Context>;
  if (!Array.isArray(c.sides) || c.sides.length !== fp.length) return `a context gives ${fp.length === 4 ? 'four' : fp.length} sides`;
  for (const [i, s] of c.sides.entries()) {
    if (!s || !OUTSIDE_FACINGS.includes(s.facing)) return `side ${i} can't face ${JSON.stringify(s?.facing)}`;
    if (typeof s.distance !== 'number' || !Number.isFinite(s.distance) || s.distance < 0) return `side ${i}'s distance must be a number ≥ 0`;
  }
  if (!Array.isArray(c.entrances)) return 'a context lists its entrances';
  for (const [k, e] of c.entrances.entries()) {
    const what = `entrance ${k + 1}`;
    if (!e || !Number.isInteger(e.side) || e.side < 0 || e.side >= fp.length) return `${what} must be on side 0–${fp.length - 1}`;
    if (![e.left, e.right, e.low, e.high].every(v => typeof v === 'number' && Number.isFinite(v))) return `${what} needs left, right, low and high in meters`;
    if (!ENTRANCE_KINDS.includes(e.kind)) return `${what} can't be ${JSON.stringify(e.kind)}`;
    if (typeof e.main !== 'boolean') return `${what}'s main must be true or false`;
    const L = sideLength(fp, e.side);
    if (e.left < 0 || e.right > L + 1e-6 || e.right - e.left < 0.3) return `${what} must lie within side ${e.side} (0–${L.toFixed(1)} m) and be at least 0.3 m wide`;
    if (e.low < 0 || e.high - e.low < 1) return `${what} must start at or above the ground floor and be at least 1 m high`;
    const side = c.sides[e.side];
    if (side.facing === 'neighbor' && side.distance < 0.01) return `${what} is on a party wall (side ${e.side} is against a neighbor)`;
    const other = c.entrances.findIndex((o, j) => j !== k && o.side === e.side && o.left < e.right && e.left < o.right && o.low < e.high && e.low < o.high);
    if (other >= 0) return `${what} overlaps entrance ${other + 1}`;
  }
  return null;
}

/** The frame along side i (origin at corner i, at the ground floor) and the side's length. */
export function sideFrame(fp: Footprint, i: number): { F: Frame; L: number } {
  const a = fp[i], b = fp[(i + 1) % fp.length], L = len(a, b);
  return { F: frame([a[0], 0, a[1]], [(b[0] - a[0]) / L, 0, (b[1] - a[1]) / L]), L };
}

export const at = (p: P2, y: number): V3 => [p[0], y, p[1]];
export const mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const sideLength = (fp: Footprint, i: number) => len(fp[i % fp.length], fp[(i + 1) % fp.length]);

/** A parallelogram, `width` along side 0 (at +z) and `depth` back from it, its rear
 *  shifted sideways so two corners are 90 + skew° and two 90 − skew°. Centred on the origin. */
export function sampleFootprint(width: number, depth: number, skew = 0): Footprint {
  const s = depth * Math.tan((skew * Math.PI) / 180) / 2, w = width / 2, d = depth / 2;
  return [[-w - s, d], [w - s, d], [w + s, -d], [-w + s, -d]];
}
