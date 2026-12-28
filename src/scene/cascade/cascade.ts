// The cascade at run time: one texture per level, repainted by the paint worker as the camera's
// ground focus moves, and a uniform per level (minX, minZ, size, ready) that the ground shader
// reads. Textures are updated in place, so materials are never rebuilt. A level shows only once
// painted for its current placement; until then the next coarser one does.

import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';
import { bounds } from '../../grammar/polygon.js';
import { pack, type Painted } from '../paint/index.js';
import { Sharp } from './sharp.js';
import type { MeshReply, PaintReply, PaintRequest } from '../paint/protocol.js';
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
    this.worker.onmessage = (e: MessageEvent<PaintReply | MeshReply>) => (e.data.type === 'mesh' ? this.receiveMesh(e.data) : this.receive(e.data));
  }

  /** Forget everything painted: the next view may not be tinted at all. */
  clear() {
    this.view++;
    this.hasPolys = false;
    this.near = { pending: false, stale: false, want: null, pixel: 0 };
    this.sharp.drop();
    this.states.forEach((s, i) => { s.shown = null; s.pending = false; s.stale = false; this.levels[i].place.value.w = 0; });
  }

  setPolys(polys: Painted[]) {
    this.clear();
    const packed = pack(polys);
    const msg: PaintRequest = { type: 'polys', view: this.view, polys: packed };
    this.worker.postMessage(msg, [packed.coords.buffer, packed.rings.buffer, packed.polys.buffer, packed.footprints.buffer, packed.rgba.buffer]);
    this.hasPolys = true;
  }

  /** Paints more footprints over those already there: what's shown stays until it's repainted. */
  paintOver(polys: Painted[]) {
    if (!this.hasPolys || !polys.length) return;
    const packed = pack(polys), b = bounds(polys.flatMap(p => p.footprint));
    const msg: PaintRequest = { type: 'over', view: this.view, polys: packed };
    this.worker.postMessage(msg, [packed.coords.buffer, packed.rings.buffer, packed.polys.buffer, packed.footprints.buffer, packed.rgba.buffer]);
    const over = (at: LevelPlace | null) => !!at && at.minX < b.maxX && at.minZ < b.maxZ && at.minX + at.size > b.minX && at.minZ + at.size > b.minZ;
    for (const s of this.states) if (s.pending || over(s.shown)) s.stale = true;
    if (this.near.pending || over(this.sharp.shown)) this.near.stale = true;
  }

  update(focus: [number, number], groundPerScreenPixel: number) {
    this.focus = focus;
    if (!this.hasPolys) return;
    const live = liveLevels(this.states.map(s => s.size), PX, groundPerScreenPixel);
    // Coarse levels first: they cover more of the view and are seen sooner.
    for (let i = this.states.length - 1; i >= 0; i--) {
      const s = this.states[i];
      if (!live[i] || s.pending) continue;
      const want = place(s.size, focus);
      if (s.shown && !s.stale && accepts(s.shown, want)) continue;
      s.pending = true;
      s.stale = false;
      const msg: PaintRequest = { type: 'paint', view: this.view, level: i, place: want, px: PX, ss: SS };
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
    if (!accepts(place(s.size, this.focus), r.place)) return;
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
