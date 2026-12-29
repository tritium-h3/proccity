// The cascade at run time: one texture per level, repainted by the paint worker as the camera's
// ground focus moves, and a uniform per level (minX, minZ, size, ready) that the ground shader
// reads. Textures are updated in place, so materials are never rebuilt. A level shows only once
// painted for its current placement; until then the next coarser one does.

import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';
import { bounds } from '../../grammar/polygon.js';
import { buffersOf, pack, type Painted } from '../paint/index.js';
import { tilesUnder, type Frame } from '../paint/tiles.js';
import { Sharp } from './sharp.js';
import type { MeshReply, PaintReply, PaintRequest, TilesReply } from '../paint/protocol.js';
import { accepts, cascadeSizes, liveLevels, place, PX, SS, type LevelPlace } from './layout.js';

export interface CascadeLevel {
  texture: THREE.DataTexture;
  /** minX, minZ, size, ready (0 or 1) */
  place: UniformNode<'vec4'>;
}

interface State { size: number; shown: LevelPlace | null; pending: boolean; /** painted over since it was asked for: shown until it's repainted */ stale: boolean }

export class Cascade {
  readonly levels: CascadeLevel[];
  /** the ground near the camera, drawn afresh for each view */
  readonly sharp = new Sharp();
  private near: { pending: boolean; stale: boolean; want: LevelPlace | null; /** pixel it was made for */ pixel: number } = { pending: false, stale: false, want: null, pixel: 0 };
  /** worker paint times (ms) of the most recent repaints, newest last */
  readonly times: number[] = [];
  private states: State[];
  private worker: Worker;
  private view = 0;
  private hasPolys = false;
  /** the site's own picture, beyond the levels: which of its squares are to be painted again, and where they go */
  private far: { frame: Frame; put(tiles: Uint32Array, pixels: Uint8Array): void; want: Set<number>; pending: boolean } | null = null;
  /** which each of the footprints is to the worker: they're counted as they come */
  private numbers = new Map<Painted, number>();
  private count = 0;
  private focus: [number, number] = [0, 0];

  constructor(siteSize: number) {
    const sizes = cascadeSizes(siteSize);
    this.states = sizes.map(size => ({ size, shown: null, pending: false, stale: false }));
    this.levels = sizes.map(() => {
      const texture = new THREE.DataTexture(new Uint8Array(PX * PX * 4), PX, PX, THREE.RGBAFormat);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearMipmapLinearFilter; // seen at a slant, thin lines broke up without
      texture.generateMipmaps = true;
      texture.anisotropy = 8;
      texture.needsUpdate = true;
      return { texture, place: uniform(new THREE.Vector4(0, 0, 1, 0)) };
    });
    this.worker = new Worker(new URL('../paint/worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<PaintReply | MeshReply | TilesReply>) => {
      const r = e.data;
      if (r.type === 'mesh') this.receiveMesh(r);
      else if (r.type === 'paint') this.receive(r);
      else if (r.view === this.view && this.far) { this.far.pending = false; this.far.put(r.tiles, r.pixels); }
    };
  }

  /** Forget everything painted: the next view may not be tinted at all. */
  clear() {
    this.view++;
    this.hasPolys = false;
    this.numbers.clear();
    this.far = null;
    this.near = { pending: false, stale: false, want: null, pixel: 0 };
    this.sharp.drop();
    this.states.forEach((s, i) => { s.pending = false; this.hide(i); });
  }
  private hide(level: number) {
    const s = this.states[level];
    s.shown = null; s.stale = false;
    this.levels[level].place.value.w = 0;
  }

  /** What's painted, and the site's own picture of it: `put` takes the squares of it that are painted again. */
  setPolys(polys: Painted[], frame: Frame, put: (tiles: Uint32Array, pixels: Uint8Array) => void) {
    this.clear();
    this.far = { frame, put, want: new Set(), pending: false };
    const packed = pack(polys);
    const msg: PaintRequest = { type: 'polys', view: this.view, polys: packed };
    this.worker.postMessage(msg, buffersOf(packed) as ArrayBuffer[]);
    this.numbers = new Map(polys.map((p, i) => [p, i]));
    this.count = polys.length;
    this.hasPolys = true;
  }

  /** Takes some footprints away and paints others: what's shown stays until it's repainted. */
  change({ gone, made }: { gone: Painted[]; made: Painted[] }) {
    if (!this.hasPolys || !(gone.length + made.length)) return;
    const packed = pack(made), boxes = [...gone, ...made].map(p => bounds(p.footprint));
    const msg: PaintRequest = { type: 'change', view: this.view, gone: Uint32Array.from(gone, p => this.numbers.get(p)!), made: packed };
    this.worker.postMessage(msg, [msg.gone.buffer, ...buffersOf(packed)] as ArrayBuffer[]);
    for (const p of gone) this.numbers.delete(p);
    for (const p of made) this.numbers.set(p, this.count++);
    const over = (at: LevelPlace | null) => !!at && boxes.some(b => at.minX < b.maxX && at.minZ < b.maxZ && at.minX + at.size > b.minX && at.minZ + at.size > b.minZ);
    for (const s of this.states) if (s.pending || over(s.shown)) s.stale = true;
    if (this.near.pending || over(this.sharp.shown)) this.near.stale = true;
    const { frame, want } = this.far!, pixel = frame.size / frame.px;
    tilesUnder([...gone, ...made].filter(p => pixel <= (p.upTo ?? Infinity)), frame, want);
  }

  update(focus: [number, number], groundPerScreenPixel: number) {
    this.focus = focus;
    if (!this.hasPolys) return;
    const live = liveLevels(this.states.map(s => s.size), PX, groundPerScreenPixel);
    // Coarse levels first: they cover more of the view and are seen sooner.
    for (let i = this.states.length - 1; i >= 0; i--) {
      const s = this.states[i];
      if (s.pending) continue;
      if (!live[i]) {
        // Too fine to be worth painting, but it's drawn over the coarser ones: not with what has since been painted over.
        if (s.stale) this.hide(i);
        continue;
      }
      const want = place(s.size, focus);
      if (s.shown && !s.stale && accepts(s.shown, want)) continue;
      s.pending = true;
      s.stale = false;
      const msg: PaintRequest = { type: 'paint', view: this.view, level: i, place: want, px: PX, ss: SS };
      this.worker.postMessage(msg);
    }
    // The site's own, seen least, once those are done.
    const far = this.far;
    if (far?.want.size && !far.pending && !this.near.pending && !this.states.some(s => s.pending)) {
      const msg: PaintRequest = { type: 'tiles', view: this.view, tiles: Uint32Array.from(far.want), frame: far.frame };
      far.want.clear();
      far.pending = true;
      this.worker.postMessage(msg);
    }
  }

  /** The window to draw sharp, and the size of a pixel (m) where it's seen nearest; null for none. */
  updateNear(window: { size: number; focus: [number, number] } | null, pixel: number) {
    const n = this.near;
    if (!window) { n.want = null; this.sharp.drop(); return; }
    if (!this.hasPolys) return;
    const want = n.want = place(window.size, window.focus), shown = this.sharp.shown;
    // thin things are left out of a window made for a coarser view: made again once much nearer
    if (n.pending || (shown && !n.stale && accepts(shown, want) && pixel > n.pixel / 2)) return;
    n.pending = true; n.stale = false; n.pixel = pixel;
    const msg: PaintRequest = { type: 'mesh', view: this.view, place: want, pixel };
    this.worker.postMessage(msg);
  }

  private receiveMesh(r: MeshReply) {
    if (r.view !== this.view) return;
    this.near.pending = false;
    if (this.near.want) this.sharp.set(r.mesh, r.place); // (the camera may have moved on: still nearer right than none)
  }

  private receive(r: PaintReply) {
    if (r.view !== this.view) return; // painted for a view since replaced
    const s = this.states[r.level], lv = this.levels[r.level];
    s.pending = false;
    this.times.push(r.ms);
    if (this.times.length > 50) this.times.shift();
    // The camera moved on while it was painting: drop it; the next update asks again.
    // (What it shows is still from before it asked.)
    if (!accepts(place(s.size, this.focus), r.place)) { s.stale = !!s.shown; return; }
    (lv.texture.image as { data: Uint8Array }).data = r.pixels;
    lv.texture.needsUpdate = true;
    lv.place.value.set(r.place.minX, r.place.minZ, r.place.size, 1);
    s.shown = r.place;
  }

  dispose() {
    this.worker.terminate();
    this.sharp.dispose();
    this.levels.forEach(l => l.texture.dispose());
  }
}
