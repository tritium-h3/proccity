// What stands along the streets and grows in parks, woods and open ground, drawn near the camera: worked out a chunk at a time, nearest first, and every
// tree of one shape drawn at once from one model. Trees thin to their simplest beyond a few hundred meters and
// end where they'd be specks; lights and wires end sooner, and the small things soonest. Nothing in the map view.

import * as THREE from 'three/webgpu';
import type { BlockSide } from '../../stages/furniture/sides.js';
import type { Placer, Standing, Wire } from '../../stages/furniture/place.js';
import { pointAt } from '../../grammar/line.js';
import type { Junction } from '../../stages/streets/network.js';
import type { Pose } from '../controls/frame.js';
import { UNKNOWN, type Ahead, type Live } from '../renderers/index.js';
import type { GroundIndex } from '../streets/drape.js';
import { plant, type Ground } from '../../stages/furniture/planting.js';
import { bounds } from '../../grammar/polygon.js';
import { same } from '../../doc/same.js';
import { HOOKS, MODELS, type ModelName } from './models.js';

const CHUNK = 200; // m
const FAR = 1600, LIGHTS = 700, SMALL = 320, FULL = 260, PITS = 200; // m from the camera to a chunk
const BUDGET = 4; // ms a frame
const STEP = 25; // m the camera moves before what's shown is gone over again
const SAG = 0.02, HANGS = 6; // of a span; pieces of a hanging wire

/** Instances of one model: a matrix and a color each. */
interface Batch { matrices: number[]; colors: number[] }
interface Chunk { made: boolean; stale: boolean; near: Map<ModelName, Batch>; far: Map<ModelName, Batch>; lights: Map<ModelName, Batch>; small: Map<ModelName, Batch>; pits: Map<ModelName, Batch>; wires: number[] }

/** a tree in the grass, for what a street's has besides */
const TREE: Omit<Standing, 'at'> = { kind: 'tree', t: 0, face: [0, 1], lift: 0, rise: 0, look: 'round', tall: 0, wide: 0, tint: 0 } as Omit<Standing, 'at'>;

export class FurnitureDetail implements Live {
  readonly group = new THREE.Group();
  onChange: (() => void) | null = null;
  /** ms each chunk took, newest last */
  readonly times: number[] = [];
  /** the block sides, junctions and planted ground in each chunk */
  private within = new Map<string, { sides: BlockSide[]; junctions: Junction[]; grounds: Ground[] }>();
  private chunks = new Map<string, Chunk>();
  private meshes = new Map<ModelName, THREE.InstancedMesh>();
  private wires: THREE.LineSegments | null = null;
  private material = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
  private wire = new THREE.LineBasicNodeMaterial({ color: 0x2e3133, transparent: true, opacity: 0.75 });
  private at: THREE.Vector3 | null = null;
  private waiting = 0;
  /** the view what's shown is for, where that's known */
  private known: Pose[] | null = null;

  constructor(private placer: Placer, private ground: () => GroundIndex, private grounds: Ground[] = []) { this.gather(); }

  private gather() {
    this.within.clear();
    const chunk = (k: string) => { let l = this.within.get(k); if (!l) this.within.set(k, l = { sides: [], junctions: [], grounds: [] }); return l; };
    const at = (p: readonly [number, number]) => chunk(`${Math.floor(p[0] / CHUNK)},${Math.floor(p[1] / CHUNK)}`);
    for (const g of this.grounds) {
      const b = bounds(g.footprint);
      for (let i = Math.floor(b.minX / CHUNK); i <= Math.floor(b.maxX / CHUNK); i++) for (let j = Math.floor(b.minZ / CHUNK); j <= Math.floor(b.maxZ / CHUNK); j++) chunk(`${i},${j}`).grounds.push(g);
    }
    for (const road of this.placer.around.net.roads.values()) for (const b of this.placer.of(road)) {
      at(pointAt(road.ext, (b.link.from + b.link.to) / 2)).sides.push(b);
    }
    for (const j of this.placer.around.net.junctions) at(j.at).junctions.push(j);
  }

  /** The streets, driveways or answers changed (`placer`), or the ground where things grow: what's shown stays until it's made again. */
  again(placer: Placer | null, grounds: Ground[]) {
    const was = this.within;
    this.placer = placer ?? this.placer;
    this.grounds = grounds;
    this.within = new Map();
    this.gather();
    for (const [k, c] of this.chunks) {
      const now = this.within.get(k);
      if (!now) this.chunks.delete(k); else if (placer || !same(was.get(k)?.grounds, now.grounds)) c.stale = true;
    }
    this.at = null;
    this.coming = new WeakMap();
  }

  /** The chunks near any of these places, nearest first. */
  private near(from: readonly (readonly number[])[]): { k: string; d: number }[] {
    const out = new Map<string, number>();
    for (const [x, y, z] of from) {
      const up = Math.max(0, y - (this.ground().at([x, z]) ?? 0));
      if (up < FAR) for (let i = Math.floor((x - FAR) / CHUNK); i <= Math.floor((x + FAR) / CHUNK); i++) for (let j = Math.floor((z - FAR) / CHUNK); j <= Math.floor((z + FAR) / CHUNK); j++) {
        const k = `${i},${j}`, d = Math.hypot(Math.max(0, i * CHUNK - x, x - (i + 1) * CHUNK), up, Math.max(0, j * CHUNK - z, z - (j + 1) * CHUNK));
        if (d < Math.min(FAR, out.get(k) ?? Infinity) && this.within.has(k)) out.set(k, d);
      }
    }
    return [...out].map(([k, d]) => ({ k, d })).sort((a, b) => a.d - b.d);
  }
  private unmade(near: { k: string }[]) { return near.filter(({ k }) => { const c = this.chunks.get(k); return !c || c.stale; }); }
  private makeSome(left: { k: string }[], t0: number): number {
    let made = 0;
    for (const { k } of left) { if (made && performance.now() - t0 > BUDGET) break; this.make(k); made++; }
    return made;
  }
  /** what's still to be made for the views to come, soonest first, worked out once for each */
  private coming = new WeakMap<Pose[], { k: string }[]>();
  private toCome(from: Pose[]) {
    let l = this.coming.get(from);
    if (!l || l.length) this.coming.set(from, l = this.unmade(l ?? this.near(from.map(p => p.at))));
    return l;
  }
  ready(from: Pose[]): boolean { return !this.toCome(from).length; }

  update(camera: THREE.PerspectiveCamera | null, _tall = 0, ahead: Ahead = UNKNOWN) {
    this.group.visible = !!camera;
    if (!camera) return;
    // (in a view that's known, what's near any of it is shown for all of it)
    const p = camera.position, known = ahead.now.length ? ahead.now : null, moved = !this.at || known !== this.known || (!known && this.at.distanceTo(p) > STEP);
    if (!moved && !this.waiting) {
      const t0 = performance.now(), left = ahead.next.flatMap(v => this.toCome(v));
      if (left.length) this.makeSome(left, t0);
      return;
    }
    this.known = known;
    const near = this.near(known ? known.map(v => v.at) : [p.toArray()]);
    const t0 = performance.now(), left = this.unmade(near), made = this.makeSome(left, t0);
    const had = this.waiting;
    this.waiting = left.length - made;
    // while many are being made, what's shown catches up every so often
    if (moved || !this.waiting || Math.floor(had / 12) !== Math.floor(this.waiting / 12)) { this.at = p.clone(); this.show(near); this.onChange?.(); }
  }

  private make(k: string) {
    const t0 = performance.now(), c: Chunk = { made: true, stale: false, near: new Map(), far: new Map(), lights: new Map(), small: new Map(), pits: new Map(), wires: [] }, ground = this.ground();
    const y = (s: Standing) => (ground.at(s.at) ?? 0) + s.lift, m = new THREE.Matrix4(), color = new THREE.Color();
    const add = (to: Map<ModelName, Batch>, name: ModelName, s: Standing, base: number, across: number, tall: number, /** how the ground slopes along x and z */ lie: [number, number] = [0, 0]) => {
      let b = to.get(name);
      if (!b) to.set(name, b = { matrices: [], colors: [] });
      // x, up, and z toward the roadway
      const [fx, fz] = s.face;
      m.set(fz * across, 0, fx * across, s.at[0], lie[0], tall, lie[1], base, -fx * across, 0, fz * across, s.at[1], 0, 0, 0, 1);
      for (const v of m.elements) b.matrices.push(v);
      b.colors.push(color.r, color.g, color.b);
    };
    const shade = (tint: number) => { const v = 0.86 + 0.26 * tint, warm = ((tint * 7) % 1) * 0.14 - 0.07; color.setRGB(v * (1 + warm), v, v * (1 - warm)); };
    // how the ground under a thing slopes, over `by` m along the street and half a meter across it
    const lie = (s: Standing, by: number): [number, number] => {
      const [fx, fz] = s.face, mid = ground.at(s.at) ?? 0, at = (x: number, z: number) => ground.at([s.at[0] + fz * x + fx * z, s.at[1] - fx * x + fz * z]) ?? mid;
      return [(at(by, 0) - at(-by, 0)) / (2 * by), at(0, 0.5) - at(0, -0.5) + s.rise];
    };
    const { sides, junctions, grounds } = this.within.get(k)!, [ci, cj] = k.split(',').map(Number);
    for (const g of grounds) for (const t of plant(g, { minX: ci * CHUNK, minZ: cj * CHUNK, maxX: (ci + 1) * CHUNK, maxZ: (cj + 1) * CHUNK })) {
      const s: Standing = { ...TREE, at: t.at }, base = y(s);
      shade(t.tint);
      add(c.near, t.look, s, base, t.wide, t.tall);
      add(c.far, `${t.look}-far` as ModelName, s, base, t.wide, t.tall);
    }
    for (const { things, wires } of [...sides.map(b => this.placer.on(b)), ...junctions.map(j => ({ things: this.placer.at(j), wires: [] }))]) {
      for (const s of things) {
        const base = y(s);
        if (s.kind === 'tree') {
          shade(s.tint);
          add(c.near, s.look as ModelName, s, base, s.wide, s.tall);
          add(c.far, `${s.look}-far` as ModelName, s, base, s.wide, s.tall);
          color.setRGB(1, 1, 1);
          if (s.pit) add(c.pits, 'pit', s, base, 1, 1, lie(s, 0.5));
        } else {
          color.setRGB(1, 1, 1);
          if (s.kind === 'signal') add(c.lights, `signal-${s.look}` as ModelName, s, base, 1, 1);
          else if (s.kind !== 'pole' && s.kind !== 'light') add(s.kind === 'shelter' ? c.lights : c.small, s.kind, s, base, 1, 1, s.kind === 'shelter' ? lie(s, 1.8) : s.kind === 'bench' ? lie(s, 0.7) : undefined);
          else if (s.kind === 'pole') add(c.lights, 'pole', s, base, 1, 1);
          else { add(c.lights, s.look as ModelName, s, base, 1, s.tall); add(c.lights, `${s.look}-head` as ModelName, s, base + s.tall, 1, 1); }
          if (s.lamp) add(c.lights, 'pole-lamp', s, base, 1, 1);
        }
      }
      for (const w of wires) this.hang(w, y, c.wires);
    }
    this.chunks.set(k, c);
    this.times.push(performance.now() - t0);
    if (this.times.length > 200) this.times.shift();
  }

  /** A span's wires, each hanging a little. */
  private hang({ from, to }: Wire, y: (s: Standing) => number, out: number[]) {
    const long = Math.hypot(to.at[0] - from.at[0], to.at[1] - from.at[1]), a0 = y(from), b0 = y(to);
    const hook = (s: Standing, x: number): [number, number] => [s.at[0] + s.face[1] * x + s.face[0] * 0.13, s.at[1] - s.face[0] * x + s.face[1] * 0.13];
    for (const [x, h] of HOOKS) {
      const a = hook(from, x), b = hook(to, x), at = (i: number) => { const u = i / HANGS; return [a[0] + (b[0] - a[0]) * u, a0 + (b0 - a0) * u + h - 4 * SAG * long * u * (1 - u), a[1] + (b[1] - a[1]) * u]; };
      for (let i = 0; i < HANGS; i++) out.push(...at(i), ...at(i + 1));
    }
  }

  private show(near: { k: string; d: number }[]) {
    const all = new Map<ModelName, Batch[]>(), wires: number[][] = [];
    const take = (from: Map<ModelName, Batch>) => { for (const [name, b] of from) { const l = all.get(name); if (l) l.push(b); else all.set(name, [b]); } };
    for (const { k, d } of near) {
      const c = this.chunks.get(k);
      if (!c) continue;
      take(d < FULL ? c.near : c.far);
      if (d < LIGHTS) { take(c.lights); if (c.wires.length) wires.push(c.wires); }
      if (d < SMALL) take(c.small);
      if (d < PITS) take(c.pits);
    }
    for (const name of Object.keys(MODELS) as ModelName[]) this.fill(name, all.get(name) ?? []);
    if (this.wires) { this.group.remove(this.wires); this.wires.geometry.dispose(); this.wires = null; }
    if (wires.length) {
      const pos = new Float32Array(wires.reduce((t, w) => t + w.length, 0));
      let i = 0;
      for (const w of wires) { pos.set(w, i); i += w.length; }
      this.wires = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)), this.wire);
      this.wires.frustumCulled = false;
      this.group.add(this.wires);
    }
  }

  private fill(name: ModelName, batches: Batch[]) {
    const count = batches.reduce((t, b) => t + b.matrices.length / 16, 0);
    let mesh = this.meshes.get(name);
    if (!count) { if (mesh) mesh.visible = false; return; }
    if (!mesh || mesh.instanceMatrix.count < count) {
      const room = Math.max(256, 2 ** Math.ceil(Math.log2(count * 1.2))), geometry = mesh?.geometry ?? MODELS[name]();
      if (mesh) { this.group.remove(mesh); mesh.dispose(); }
      mesh = new THREE.InstancedMesh(geometry, this.material, room);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(room * 3), 3);
      mesh.frustumCulled = false; // its instances are all about the camera
      mesh.castShadow = name !== 'pit';
      mesh.receiveShadow = true;
      this.meshes.set(name, mesh);
      this.group.add(mesh);
    }
    let i = 0;
    for (const b of batches) { mesh.instanceMatrix.array.set(b.matrices, i * 16); mesh.instanceColor!.array.set(b.colors, i * 3); i += b.matrices.length / 16; }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
    mesh.count = count;
    mesh.visible = true;
  }

  /** how many of each model are shown, for tests and measuring */
  get shown(): Record<string, number> { return Object.fromEntries([...this.meshes].map(([k, m]) => [k, m.visible ? m.count : 0])); }

  dispose() {
    for (const m of this.meshes.values()) { m.geometry.dispose(); m.dispose(); }
    this.wires?.geometry.dispose();
    this.material.dispose();
    this.wire.dispose();
  }
}
