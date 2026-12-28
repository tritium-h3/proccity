// The painted ground near the camera, sharp at any distance. A texture laid over the ground can't be: near
// the camera a pixel of the cascade's covers 5 to 11 of the screen's. So the painted shapes themselves are
// drawn afresh whenever the view changes, as the camera would see them lying on a flat plane near the ground,
// into a texture as fine as the screen. The ground shader looks each point up by where it falls on that plane
// (from its x and z alone), so it's exact on ground that isn't flat too: there the texture is only a little
// finer or coarser than the screen. Beyond the window, and until it's made, the cascade shows.

import * as THREE from 'three/webgpu';
import { attribute, float, positionView, uniform, varying } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';
import type { PaintMesh } from '../paint/mesh.js';
import type { LevelPlace } from './layout.js';

/** how much wider than the view it's drawn, so ground nearer than the plane still falls inside */
const MARGIN = 1.12;
/** and how much finer than the screen, so lines under a pixel wide don't break up into dots */
const FINER = 1.5, MOST = 4096;
/** thin things fade out between these pixel sizes (m): narrower than a pixel, they'd flicker */
const FADE: [number, number] = [0.25, 0.6];

export interface SharpView {
  camera: THREE.PerspectiveCamera | THREE.OrthographicCamera;
  /** the plane's height, on the drawn ground */
  height: number;
  /** the drawing buffer's size */
  width: number; tall: number;
}

export class Sharp {
  private target = new THREE.RenderTarget(4, 4, { samples: 4, type: THREE.UnsignedByteType, depthBuffer: false });
  private scene = new THREE.Scene();
  private mesh: THREE.Mesh | null = null;
  private material: THREE.MeshBasicNodeMaterial;
  private cam: THREE.PerspectiveCamera | THREE.OrthographicCamera | null = null;
  private drawn = '';
  private until = 0;
  /** a pixel's size (m): this much a meter of depth, and this much at any depth */
  private perDepth = uniform(0);
  private flat = uniform(0);
  /** from x and z (measured from the window's middle) to the texture */
  readonly to: UniformNode<'mat3'> = uniform(new THREE.Matrix3());
  /** minX, minZ, size, ready (0 or 1), as a cascade level's */
  readonly place: UniformNode<'vec4'> = uniform(new THREE.Vector4(0, 0, 1, 0));
  shown: LevelPlace | null = null;

  constructor() {
    const m = this.material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, fog: false, toneMapped: false });
    m.premultipliedAlpha = true;
    m.forceSinglePass = true; // (else those facing away are drawn first, out of order)
    const c = attribute<'vec4'>('rgba', 'vec4');
    const pixel = positionView.z.negate().mul(this.perDepth).add(this.flat);
    const seen = float(1).sub(pixel.sub(FADE[0]).div(FADE[1] - FADE[0]).clamp(0, 1));
    m.colorNode = c.rgb; // sRGB as it is, so eight bits do: the ground shader makes it linear
    m.opacityNode = c.a.mul(float(1).sub(varying(attribute<'float'>('thin', 'float')).mul(float(1).sub(seen))));
  }

  get texture(): THREE.Texture { return this.target.texture; }

  set(m: PaintMesh, place: LevelPlace) {
    this.drop();
    const g = new THREE.BufferGeometry(), n = m.at.length / 2, pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[3 * i] = m.at[2 * i]; pos[3 * i + 2] = m.at[2 * i + 1]; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('rgba', new THREE.BufferAttribute(m.rgba, 4, true));
    g.setAttribute('thin', new THREE.BufferAttribute(m.thin, 1));
    g.setIndex(new THREE.BufferAttribute(m.index, 1));
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.position.set(place.minX + place.size / 2, 0, place.minZ + place.size / 2);
    this.scene.add(this.mesh);
    this.shown = place;
    this.drawn = '';
    this.until = performance.now() + 1000; // (a new material can miss its first frame)
  }

  /** Nothing to show: the cascade does. */
  drop() {
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; }
    this.shown = null;
    this.place.value.w = 0;
  }

  /** Before the city is drawn: what's painted, as this camera sees it. */
  draw(renderer: THREE.WebGPURenderer, v: SharpView) {
    if (!this.mesh || !this.shown) return;
    const k = Math.min(MARGIN * FINER, MOST / Math.max(v.width, v.tall)), w = Math.ceil(v.width * k), h = Math.ceil(v.tall * k);
    if (this.cam?.type !== v.camera.type) this.cam = v.camera.clone();
    const cam = this.cam!;
    (cam as THREE.PerspectiveCamera).copy(v.camera as THREE.PerspectiveCamera, false);
    cam.zoom = v.camera.zoom / MARGIN;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const key = [w, h, v.height, ...cam.projectionMatrix.elements, ...cam.matrixWorld.elements].join();
    if (key === this.drawn && performance.now() > this.until) return;
    this.drawn = key;
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    this.mesh.position.y = v.height;
    if (cam instanceof THREE.PerspectiveCamera) { this.perDepth.value = (2 * Math.tan((v.camera as THREE.PerspectiveCamera).fov * Math.PI / 360)) / v.tall; this.flat.value = 0; }
    else { this.perDepth.value = 0; this.flat.value = (v.camera as THREE.OrthographicCamera).top * 2 / v.tall; }
    this.to.value.copy(toTexture(cam, this.mesh.position));
    this.place.value.set(this.shown.minX, this.shown.minZ, this.shown.size, 1);
    const was = renderer.getRenderTarget(), color = renderer.getClearColor(new THREE.Color() as never), alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, cam);
    renderer.setRenderTarget(was);
    renderer.setClearColor(color, alpha);
  }

  dispose() { this.drop(); this.target.dispose(); this.material.dispose(); }
}

/** From (x, z, 1), measured from `origin` on the level plane through it, to a camera's image: (u, v, 1) × w,
 *  u to the right and v down, both 0–1. w is above 0 in front of the camera. */
export function toTexture(cam: THREE.Camera, origin: THREE.Vector3): THREE.Matrix3 {
  const m = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(new THREE.Matrix4().makeTranslation(origin.x, origin.y, origin.z)).elements;
  const col = (c: number) => { const x = m[4 * c], y = m[4 * c + 1], w = m[4 * c + 3]; return [(x + w) / 2, (w - y) / 2, w]; };
  const [a, b, c] = [col(0), col(2), col(3)];
  return new THREE.Matrix3().set(a[0], b[0], c[0], a[1], b[1], c[1], a[2], b[2], c[2]);
}

/** The window to make sharp: wide enough for how high the camera is over the ground it sees nearest, reaching
 *  ahead of it. `forward` is level, as long as the view is level (0 looking straight down). */
export function sharpWindow(at: [number, number], forward: [number, number], clear: number): { size: number; focus: [number, number] } {
  let size = 400;
  while (size < clear * 12 && size < 6400) size *= 2;
  return { size, focus: [at[0] + forward[0] * size * 0.3, at[1] + forward[1] * size * 0.3] };
}
