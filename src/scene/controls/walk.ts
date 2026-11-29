// Walk view: first person at eye height on the road network (the FPS model: keyboard moves, mouse
// looks). Movement goes through the network's `move`, which keeps the walker on roads and slides
// along their edges. The eye follows what you stand on (ground or bridge deck), smoothed so it
// doesn't jolt over the terrain's facets. Click to capture the mouse; Esc frees it (the browser's
// rule for pointer lock); F leaves walking.

import * as THREE from 'three/webgpu';
import type { Point2 } from '../../doc/types.js';
import type { RoadNetwork } from '../walk/network.js';
import type { GroundAt } from './maths.js';

const EYE = 1.7;
const WALK = 2, RUN = 8; // m/s (Claude's call: 1.4 m/s across a 10 km city is tedious)
const LOOK = 0.0025;
const PITCH = (85 * Math.PI) / 180;
const SMOOTH = 0.2; // s

export class WalkControls {
  enabled = false;
  pos: Point2 = [0, 0];
  yaw = 0;
  pitch = 0;
  network: RoadNetwork | null = null;
  onLeave: (() => void) | null = null;
  private eye: number | null = null;
  private keys = new Set<string>();

  constructor(private cam: THREE.PerspectiveCamera, private dom: HTMLCanvasElement, private surface: () => GroundAt | undefined) {
    dom.addEventListener('click', this.onClick);
    document.addEventListener('mousemove', this.onMouse);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.onBlur);
  }

  place(p: Point2, yaw: number) {
    this.pos = p;
    this.yaw = yaw;
    this.pitch = 0;
    this.eye = null;
  }

  update(dt: number) {
    if (!this.enabled) return;
    const k = (c: string) => (this.keys.has(c) ? 1 : 0);
    const fwd = k('KeyW') - k('KeyS'), right = k('KeyD') - k('KeyA');
    if ((fwd || right) && this.network) {
      const v = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') ? RUN : WALK) * dt / Math.hypot(fwd, right);
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      this.pos = this.network.move(this.pos, [this.pos[0] + (fx * fwd - fz * right) * v, this.pos[1] + (fz * fwd + fx * right) * v]);
    }
    const s = this.surface();
    const want = (s ? s(this.pos[0], this.pos[1]) : 0) + EYE;
    this.eye = this.eye === null ? want : this.eye + (want - this.eye) * Math.min(1, dt / SMOOTH);
    this.cam.position.set(this.pos[0], this.eye, this.pos[1]);
    this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    this.cam.near = 0.1;
    this.cam.far = 6000;
    this.cam.updateProjectionMatrix();
  }

  private onClick = () => {
    if (!this.enabled || document.pointerLockElement === this.dom) return;
    // Refused in some contexts (headless Chrome, an unfocused page): looking just waits.
    Promise.resolve(this.dom.requestPointerLock?.()).catch(() => {});
  };
  private onMouse = (e: MouseEvent) => {
    if (!this.enabled || document.pointerLockElement !== this.dom) return;
    this.yaw -= e.movementX * LOOK;
    this.pitch = Math.min(PITCH, Math.max(-PITCH, this.pitch - e.movementY * LOOK));
  };
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
    if (e.type === 'keydown' && this.enabled) {
      if (e.code === 'KeyF') { this.onLeave?.(); return; }
      this.keys.add(e.code);
    } else this.keys.delete(e.code);
  };
  private onBlur = () => this.keys.clear();

  /** Stop walking: free the mouse, forget held keys. */
  release() {
    this.keys.clear();
    if (document.pointerLockElement === this.dom) document.exitPointerLock();
  }

  dispose() {
    this.release();
    this.dom.removeEventListener('click', this.onClick);
    document.removeEventListener('mousemove', this.onMouse);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.onBlur);
  }
}

/** The heading along the road nearest `p`, the way closer to `prefer`. */
export function headingAlong(lines: Point2[][], p: Point2, prefer: number): number {
  let best: [Point2, Point2] | null = null, bd = Infinity;
  for (const line of lines) for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1];
    const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
    const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2)) : 0;
    const d = Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]);
    if (d < bd) { bd = d; best = [a, b]; }
  }
  if (!best) return prefer;
  const yaw = Math.atan2(-(best[1][0] - best[0][0]), -(best[1][1] - best[0][1]));
  const diff = Math.abs(Math.atan2(Math.sin(yaw - prefer), Math.cos(yaw - prefer)));
  return diff > Math.PI / 2 ? yaw + Math.PI : yaw;
}
