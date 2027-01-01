// Buildings drawn by view (2026-12-12-buildings-stage-design.md): the site in chunks, each shown as the
// layout's boxes (colored from the buildings' decisions), coarse (walls whole, windows drawn by the
// facade shader) or in full, by how large it looks: detail where it can be seen. Chunks are derived
// in a pool of workers, nearest first, and boxes stand in until a chunk is ready. In the map view
// every chunk is boxes.

import * as THREE from 'three/webgpu';
import { attribute, clamp, float, fwidth, max, mix, smoothstep, step, vec3 } from 'three/tsl';
import type { RegionNode } from '../../doc/types.js';
import { GLASS, TRIM } from '../../levels/palette.js';
import type { Detail } from '../../levels/types.js';
import { same } from '../../doc/same.js';
import type { PickableMesh } from '../renderers/index.js';
import type { Bands } from '../renderers/layout.js';
import type { Built, BuildItem, FenceItem } from './build.js';
import type { BuildRequest } from './worker.js';

/** Chunk size, m. */
export const CHUNK = 200;
/** How large (px) 10 m must look for a chunk to be drawn in full, or coarse; under that, boxes. Lower
 *  while it's already shown that way, so a chunk at the edge doesn't flicker. */
const FULL_PX = 55, COARSE_PX = 5, HOLD = 0.8;
/** at most this many chunks drawn in detail at once (the farthest go back to boxes) */
const MAX_DETAILED = 120;

/** How a building is drawn: its description, for detail (null: it's only ever a box), and its box's colors (none for a fence: it's too
 *  small to see from there). */
export interface Look { item: BuildItem | FenceItem | null; bands: Bands | null }
/** A building, or a lot's fences. */
export interface Stood { building: RegionNode; look: Look }

type Level = 'box' | Detail;
export interface Chunk {
  key: string;
  buildings: Stood[];
  center: THREE.Vector3;
  radius: number;
  items: (BuildItem | FenceItem)[];
  box: PickableMesh | null;
  shown: Level;
  /** its buildings changed since what's shown was derived */
  stale: boolean;
  meshes: THREE.Mesh[];
  /** the job building it, and at which level */
  pending: { job: number; level: Detail } | null;
  /** the level wanted this frame, and how near (for the queue) */
  want: Level;
  near: number;
}

// One pool for the page: workers start once (each loads the grammar), and jobs carry a number so a
// reply for a view since replaced is dropped.
let pool: { worker: Worker; busy: boolean }[] | null = null;
let nextJob = 1;
const owners = new Map<number, (b: Built) => void>();
function workers() {
  if (!pool) {
    const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) - 2));
    pool = Array.from({ length: n }, () => {
      const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      const w = { worker, busy: false };
      worker.onmessage = (e: MessageEvent<{ job: number; built: Built }>) => {
        w.busy = false;
        const own = owners.get(e.data.job);
        owners.delete(e.data.job);
        own?.(e.data.built);
      };
      return w;
    });
  }
  return pool;
}

/** About where a chunk of fences alone is. */
function middleOf(items: Chunk['items']): THREE.Vector3 {
  const at = items.flatMap(i => ('strips' in i ? i.strips : [])).map(s => new THREE.Vector3(s.poly[0][0], s.ground[0], s.poly[0][1]));
  return at.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(at.length || 1);
}

/** Windows drawn on facade panels: each panel knows where it is along its wall and up its story, and
 *  how the wall's windows lie; glass in a light frame, the wall's color between. */
function facadeMaterial(): THREE.MeshStandardNodeMaterial {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, metalness: 0 });
  const a = attribute<'vec4'>('facadeA', 'vec4'), b = attribute<'vec4'>('facadeB', 'vec4');
  const wall = attribute<'vec3'>('color', 'vec3');
  // a: u, v, wall length, story height; b: windows, glass width, sill, head
  const cell = a.z.div(max(b.x, float(1))), off = a.x.div(cell).fract().sub(0.5).mul(cell).abs();
  const any = step(0.5, b.x), half = b.y.mul(0.5), top = a.w.sub(b.w);
  const inGlass = any.mul(step(off, half)).mul(step(b.z, a.y)).mul(step(a.y, top));
  const inFrame = any.mul(step(off, half.add(0.08))).mul(step(b.z.sub(0.08), a.y)).mul(step(a.y, top.add(0.08)));
  const lin = (hex: number) => { const c = new THREE.Color(hex); return vec3(c.r, c.g, c.b); };
  const sharp = mix(mix(wall, lin(TRIM), inFrame), lin(GLASS), inGlass);
  // Far off a window is a pixel or two and the pattern shimmers: blend to the wall's average (its share
  // of glass) as a window cell narrows under a few pixels. Procedural windows have no mipmaps.
  const share = any.mul(clamp(b.y.div(cell), 0, 1)).mul(clamp(top.sub(b.z).div(max(a.w, float(0.1))), 0, 1));
  const blur = smoothstep(0.3, 0.6, fwidth(a.x).div(cell).max(fwidth(a.y).div(max(a.w, float(0.1)))));
  m.colorNode = mix(sharp, mix(wall, lin(GLASS), share), blur);
  m.roughnessNode = mix(mix(float(0.85), float(0.3), inGlass), mix(float(0.85), float(0.3), share), blur);
  return m;
}

export class BuildingDetail {
  readonly group = new THREE.Group();
  private chunks: Chunk[] = [];
  private materials = {
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1 }),
    facade: facadeMaterial(),
  };
  private disposed = false;
  /** called when what's drawn changes (the shadow map is redrawn) */
  onChange: (() => void) | null = null;

  /** `boxesOf` makes a chunk's box mesh. */
  constructor(buildings: Stood[], private boxesOf: (bs: Stood[]) => PickableMesh | null) {
    this.group.userData.detail = this; // (for tests)
    this.replace(new Set(), buildings);
  }

  /** Takes some buildings away (by id) and adds others. Only the chunks of those that look otherwise are made
   *  again, and those in detail stay as they are until they've been derived. */
  replace(gone: Set<string>, made: Stood[]) {
    const byKey = new Map<string, Stood[]>(), next = new Map(made.map(s => [s.building.id, s])), kept = new Set<string>();
    if (gone.size) for (const c of this.chunks) for (const s of c.buildings) if (gone.has(s.building.id)) {
      const now = next.get(s.building.id), a = s.building, b = now?.building;
      if (b && same(a.geometry, b.geometry) && a.attrs.height === b.attrs.height && same(s.look, now.look)) kept.add(a.id);
    }
    for (const [id, s] of next) {
      const ring = s.building.geometry.footprint[0]?.[0];
      if (!ring?.length || kept.has(id)) continue;
      const x = ring.reduce((t, p) => t + p[0], 0) / ring.length, z = ring.reduce((t, p) => t + p[1], 0) / ring.length;
      const key = `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`, l = byKey.get(key);
      if (l) l.push(s); else byKey.set(key, [s]);
    }
    const has = new Set(this.chunks.map(c => c.key));
    for (const key of byKey.keys()) if (!has.has(key))
      this.chunks.push({ key, buildings: [], center: new THREE.Vector3(), radius: 0, items: [], box: null, shown: 'box', stale: false, meshes: [], pending: null, want: 'box', near: Infinity });
    let changed = false;
    for (const c of this.chunks) {
      const more = byKey.get(c.key) ?? [], stay = gone.size ? c.buildings.filter(s => !gone.has(s.building.id) || kept.has(s.building.id)) : c.buildings;
      if (!more.length && stay.length === c.buildings.length) continue;
      changed = true;
      c.buildings = [...stay, ...more];
      if (c.box) { this.group.remove(c.box.mesh); c.box.mesh.geometry.dispose(); (c.box.mesh.material as THREE.Material).dispose(); }
      c.box = this.boxesOf(c.buildings);
      c.items = c.buildings.flatMap(s => s.look.item ?? []);
      const g = c.box?.mesh.geometry;
      g?.computeBoundingSphere();
      const sphere = g?.boundingSphere ?? new THREE.Sphere(middleOf(c.items), CHUNK * 0.7);
      c.center = sphere.center.clone();
      c.radius = sphere.radius;
      if (c.box) { this.group.add(c.box.mesh); c.box.mesh.visible = c.shown === 'box'; }
      // a job under way is building what it was
      if (c.pending) { owners.delete(c.pending.job); c.pending = null; }
      c.stale = c.shown !== 'box';
    }
    if (changed) this.onChange?.();
  }

  /** The chunks' box meshes, for picking (a hidden one still picks its building). */
  get pickables(): PickableMesh[] { return this.chunks.flatMap(c => (c.box ? [c.box] : [])); }

  /** Each frame: what each chunk should show from this camera (null: the map, boxes everywhere). */
  update(camera: THREE.PerspectiveCamera | null, viewportHeight: number, next: THREE.Vector3 | null = null) {
    if (this.disposed) return;
    const focal = camera ? viewportHeight / (2 * Math.tan((camera.fov * Math.PI) / 360)) : 0;
    for (const c of this.chunks) {
      if (!camera || !c.items.length) { c.want = 'box'; c.near = Infinity; continue; }
      const d = Math.max(1, Math.min(camera.position.distanceTo(c.center), next?.distanceTo(c.center) ?? Infinity) - c.radius), px = (10 * focal) / d;
      const hold = (l: Level) => (c.shown === l || c.pending?.level === l ? HOLD : 1);
      c.want = px > FULL_PX * hold('full') ? 'full' : px > COARSE_PX * hold('coarse') ? 'coarse' : 'box';
      c.near = d;
    }
    // the nearest few in detail
    const detailed = this.chunks.filter(c => c.want !== 'box').sort((a, b) => a.near - b.near);
    for (const c of detailed.slice(MAX_DETAILED)) c.want = 'box';
    let changed = false;
    for (const c of this.chunks) if (c.want === 'box' && c.shown !== 'box') { this.show(c, 'box', []); changed = true; }
    if (changed) this.onChange?.();
    // queue: nearest first, to idle workers
    const pool = detailed.length ? workers() : [];
    for (const c of detailed) {
      if (c.want === 'box' || (c.want === c.shown && !c.stale) || c.pending?.level === c.want) continue;
      const free = pool.find(w => !w.busy);
      if (!free) break;
      const job = nextJob++, level = c.want;
      c.pending = { job, level };
      free.busy = true;
      owners.set(job, built => this.receive(c, job, level, built));
      const msg: BuildRequest = { job, items: c.items, detail: level };
      free.worker.postMessage(msg);
    }
  }

  private receive(c: Chunk, job: number, level: Detail, built: Built) {
    if (this.disposed || c.pending?.job !== job) return;
    c.pending = null;
    if (c.want !== level) return;
    const meshes: THREE.Mesh[] = [];
    const mesh = (positions: Float32Array, colors: Float32Array, material: THREE.Material, extra: Record<string, Float32Array> = {}) => {
      if (!positions.length) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      for (const [name, data] of Object.entries(extra)) g.setAttribute(name, new THREE.BufferAttribute(data, 4));
      g.computeVertexNormals();
      const m = new THREE.Mesh(g, material);
      m.castShadow = true; m.receiveShadow = true;
      meshes.push(m);
    };
    mesh(built.solid.positions, built.solid.colors, this.materials.solid);
    mesh(built.glass.positions, built.glass.colors, this.materials.glass);
    mesh(built.facade.positions, built.facade.colors, this.materials.facade, { facadeA: built.facade.a, facadeB: built.facade.b });
    this.show(c, level, meshes);
    this.onChange?.();
  }

  private show(c: Chunk, level: Level, meshes: THREE.Mesh[]) {
    for (const m of c.meshes) { this.group.remove(m); m.geometry.dispose(); }
    c.meshes = meshes;
    for (const m of meshes) this.group.add(m);
    c.shown = level;
    c.stale = false;
    if (c.box) c.box.mesh.visible = level === 'box';
  }

  ready(): boolean { return this.chunks.every(c => c.want === c.shown && !c.stale); }

  /** Triangles drawn in detail now, and chunks by level: for the panel and for tuning. */
  stats() {
    const out = { box: 0, coarse: 0, full: 0, triangles: 0 };
    for (const c of this.chunks) { out[c.shown]++; for (const m of c.meshes) out.triangles += m.geometry.getAttribute('position').count / 3; }
    return out;
  }

  dispose() {
    this.disposed = true;
    for (const c of this.chunks) { c.meshes.forEach(m => m.geometry.dispose()); if (c.pending) owners.delete(c.pending.job); }
    Object.values(this.materials).forEach(m => m.dispose());
  }
}
