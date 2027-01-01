// Raised sidewalks and curbs where the camera is near enough to tell (15 cm is a pixel or two at the edge),
// made a chunk at a time, nearest first. The top wears the ground's own material, which looks its paint up by
// place, so it always matches the ground.

import * as THREE from 'three/webgpu';
import type { Pose } from '../controls/frame.js';
import { UNKNOWN, type Ahead, type Live } from '../renderers/index.js';
import type { GroundIndex } from './drape.js';
import type { StreetPaint } from './paint.js';
import { raise, raisedAt, type Raised } from './raised.js';

const CHUNK = 80; // m
const NEAR = 150, FAR = 190; // m: made within, dropped beyond
const FACE = 0xcfcbc1;

interface Chunk { i: number; j: number; r: Raised; meshes: THREE.Mesh[]; stale: boolean }

export class CurbDetail implements Live {
  readonly group = new THREE.Group();
  onChange: (() => void) | null = null;
  /** ms each chunk took, newest last */
  readonly times: number[] = [];
  private chunks = new Map<string, Chunk>();
  private face = new THREE.MeshStandardNodeMaterial({ color: FACE, roughness: 0.9, metalness: 0, side: THREE.DoubleSide });

  /** `top` is the ground's material, which owns itself. */
  constructor(private paint: () => StreetPaint, private ground: () => GroundIndex, private top: THREE.Material) {}

  update(camera: THREE.PerspectiveCamera | null, _tall = 0, ahead: Ahead = UNKNOWN) {
    this.group.visible = !!camera;
    if (!camera) return;
    const { x, y, z } = camera.position, floor = this.ground().at([x, z]) ?? 0;
    const far = (i: number, j: number) => Math.hypot(Math.max(0, i * CHUNK - x, x - (i + 1) * CHUNK), Math.max(0, y - floor), Math.max(0, j * CHUNK - z, z - (j + 1) * CHUNK));
    // (one that's stale and too far off to be made again would go on showing what was there)
    const going = [ahead.now, ...ahead.next].flat(), soon = (c: Chunk, d: number) => going.some(({ at }) => this.far(c.i, c.j, at) <= d);
    for (const [k, c] of this.chunks) if ((far(c.i, c.j) > FAR && !soon(c, FAR)) || (c.stale && far(c.i, c.j) >= NEAR && !soon(c, NEAR))) { this.drop(c); this.chunks.delete(k); }
    // one a frame, the nearest
    let best: [number, number] | null = null, bd = NEAR;
    for (let i = Math.floor((x - NEAR) / CHUNK); i <= Math.floor((x + NEAR) / CHUNK); i++) for (let j = Math.floor((z - NEAR) / CHUNK); j <= Math.floor((z + NEAR) / CHUNK); j++) {
      const c = this.chunks.get(`${i},${j}`), d = far(i, j);
      if (d < bd && (!c || c.stale)) { bd = d; best = [i, j]; }
    }
    if (!best) for (const from of [ahead.now, ...ahead.next]) if ((best = this.missing(from))) break;
    if (best) this.make(...best);
  }
  ready(from: Pose[]): boolean { return !this.missing(from); }

  /** How far a chunk is from a place, over the ground there. */
  private far(i: number, j: number, [x, y, z]: readonly number[]) {
    return Math.hypot(Math.max(0, i * CHUNK - x, x - (i + 1) * CHUNK), Math.max(0, y - (this.ground().at([x, z]) ?? 0)), Math.max(0, j * CHUNK - z, z - (j + 1) * CHUNK));
  }
  /** One that's wanted near these places and hasn't been made. */
  private missing(from: Pose[]): [number, number] | null {
    for (const { at } of from) {
      if (at[1] - (this.ground().at([at[0], at[2]]) ?? 0) >= NEAR) continue;
      for (let i = Math.floor((at[0] - NEAR) / CHUNK); i <= Math.floor((at[0] + NEAR) / CHUNK); i++) for (let j = Math.floor((at[2] - NEAR) / CHUNK); j <= Math.floor((at[2] + NEAR) / CHUNK); j++) {
        const c = this.chunks.get(`${i},${j}`);
        if ((!c || c.stale) && this.far(i, j, at) < NEAR) return [i, j];
      }
    }
    return null;
  }

  private make(i: number, j: number) {
    const t0 = performance.now(), box = { minX: i * CHUNK, minZ: j * CHUNK, maxX: (i + 1) * CHUNK, maxZ: (j + 1) * CHUNK };
    const r = raise(this.paint().curbsIn(box), box, this.ground()), was = this.chunks.get(`${i},${j}`), meshes: THREE.Mesh[] = [];
    const mesh = (pos: number[], normals: number[], material: THREE.Material, weights?: number[]) => {
      if (!pos.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      if (weights) g.setAttribute('weights', new THREE.Float32BufferAttribute(weights, 4));
      const m = new THREE.Mesh(g, material);
      m.receiveShadow = true;
      meshes.push(m);
    };
    mesh(r.top.pos, r.top.normals, this.top, r.top.weights);
    mesh(r.face.pos, r.face.normals, this.face);
    if (was) this.drop(was);
    for (const m of meshes) this.group.add(m);
    this.chunks.set(`${i},${j}`, { i, j, r, meshes, stale: false });
    this.times.push(performance.now() - t0);
    if (this.times.length > 50) this.times.shift();
  }

  /** The streets changed: what's shown stays until it's made again. */
  again() { for (const c of this.chunks.values()) c.stale = true; }

  /** How far what's raised stands over the ground at a point, where it's been made. */
  at(x: number, z: number): number {
    const c = this.chunks.get(`${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`);
    return c ? raisedAt(c.r, [x, z]) : 0;
  }

  private drop(c: Chunk) { for (const m of c.meshes) { this.group.remove(m); m.geometry.dispose(); } }
  dispose() { for (const c of this.chunks.values()) this.drop(c); this.chunks.clear(); this.face.dispose(); }
}
