// What stands along the streets, one small model each (docs/superpowers/specs/2026-12-27-streetscape-design.md,
// "Drawing"): plain solids, their colors on their corners. A tree is 1 m high with a crown 1 m in radius, and
// is stretched to its size; the rest are in meters, +z toward the roadway, 1 m of a light's height standing
// for the whole. Pure data; `detail.ts` repeats them.

import * as THREE from 'three/webgpu';

const TRUNK = 0x7a6552, METAL = 0x4a4e52, DARK = 0x33383b, WOOD = 0x77624c, LAMP = 0xf6efd9, SOIL = 0x5d5245;
/** crowns are lighter than they look: each tree's own color multiplies them */
const LEAF: Record<string, number> = { round: 0x7f9c5c, cone: 0x5f8260, column: 0x8a9f5a };

/** Flat-shaded solids joined into one. */
export function joined(parts: [THREE.BufferGeometry, number][]): THREE.BufferGeometry {
  const pos: number[] = [], normal: number[] = [], color: number[] = [], c = new THREE.Color();
  for (const [g, hex] of parts) {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.computeVertexNormals();
    c.setHex(hex);
    const p = flat.getAttribute('position').array, n = flat.getAttribute('normal').array;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); normal.push(n[i]); color.push(i % 3 === 0 ? c.r : i % 3 === 1 ? c.g : c.b); }
    flat.dispose(); g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  return out;
}

const SINK = 0.06; // of its height: a tree's foot goes into the ground, which may fall away under it
const post = (r0: number, r1: number, from: number, to: number, sides: number) => new THREE.CylinderGeometry(r1, r0, to - from, sides, 1, true).translate(0, (from + to) / 2, 0);
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
/** a solid of revolution through points of radius and height */
const turned = (points: [number, number][], sides: number) => new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides);

function tree(shape: string, near: boolean): THREE.BufferGeometry {
  const leaf = LEAF[shape], trunk = (to: number, r: number): [THREE.BufferGeometry, number] => [post(r, r * 0.7, -SINK, to, near ? 6 : 3), TRUNK];
  if (shape === 'cone') return joined([trunk(0.28, 0.09), [new THREE.ConeGeometry(1, 0.76, near ? 10 : 5).translate(0, 0.62, 0), leaf]]);
  if (shape === 'column') return joined([trunk(0.3, 0.11), [turned(near ? [[0, 0.26], [0.7, 0.31], [1, 0.48], [0.85, 0.77], [0.4, 0.95], [0, 1]] : [[0, 0.26], [1, 0.45], [0.7, 0.85], [0, 1]], near ? 8 : 5), leaf]]);
  return joined([trunk(0.42, 0.07), [new THREE.IcosahedronGeometry(1, near ? 1 : 0).scale(1, 0.34, 1).translate(0, 0.66, 0), leaf]]);
}

export type ModelName = 'round' | 'cone' | 'column' | 'round-far' | 'cone-far' | 'column-far' | 'modern' | 'plain' | 'old-fashioned' | 'pole' | 'pole-lamp' | 'pit';

export const POLE_TOP = 10.5; // m
/** where wires hang: right of the pole and up it, m */
export const HOOKS: [number, number][] = [[-1, 9.95], [0.35, 9.95], [1, 9.95], [0.18, 7.6]];

export const MODELS: Record<ModelName, () => THREE.BufferGeometry> = {
  round: () => tree('round', true), cone: () => tree('cone', true), column: () => tree('column', true),
  'round-far': () => tree('round', false), 'cone-far': () => tree('cone', false), 'column-far': () => tree('column', false),
  // lights are 1 m high here and stretched up to their height, so what's across keeps its size
  modern: () => joined([[post(0.09, 0.06, -0.05, 1, 6), METAL], [box(0.07, 0.008, 2, 0, 0.995, 0.95), METAL], [box(0.3, 0.011, 0.75, 0, 0.992, 1.75), METAL], [box(0.22, 0.004, 0.6, 0, 0.985, 1.75), LAMP]]),
  plain: () => joined([[post(0.09, 0.07, -0.05, 0.97, 6), METAL], [new THREE.CylinderGeometry(0.035, 0.035, 1.3, 4, 1, true).rotateX(Math.PI / 2 - 0.09).translate(0, 0.98, 0.62).scale(1, 1, 1), METAL], [box(0.26, 0.022, 0.55, 0, 0.99, 1.35), DARK], [box(0.2, 0.006, 0.42, 0, 0.976, 1.35), LAMP]]),
  'old-fashioned': () => joined([[post(0.16, 0.11, -0.05, 0.12, 8), DARK], [post(0.065, 0.05, 0.12, 0.84, 6), DARK], [turned([[0, 0.84], [0.13, 0.855], [0.2, 0.95], [0.14, 0.965]], 6), LAMP], [turned([[0.24, 0.955], [0.06, 0.99], [0, 1.02]], 6), DARK]]),
  pole: () => joined([[post(0.17, 0.11, -0.6, POLE_TOP, 7), WOOD], [box(2.3, 0.13, 0.1, 0, 9.8, 0.13), WOOD], ...HOOKS.slice(0, 3).map(([x]): [THREE.BufferGeometry, number] => [box(0.07, 0.13, 0.07, x, 9.9, 0.13), DARK])]),
  'pole-lamp': () => joined([[box(0.06, 0.06, 1.8, 0, 6.8, 0.95), METAL], [box(0.28, 0.16, 0.6, 0, 6.76, 1.9), DARK], [box(0.2, 0.03, 0.44, 0, 6.67, 1.9), LAMP]]),
  pit: () => joined([[box(1.2, 0.2, 1.2, 0, -0.075, 0), SOIL]]),
};
