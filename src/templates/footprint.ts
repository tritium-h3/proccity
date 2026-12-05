// Footprints: checks, side frames and the sample shapes the bench uses.

import { frame, type Frame } from './mesh.js';
import { SIDE_ROLES, type Footprint, type P2, type Sides, type V3 } from './types.js';

export const MIN_CORNER = 85, MAX_CORNER = 95;
const MIN_SIDE = 0.2;

const len = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** Twice the signed area in (x, z): negative for the orientation footprints use. */
function signedArea2(fp: Footprint) {
  let s = 0;
  for (let i = 0; i < 4; i++) { const a = fp[i], b = fp[(i + 1) % 4]; s += a[0] * b[1] - b[0] * a[1]; }
  return s;
}

/** The interior angle at corner i, in degrees. */
export function cornerAngle(fp: Footprint, i: number) {
  const p = fp[i], a = fp[(i + 3) % 4], b = fp[(i + 1) % 4];
  const ux = a[0] - p[0], uz = a[1] - p[1], vx = b[0] - p[0], vz = b[1] - p[1];
  return (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uz * vz) / (Math.hypot(ux, uz) * Math.hypot(vx, vz))))) * 180) / Math.PI;
}

/** Why this footprint isn't usable, or null. */
export function checkFootprint(fp: unknown): string | null {
  if (!Array.isArray(fp) || fp.length !== 4 || !fp.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)))
    return 'a footprint is four [x, z] corners';
  const f = fp as Footprint;
  for (let i = 0; i < 4; i++) if (len(f[i], f[(i + 1) % 4]) < MIN_SIDE) return `side ${i} is shorter than ${MIN_SIDE} m`;
  if (signedArea2(f) >= 0) return 'corners run the wrong way round';
  for (let i = 0; i < 4; i++) {
    const a = cornerAngle(f, i);
    if (a < MIN_CORNER - 1e-6 || a > MAX_CORNER + 1e-6) return `corner ${i} is ${a.toFixed(1)}°, outside ${MIN_CORNER}–${MAX_CORNER}°`;
  }
  return null;
}

export function checkSides(sides: unknown): string | null {
  if (!Array.isArray(sides) || sides.length !== 4) return 'there must be four side roles';
  const bad = sides.find(s => !SIDE_ROLES.includes(s));
  if (bad !== undefined) return `unknown side role ${JSON.stringify(bad)}`;
  if (!sides.includes('front')) return 'one side must be the front';
  if (sides.filter(s => s === 'front').length > 1) return 'only one side can be the front';
  return null;
}

/** The frame along side i (origin at corner i, at the ground floor) and the side's length. */
export function sideFrame(fp: Footprint, i: number): { F: Frame; L: number } {
  const a = fp[i], b = fp[(i + 1) % 4], L = len(a, b);
  return { F: frame([a[0], 0, a[1]], [(b[0] - a[0]) / L, 0, (b[1] - a[1]) / L]), L };
}

export const at = (p: P2, y: number): V3 => [p[0], y, p[1]];
export const mid = (a: P2, b: P2): P2 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const sideLength = (fp: Footprint, i: number) => len(fp[i % 4], fp[(i + 1) % 4]);
export const frontIndex = (sides: Sides) => Math.max(0, sides.indexOf('front'));

/** A parallelogram, `width` along the front (side 0, at +z) and `depth` back from it, its rear
 *  shifted sideways so two corners are 90 + skew° and two 90 − skew°. Centred on the origin. */
export function sampleFootprint(width: number, depth: number, skew = 0): Footprint {
  const s = depth * Math.tan((skew * Math.PI) / 180) / 2, w = width / 2, d = depth / 2;
  return [[-w - s, d], [w - s, d], [w + s, -d], [-w + s, -d]];
}
