// Convex solids cut to a space: what one wing draws where it carries on into another's space
// (docs/superpowers/specs/2026-12-30-wings-design.md). A level's usual drawing is recorded, and each
// solid of it is cut by the space's sides, floor and ceiling, closed again at every cut. Pure.

import { centroid, ModelBuilder } from './mesh.js';
import { isEmpty, partsOf, sideAxes } from './shape.js';
import type { Material, Shape, V3 } from './types.js';

/** nearer than this to a cut, a corner is on it (over the resolution of a stored position) */
const ON = 1e-5;
interface Solid { faces: V3[][]; colours: number[]; material: Material; /** what a cut through it shows */ inside: number }

const lerp = (a: V3, b: V3, fa: number, fb: number): V3 => {
  // the same point whichever way round the edge is met
  const swap = a[0] !== b[0] ? a[0] > b[0] : a[1] !== b[1] ? a[1] > b[1] : a[2] > b[2];
  if (swap) return lerp(b, a, fb, fa);
  const t = fa / (fa - fb);
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
};
const same = (a: V3, b: V3) => a[0] === b[0] && a[1] === b[1] && a[2] === b[2];

/** The part of a convex solid where n·p ≤ c, closed at the cut; null where nothing is left. */
function cut(s: Solid, n: V3, c: number): Solid | null {
  const f = (p: V3) => { const d = n[0] * p[0] + n[1] * p[1] + n[2] * p[2] - c; return Math.abs(d) < ON ? 0 : d; };
  let out = false, within = false;
  for (const face of s.faces) for (const p of face) { const d = f(p); if (d > 0) out = true; else if (d < 0) within = true; }
  if (!within) return null;
  if (!out) return s;
  const faces: V3[][] = [], colours: number[] = [], edge: V3[] = [];
  s.faces.forEach((face, i) => {
    const kept: V3[] = [];
    face.forEach((a, k) => {
      const b = face[(k + 1) % face.length], fa = f(a), fb = f(b);
      if (fa <= 0) { kept.push(a); if (fa === 0) edge.push(a); }
      if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const x = lerp(a, b, fa, fb); kept.push(x); edge.push(x); }
    });
    if (kept.length >= 3) { faces.push(kept); colours.push(s.colours[i]); }
  });
  // the cut's own face: its corners in order round their center
  const ring: V3[] = [];
  for (const p of edge) if (!ring.some(q => same(p, q))) ring.push(p);
  if (ring.length >= 3) {
    const m = centroid(ring), u: V3 = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [-n[2], 0, n[0]];
    const v: V3 = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const at = (p: V3, w: V3) => (p[0] - m[0]) * w[0] + (p[1] - m[1]) * w[1] + (p[2] - m[2]) * w[2];
    faces.push(ring.map(p => ({ p, a: Math.atan2(at(p, v), at(p, u)) })).sort((x, y) => x.a - y.a).map(x => x.p));
    colours.push(s.inside);
  }
  return { ...s, faces, colours };
}

/** Records solids as they're drawn, to draw them again within a space. */
export class Recorder extends ModelBuilder {
  readonly solids: Solid[] = [];
  override shell(faces: V3[][], colour: number | number[], material: Material = 'solid') {
    const colours = Array.isArray(colour) ? colour : faces.map(() => colour);
    this.solids.push({ faces, colours, material, inside: colours[0] });
  }

  /** Draws what was recorded, as much of it as lies within a space. */
  into(m: ModelBuilder, space: Shape) {
    for (const part of partsOf(space)) {
      if (isEmpty(part)) continue;
      const planes = part.poly.map((_, i): [V3, number] => { const { a, n } = sideAxes(part.poly, i); return [[n[0], 0, n[1]], n[0] * a[0] + n[1] * a[1]]; });
      planes.push([[0, 1, 0], part.high], [[0, -1, 0], -part.low]);
      for (const solid of this.solids) {
        let s: Solid | null = solid;
        for (const [n, c] of planes) if (!(s = cut(s, n, c))) break;
        if (s) m.shell(s.faces, s.colours, s.material);
      }
    }
  }
}
