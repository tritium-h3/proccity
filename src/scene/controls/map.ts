// Map view: an orthographic camera looking straight down, north (−z) up. Left drag pans with the
// ground point under the cursor staying under it; the wheel zooms about the cursor by a fixed
// factor per step, so zooming is the same speed at every height (the orbit camera's steps shrank
// to nothing near its hidden pivot).

import * as THREE from 'three/webgpu';

const STEP = 1.15;
const MIN_WIDTH = 20; // m across

export class MapControls {
  enabled = false;
  readonly centre = new THREE.Vector2(0, 0);
  width = 1000;
  private drag: { x: number; y: number } | null = null;

  constructor(private cam: THREE.OrthographicCamera, private dom: HTMLCanvasElement, private site: () => number) {
    dom.addEventListener('pointerdown', this.onDown);
    dom.addEventListener('pointermove', this.onMove);
    dom.addEventListener('pointerup', this.onUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
  }

  /** ground metres per device pixel */
  groundPerPixel(): number { return this.width / (this.dom.width || 1); }

  update() {
    const site = this.site();
    const aspect = (this.dom.clientWidth || 1) / (this.dom.clientHeight || 1);
    this.width = Math.min(Math.max(this.width, MIN_WIDTH), 1.2 * site);
    const c = this.cam;
    c.left = -this.width / 2; c.right = this.width / 2;
    c.top = this.width / 2 / aspect; c.bottom = -this.width / 2 / aspect;
    c.near = 1; c.far = site * 4;
    c.up.set(0, 0, -1);
    c.position.set(this.centre.x, site * 2, this.centre.y);
    c.lookAt(this.centre.x, 0, this.centre.y);
    c.updateProjectionMatrix();
  }

  private onDown = (e: PointerEvent) => {
    if (!this.enabled || e.button !== 0) return;
    this.drag = { x: e.clientX, y: e.clientY };
  };
  private onMove = (e: PointerEvent) => {
    if (!this.enabled || !this.drag || !(e.buttons & 1)) { this.drag = null; return; }
    const k = this.width / (this.dom.clientWidth || 1);
    this.centre.x -= (e.clientX - this.drag.x) * k;
    this.centre.y -= (e.clientY - this.drag.y) * k;
    this.drag = { x: e.clientX, y: e.clientY };
  };
  private onUp = () => { this.drag = null; };
  private onWheel = (e: WheelEvent) => {
    if (!this.enabled) return;
    e.preventDefault();
    const r = this.dom.getBoundingClientRect();
    const k = this.width / r.width;
    // The ground point under the cursor, as an offset from the centre; it stays under the cursor.
    const ox = (e.clientX - r.left - r.width / 2) * k, oz = (e.clientY - r.top - r.height / 2) * k;
    const want = Math.min(Math.max(this.width * (e.deltaY > 0 ? STEP : 1 / STEP), MIN_WIDTH), 1.2 * this.site());
    const f = want / this.width;
    this.centre.x += ox * (1 - f);
    this.centre.y += oz * (1 - f);
    this.width = want;
  };

  dispose() {
    this.dom.removeEventListener('pointerdown', this.onDown);
    this.dom.removeEventListener('pointermove', this.onMove);
    this.dom.removeEventListener('pointerup', this.onUp);
    this.dom.removeEventListener('wheel', this.onWheel);
  }
}
