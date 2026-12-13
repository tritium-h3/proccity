// The model builder the levels share. Every face is given an outward hint and reordered to face
// it, so faces pointing the wrong way are designed out rather than fixed afterwards.

import { MATERIALS, type Facades, type Material, type Model, type V3, type WindowRow } from './types.js';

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

/** A convex polygon face as drawn: its corners in order, turned (`flip`) if they wind against
 *  the outward hint. Triangulated as a fan from its first corner. */
export interface Face {
  pts: V3[];
  flip: boolean;
  colour: number;
  material: Material;
}

export class ModelBuilder {
  readonly faces: Face[] = [];
  private count = 0;
  private quads: { pts: V3[]; colour: number; row: WindowRow; u0: number }[] = [];

  /** A convex polygon facing along `hint`. */
  face(pts: V3[], colour: number, material: Material, hint: V3) {
    // Newell's normal, robust to collinear corners
    const n: V3 = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]);
    }
    this.faces.push({ pts, flip: dot(n, hint) < 0, colour, material });
    this.count += pts.length - 2;
  }

  /** A triangle facing along `hint`. */
  tri(a: V3, b: V3, c: V3, colour: number, material: Material, hint: V3) {
    this.faces.push({ pts: [a, b, c], flip: dot(cross(sub(b, a), sub(c, a)), hint) < 0, colour, material });
    this.count++;
  }

  /** A quad (a, b, c, d in order round it), facing along `hint`. */
  quad(a: V3, b: V3, c: V3, d: V3, colour: number, material: Material, hint: V3) {
    this.face([a, b, c, d], colour, material, hint);
  }

  /** A closed convex shell from its faces (each a convex polygon in order round it), every
   *  face turned away from the shell's centre. */
  shell(faces: V3[][], colour: number | number[], material: Material = 'solid') {
    const c = centroid(faces.flat());
    faces.forEach((f, i) => this.face(f, Array.isArray(colour) ? colour[i] : colour, material, sub(centroid(f), c)));
  }

  /** A convex prism (a hexahedron, with four corners) from its bottom and top rings
   *  (corresponding corners, in order round). */
  hexa(bottom: V3[], top: V3[], colour: number, material: Material = 'solid') {
    const faces: V3[][] = [bottom, top], n = bottom.length;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; faces.push([bottom[i], bottom[j], top[j], top[i]]); }
    this.shell(faces, colour, material);
  }

  get triangles() { return this.count; }

  /** A facade panel on a side frame, over u0..u1 along it and v0..v1 up, at depth d: its windows
   *  laid out by `row` from u = 0 (the wall's start). */
  facade(F: Frame, u0: number, u1: number, v0: number, v1: number, d: number, colour: number, row: WindowRow) {
    this.quads.push({ pts: [F.p(u0, v0, d), F.p(u1, v0, d), F.p(u1, v1, d), F.p(u0, v1, d)], colour, row, u0 });
    this.count += 2;
  }

  /** Where the drawing is now, to go back to when an attempt is abandoned. */
  mark(): [number, number, number] { return [this.faces.length, this.count, this.quads.length]; }
  rollback([faces, count, quads]: [number, number, number]) { this.faces.length = faces; this.count = count; this.quads.length = quads; }

  /** Every face as drawn, a fan of triangles each. */
  build(): Model { return toModel(this.faces); }

  /** The facade panels, or nothing when there are none. */
  facades(): Facades | undefined {
    if (!this.quads.length) return undefined;
    const n = this.quads.length, positions = new Float32Array(n * 18), colours = new Uint32Array(n), params = new Float32Array(n * 48);
    this.quads.forEach((q, i) => {
      const { row, u0 } = q, len = Math.hypot(q.pts[1][0] - q.pts[0][0], q.pts[1][2] - q.pts[0][2]);
      const uv = (k: number): [number, number] => [k === 0 || k === 3 ? u0 : u0 + len, k < 2 ? 0 : row.h];
      // two triangles, 0 1 2 and 0 2 3
      [0, 1, 2, 0, 2, 3].forEach((k, j) => {
        positions.set(q.pts[k], i * 18 + j * 3);
        params.set([...uv(k), row.L, row.h, row.n, row.glass, row.sill, row.head], i * 48 + j * 8);
      });
      colours[i] = q.colour;
    });
    return { positions, colours, params };
  }
}

/** Faces as a model: each a fan from its first corner (turned where it's flipped). */
export function toModel(faces: Face[]): Model {
  let n = 0;
  for (const f of faces) n += f.pts.length - 2;
  const positions = new Float32Array(n * 9), colours = new Uint32Array(n), materials = new Uint8Array(n);
  let t = 0;
  for (const f of faces) {
    const k = MATERIALS.indexOf(f.material);
    for (let j = 1; j < f.pts.length - 1; j++, t++) {
      const [a, b, c] = f.flip ? [f.pts[0], f.pts[j + 1], f.pts[j]] : [f.pts[0], f.pts[j], f.pts[j + 1]];
      positions.set(a, t * 9); positions.set(b, t * 9 + 3); positions.set(c, t * 9 + 6);
      colours[t] = f.colour; materials[t] = k;
    }
  }
  return { positions, colours, materials };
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
