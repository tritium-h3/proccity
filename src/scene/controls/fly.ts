// Fly view: a free perspective camera. Right drag turns and tilts in place; left drag moves over the
// ground with the grabbed point staying under the cursor; the wheel moves a share of the way to the
// ground point under the cursor (never a hidden pivot, so it never stalls and goes where you point);
// With a piece selected and in view, right drag turns about that instead, and the wheel nears it.
// WASD and Q/E move at a speed that grows with height. Never below the ground plus 2 m.

import * as THREE from 'three/webgpu';
import { axesOf, orbited, type Pose } from './frame.js';
import { clampAbove, rayGround, zoomToward, type GroundAt, type Vec3 } from './maths.js';

const ZOOM = 0.15;
const CLEARANCE = 2;
const LOOK = 0.005; // radians per pixel

export class FlyControls {
  enabled = false;
  /** how fast it turns and flies, × */
  turning = 1;
  flying = 1;
  yaw = Math.PI / 4;
  pitch = -0.6;
  /** what's selected: its middle, and how far it reaches */
  pivot: { at: Vec3; reach: number } | null = null;
  private keys = new Set<string>();
  private look: { x: number; y: number } | null = null;
  private pan: { grab: Vec3 } | null = null;
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  constructor(private cam: THREE.PerspectiveCamera, private dom: HTMLElement, private ground: () => GroundAt | undefined, private site: () => number) {
    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerup', this.onUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('contextmenu', this.onContext);
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.onBlur);
  }

  /** Point the camera from `pos` at `target`. */
  lookFrom(pos: Vec3, target: Vec3) {
    const d = [target[0] - pos[0], target[1] - pos[1], target[2] - pos[2]];
    this.yaw = Math.atan2(-d[0], -d[2]);
    this.pitch = Math.atan2(d[1], Math.hypot(d[0], d[2]));
    this.cam.position.set(...pos);
    this.orient();
  }

  pose(): Pose { const p = this.cam.position; return { at: [p.x, p.y, p.z], yaw: this.yaw, pitch: this.pitch }; }
  take({ at, yaw, pitch }: Pose) {
    this.cam.position.set(...at);
    this.yaw = yaw; this.pitch = pitch;
    this.orient();
  }
  /** What's selected, if it's in view. */
  private about(): { at: Vec3; reach: number } | null {
    if (!this.pivot) return null;
    const p = this.cam.position, v = [0, 1, 2].map(k => this.pivot!.at[k] - p.getComponent(k)), a = axesOf(this.yaw, this.pitch);
    const on = (d: Vec3) => v[0] * d[0] + v[1] * d[1] + v[2] * d[2], z = on(a.ahead), up = Math.tan((this.cam.fov * Math.PI) / 360);
    return z > 0 && Math.abs(on(a.up)) < z * up && Math.abs(on(a.right)) < z * up * this.cam.aspect ? this.pivot : null;
  }

  /** Height above the ground (or above 0 with no ground). */
  height(): number {
    const g = this.ground();
    const p = this.cam.position;
    return p.y - (g ? g(p.x, p.z) : 0);
  }

  update(dt: number) {
    const p = this.cam.position;
    if (this.enabled && this.keys.size) {
      const v = Math.max(5, 0.8 * this.height()) * this.flying * dt;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      const k = (a: string) => (this.keys.has(a) ? 1 : 0);
      const fwd = k('KeyW') - k('KeyS'), right = k('KeyD') - k('KeyA'), up = k('KeyE') - k('KeyQ');
      p.x += (fx * fwd - fz * right) * v;
      p.z += (fz * fwd + fx * right) * v;
      p.y += up * v;
    }
    const g = this.ground();
    if (g) p.set(...clampAbove([p.x, p.y, p.z], g, CLEARANCE));
    this.orient();
    this.cam.near = Math.max(0.5, this.height() / 200);
    this.cam.far = this.site() * 6;
    this.cam.updateProjectionMatrix();
  }

  /** The ground point at the center of the view, if any. */
  focus(): Vec3 | null {
    const g = this.ground();
    if (!g) return null;
    const d = new THREE.Vector3();
    this.cam.getWorldDirection(d);
    const p = this.cam.position;
    return rayGround([p.x, p.y, p.z], [d.x, d.y, d.z], g, this.cam.far);
  }

  private orient() { this.cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); this.cam.updateMatrixWorld(); }

  private cursorRay(e: { clientX: number; clientY: number }): { o: Vec3; d: Vec3 } {
    const r = this.dom.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.cam);
    const { origin: o, direction: d } = this.ray.ray;
    return { o: [o.x, o.y, o.z], d: [d.x, d.y, d.z] };
  }

  private onDown = (e: PointerEvent) => {
    if (!this.enabled) return;
    if (e.button === 2) this.look = { x: e.clientX, y: e.clientY };
    if (e.button === 0) {
      const g = this.ground(), { o, d } = this.cursorRay(e);
      const grab = g && rayGround(o, d, g, this.cam.far);
      this.pan = grab ? { grab } : null;
    }
  };
  private onMove = (e: PointerEvent) => {
    if (!this.enabled) return;
    if (this.look && e.buttons & 2) {
      const about = this.about(), yaw = this.yaw - (e.clientX - this.look.x) * LOOK * this.turning;
      const pitch = Math.min(about ? Math.max(0, this.pitch) : 1.2, Math.max(-1.55, this.pitch - (e.clientY - this.look.y) * LOOK * this.turning));
      this.look = { x: e.clientX, y: e.clientY };
      this.take(about ? orbited(this.pose(), about.at, yaw, pitch) : { ...this.pose(), yaw, pitch });
    } else this.look = null;
    if (this.pan && e.buttons & 1) {
      // Keep the grabbed point under the cursor: meet the cursor's ray with the grab's level.
      const { o, d } = this.cursorRay(e), g = this.pan.grab;
      if (d[1] < -1e-3) {
        const t = (g[1] - o[1]) / d[1];
        if (t > 0) { this.cam.position.x += g[0] - (o[0] + d[0] * t); this.cam.position.z += g[2] - (o[2] + d[2] * t); }
      }
    } else this.pan = null;
  };
  private onUp = () => { this.look = null; this.pan = null; };
  private onWheel = (e: WheelEvent) => {
    if (!this.enabled) return;
    e.preventDefault();
    const f = e.deltaY < 0 ? ZOOM : -ZOOM;
    const g = this.ground(), { o, d } = this.cursorRay(e);
    const on = g && rayGround(o, d, g, this.cam.far), p = this.cam.position, about = this.about();
    // To what's selected, or the point on it under the cursor.
    const hit = about && !(on && Math.hypot(on[0] - about.at[0], on[2] - about.at[2]) < about.reach) ? about.at : on;
    // Over the sky: along the ray by a share of the height.
    const next = hit ? zoomToward([p.x, p.y, p.z], hit, f, CLEARANCE + 1) : [p.x + d[0] * f * this.height(), p.y + d[1] * f * this.height(), p.z + d[2] * f * this.height()] as Vec3;
    p.set(...next);
  };
  private onContext = (e: Event) => { if (this.enabled) e.preventDefault(); };
  private onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)) return;
    if (e.type === 'keydown' && this.enabled) this.keys.add(e.code); else this.keys.delete(e.code);
  };
  private onBlur = () => this.keys.clear();

  dispose() {
    this.dom.removeEventListener('pointerdown', this.onDown);
    this.dom.removeEventListener('pointermove', this.onMove);
    this.dom.removeEventListener('pointerup', this.onUp);
    this.dom.removeEventListener('wheel', this.onWheel);
    this.dom.removeEventListener('contextmenu', this.onContext);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.onBlur);
  }
}
