// The model builder templates share. Every face is given an outward hint and reordered to face
// it, so faces pointing the wrong way are designed out rather than fixed afterwards.

import { MATERIALS, type Material, type Model, type V3 } from './types.js';

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const centroid = (ps: V3[]): V3 => {
  const c: V3 = [0, 0, 0];
  for (const p of ps) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; }
  return [c[0] / ps.length, c[1] / ps.length, c[2] / ps.length];
};

export const UP: V3 = [0, 1, 0];
export const DOWN: V3 = [0, -1, 0];
export const neg = (a: V3): V3 => [-a[0], -a[1], -a[2]];

export class ModelBuilder {
  private pos: number[] = [];
  private col: number[] = [];
  private mat: number[] = [];

  /** A triangle facing along `hint` (reordered if it doesn't). */
  tri(a: V3, b: V3, c: V3, colour: number, material: Material, hint: V3) {
    if (dot(cross(sub(b, a), sub(c, a)), hint) < 0) [b, c] = [c, b];
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.col.push(colour);
    this.mat.push(MATERIALS.indexOf(material));
  }

  /** A quad (a, b, c, d in order round it), as two triangles facing along `hint`. */
  quad(a: V3, b: V3, c: V3, d: V3, colour: number, material: Material, hint: V3) {
    this.tri(a, b, c, colour, material, hint);
    this.tri(a, c, d, colour, material, hint);
  }

  /** A closed convex shell from its faces (each a convex polygon in order round it), every
   *  face turned away from the shell's centre. */
  shell(faces: V3[][], colour: number | number[], material: Material = 'solid') {
    const c = centroid(faces.flat());
    faces.forEach((f, i) => {
      const hint = sub(centroid(f), c), k = Array.isArray(colour) ? colour[i] : colour;
      for (let j = 1; j < f.length - 1; j++) this.tri(f[0], f[j], f[j + 1], k, material, hint);
    });
  }

  /** A hexahedron from its bottom and top rings (corresponding corners, in order round). */
  hexa(bottom: V3[], top: V3[], colour: number, material: Material = 'solid') {
    const faces: V3[][] = [bottom, top];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; faces.push([bottom[i], bottom[j], top[j], top[i]]); }
    this.shell(faces, colour, material);
  }

  get triangles() { return this.col.length; }

  build(): Model {
    return { positions: new Float32Array(this.pos), colours: new Uint32Array(this.col), materials: new Uint8Array(this.mat) };
  }
}

/** A side frame: u along the side (left to right seen from outside), v up (absolute height),
 *  d outwards. */
export interface Frame {
  o: V3; u: V3; n: V3;
  p(u: number, v: number, d: number): V3;
}

/** The frame for a horizontal direction `u` from `o`; the outward normal is (-uz, 0, ux). */
export function frame(o: V3, u: V3): Frame {
  const n: V3 = [-u[2], 0, u[0]];
  return { o, u, n, p: (uu, v, d) => [o[0] + u[0] * uu + n[0] * d, v, o[2] + u[2] * uu + n[2] * d] };
}

/** A box aligned to a frame. */
export function fbox(m: ModelBuilder, F: Frame, u0: number, u1: number, v0: number, v1: number, d0: number, d1: number, colour: number, material: Material = 'solid') {
  const P = F.p;
  m.hexa([P(u0, v0, d0), P(u1, v0, d0), P(u1, v0, d1), P(u0, v0, d1)], [P(u0, v1, d0), P(u1, v1, d0), P(u1, v1, d1), P(u0, v1, d1)], colour, material);
}
