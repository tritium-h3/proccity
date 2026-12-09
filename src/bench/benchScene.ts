// The bench's 3D view: structures on sample lots drawn from their context (streets of their
// category at their distance, lot lines, neighbors' buildings against party walls, entrances
// marked on the ground), under the city's light. OrbitControls suits one object (the city dropped it:
// its pivot drifted off the ground; here the pivot stays on the model).

import * as THREE from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { addLights, modelMaterials, modelMeshes, SKY, TONE_MAPPING } from '../scene/look.js';
import type { Context, Footprint, Model, P2, Shape } from '../levels/types.js';
import type { View } from './state.js';

export interface BenchItem {
  model: Model;
  footprint: Footprint;
  context: Context;
  plinth: number;
  /** where the footprint's origin goes (x, z) */
  at: P2;
  /** a clickable label over it (variants) */
  label?: { text: string; onClick(): void };
  /** a whole lot rather than a structure on one: a neighbor at 0 is a lot line, not a party wall */
  lot?: boolean;
  /** ground pieces to tint on the lot (a layout's yards, gardens, drives, paths and parking) */
  ground?: { level: string; poly: P2[] }[];
}

export interface BenchScene {
  /** `reframe`: point the camera at it all again (else the camera stays where the user put it) */
  show(items: BenchItem[], reframe: boolean): void;
  setView(v: View): void;
  /** outline these shapes of the first item (a rule's, in the derivation), or none */
  highlight(shapes: Shape[] | null): void;
  ready: Promise<string>;
  dispose(): void;
}

// Beyond each side: the lot to its distance (open ground shown to at most OPEN), then a sidewalk
// and a road of the street's category, or the neighbor's lot past the lot line.
const SIDEWALK = 2, OPEN = 12, NEIGHBOR_LOT = 5;
const ROAD: Record<string, number> = { 'street-A': 16, 'street-C': 11, 'street-L': 7 };
/** Ground pieces' tints: lawn, paving, a footpath. */
const COVER: Record<string, number> = { yard: 0x7fa35a, garden: 0x5f8f42, plaza: 0xc9c2b4, drive: 0x8f8f8a, path: 0xcfc6b2, parking: 0x5c5c60 };
const COL = {
  ground: 0x9aa78a, lot: 0x86a064, neighbor: 0x7b9660, walk: 0xc9c4b8, road: 0x3f4145, outline: 0x222222, line: 0xe9e4d4,
  building: 0xbdb8ae, highlight: 0xffb000,
};
const MARK: Record<string, number> = { pedestrian: 0xf0a020, vehicle: 0x4f8fd0, service: 0xa070c0 };

/** The footprint pushed out side by side (each side by its own distance), corners where the
 *  moved sides meet. */
function grow(fp: Footprint, by: (i: number) => number): Footprint {
  const lines = fp.map((a, i) => {
    const b = fp[(i + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const d: P2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n: P2 = [-d[1], d[0]], k = by(i);
    return { p: [a[0] + n[0] * k, a[1] + n[1] * k] as P2, d };
  });
  return fp.map((_, i) => {
    const A = lines[(i + 3) % 4], B = lines[i];
    const den = A.d[0] * B.d[1] - A.d[1] * B.d[0];
    const t = ((B.p[0] - A.p[0]) * B.d[1] - (B.p[1] - A.p[1]) * B.d[0]) / den;
    return [A.p[0] + A.d[0] * t, A.p[1] + A.d[1] * t] as P2;
  }) as Footprint;
}

export function createBenchScene(container: HTMLElement): BenchScene {
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = TONE_MAPPING;
  container.appendChild(renderer.domElement);
  const labels = document.createElement('div');
  labels.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden';
  container.appendChild(labels);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(SKY);
  const { sun } = addLights(scene);
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 5000);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.maxPolarAngle = Math.PI / 2 - 0.02;

  const materials = modelMaterials();
  // The ground layers are coplanar: they don't write depth, and draw in a fixed order before the
  // models (renderOrder), so they never fight however far the camera is (millimetre offsets did).
  const flat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, depthWrite: false });
  const LAYERS = ['ground', 'neighbor', 'lot', 'cover', 'road', 'walk', 'line', 'mark'] as const;
  type Layer = typeof LAYERS[number];
  let group: THREE.Group | null = null;
  let lit: THREE.LineSegments | null = null;
  let current: BenchItem[] = [];
  let tags: { el: HTMLButtonElement; at: THREE.Vector3 }[] = [];
  let bounds = new THREE.Box3(new THREE.Vector3(-5, 0, -5), new THREE.Vector3(5, 5, 5));
  let view: View = 'corner';
  let framed = false;

  /** Flat quads of one layer as one mesh, drawn in the layer's turn. */
  function flats(quads: { pts: P2[]; y: number; colour: number }[], layer: Layer): THREE.Mesh {
    const pos: number[] = [], col: number[] = [], c = new THREE.Color();
    for (const q of quads) {
      c.setHex(q.colour);
      // a fan: every flat is convex
      for (let [i, j, k] of q.pts.slice(2).map((_, t) => [0, t + 1, t + 2])) {
        const [a, b, d] = [q.pts[i], q.pts[j], q.pts[k]];
        // Face up: the normal's y is (bz - az)(dx - ax) - (bx - ax)(dz - az).
        if ((b[1] - a[1]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[1] - a[1]) < 0) [j, k] = [k, j];
        for (const v of [i, j, k]) { pos.push(q.pts[v][0], q.y, q.pts[v][1]); col.push(c.r, c.g, c.b); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, flat);
    m.receiveShadow = true;
    m.renderOrder = LAYERS.indexOf(layer) - LAYERS.length;
    return m;
  }

  const block = new THREE.MeshStandardMaterial({ color: COL.building, roughness: 0.9 });
  /** A vertical prism over a convex ring, as a plain geometry. */
  function blockGeometry(ring: P2[], y0: number, h: number) {
    const pos: number[] = [], c = ring.reduce((s, p) => [s[0] + p[0] / ring.length, s[1] + p[1] / ring.length], [0, 0]);
    const face = (pts: THREE.Vector3[], out: THREE.Vector3) => {
      for (let k = 1; k < pts.length - 1; k++) {
        let [A, B, C] = [pts[0], pts[k], pts[k + 1]];
        if (new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).dot(out) < 0) [B, C] = [C, B];
        pos.push(A.x, A.y, A.z, B.x, B.y, B.z, C.x, C.y, C.z);
      }
    };
    const lo = ring.map(p => new THREE.Vector3(p[0], y0, p[1])), hi = ring.map(p => new THREE.Vector3(p[0], y0 + h, p[1]));
    face(hi, new THREE.Vector3(0, 1, 0));
    ring.forEach((p, i) => {
      const j = (i + 1) % ring.length, m = [(p[0] + ring[j][0]) / 2 - c[0], (p[1] + ring[j][1]) / 2 - c[1]];
      face([lo[i], lo[j], hi[j], hi[i]], new THREE.Vector3(m[0], 0, m[1]));
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return g;
  }

  function highlight(shapes: Shape[] | null) {
    if (lit) { scene.remove(lit); lit.geometry.dispose(); lit = null; }
    const it = current[0];
    if (!shapes?.length || !it) return;
    const pts: number[] = [];
    for (const s of shapes) {
      const ring = s.poly.map(p => [p[0] + it.at[0], p[1] + it.at[1]]);
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length];
        pts.push(p[0], s.low, p[1], q[0], s.low, q[1], p[0], s.high, p[1], q[0], s.high, q[1], p[0], s.low, p[1], p[0], s.high, p[1]);
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    lit = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: COL.highlight, depthTest: false, transparent: true }));
    lit.renderOrder = 10;
    scene.add(lit);
  }

  function show(items: BenchItem[], reframe: boolean) {
    highlight(null);
    if (group) { scene.remove(group); group.traverse(o => { if (o instanceof THREE.Mesh || o instanceof THREE.Line) o.geometry.dispose(); }); }
    labels.replaceChildren();
    tags = [];
    current = items;
    group = new THREE.Group();
    const quads: { pts: P2[]; y: number; colour: number; layer: Layer }[] = [];
    bounds = new THREE.Box3();
    let lowest = 0;
    for (const it of items) {
      const shift = (p: P2): P2 => [p[0] + it.at[0], p[1] + it.at[1]];
      const fp = it.footprint.map(shift) as Footprint, y0 = -it.plinth;
      lowest = Math.min(lowest, y0);
      const ctx = it.context, reach = (i: number) => Math.min(ctx.sides[i].distance, ctx.sides[i].facing === 'open' ? OPEN : 60);
      const lot = grow(fp, reach);
      quads.push({ pts: lot, y: y0, colour: COL.lot, layer: 'lot' });
      for (const g of it.ground ?? []) quads.push({ pts: g.poly.map(shift), y: y0, colour: COVER[g.level] ?? COL.lot, layer: 'cover' });
      const strip = (i: number, outer: Footprint, inner: Footprint) => [inner[i], inner[(i + 1) % 4], outer[(i + 1) % 4], outer[i]];
      const beyond = (i: number, by: number) => grow(lot, k => (k === i ? by : 0));
      ctx.sides.forEach((side, i) => {
        if (side.facing.startsWith('street-')) {
          const walk = beyond(i, SIDEWALK), road = beyond(i, SIDEWALK + ROAD[side.facing]);
          quads.push({ pts: strip(i, walk, lot), y: y0, colour: COL.walk, layer: 'walk' });
          quads.push({ pts: strip(i, road, walk), y: y0, colour: COL.road, layer: 'road' });
        } else if (side.facing === 'neighbor') {
          quads.push({ pts: strip(i, beyond(i, NEIGHBOR_LOT), lot), y: y0, colour: COL.neighbor, layer: 'neighbor' });
          quads.push({ pts: strip(i, beyond(i, 0.12), lot), y: y0, colour: COL.line, layer: 'line' });
          // Against a party wall, the neighbor's building: a plain block along the side.
          if (side.distance < 0.01 && !it.lot) {
            const outer = grow(fp, k => (k === i ? 6 : 0));
            const ring = [fp[i], fp[(i + 1) % 4], outer[(i + 1) % 4], outer[i]];
            const mesh = new THREE.Mesh(blockGeometry(ring, y0, 6.5), block);
            mesh.castShadow = mesh.receiveShadow = true;
            group!.add(mesh);
          }
        }
      });
      for (const e of ctx.entrances) {
        const a = fp[e.side], b = fp[(e.side + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const d: P2 = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n: P2 = [-d[1], d[0]], at = (u: number, v: number): P2 => [a[0] + d[0] * u + n[0] * v, a[1] + d[1] * u + n[1] * v];
        const deep = e.main ? 0.9 : 0.6;
        quads.push({ pts: [at(e.left, 0.02), at(e.right, 0.02), at(e.right, deep), at(e.left, deep)], y: y0, colour: MARK[e.kind], layer: 'mark' });
      }
      const outline = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([...fp, fp[0]].map(p => new THREE.Vector3(p[0], y0 + 0.02, p[1]))),
        new THREE.LineBasicMaterial({ color: COL.outline }));
      group.add(outline);
      const holder = new THREE.Group();
      holder.position.set(it.at[0], 0, it.at[1]);
      for (const mesh of modelMeshes(it.model, materials)) holder.add(mesh);
      group.add(holder);
      const box = new THREE.Box3().setFromObject(holder);
      for (const p of lot) box.expandByPoint(new THREE.Vector3(p[0], y0, p[1]));
      bounds.union(box);
      if (it.label) {
        const el = document.createElement('button');
        el.textContent = it.label.text;
        el.onclick = it.label.onClick;
        el.style.cssText = 'position:absolute;transform:translate(-50%,-100%);pointer-events:auto;min-width:26px;padding:2px 7px;'
          + 'font:600 12px/1.4 ui-monospace,monospace;color:#e6e8ee;background:rgba(13,15,20,.8);border:1px solid #2f3542;border-radius:12px;cursor:pointer';
        labels.appendChild(el);
        const c = box.getCenter(new THREE.Vector3());
        tags.push({ el, at: new THREE.Vector3(c.x, box.max.y + 1, c.z) });
      }
    }
    const size = bounds.getSize(new THREE.Vector3()), c = bounds.getCenter(new THREE.Vector3()), r = Math.max(size.x, size.z) * 10 + 2000;
    quads.push({ pts: [[c.x - r, c.z + r], [c.x + r, c.z + r], [c.x + r, c.z - r], [c.x - r, c.z - r]], y: lowest, colour: COL.ground, layer: 'ground' });
    for (const layer of LAYERS) group.add(flats(quads.filter(q => q.layer === layer), layer));
    scene.add(group);
    // A low sun off to the left of the default view, its shadow box fitted to everything shown.
    const R = Math.max(size.x, size.y, size.z) * 0.75 + 5;
    sun.position.set(c.x - R * 1.2, c.y + R * 1.5, c.z + R * 0.9);
    sun.target.position.copy(c);
    const sc = sun.shadow.camera;
    sc.left = -R * 1.3; sc.right = R * 1.3; sc.top = R * 1.3; sc.bottom = -R * 1.3; sc.near = 0.5; sc.far = R * 5;
    sc.updateProjectionMatrix();
    if (reframe || !framed) setView(view);
  }

  function setView(v: View) {
    view = v;
    framed = true;
    const it = current[0];
    // The outward normal of the side with the main entrance (else side 1), and to its right.
    let n: P2 = [0, 1];
    if (it) {
      const i = (it.context.entrances.find(e => e.main) ?? it.context.entrances[0])?.side ?? 0, a = it.footprint[i], b = it.footprint[(i + 1) % 4];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      n = [-(b[1] - a[1]) / L, (b[0] - a[0]) / L];
    }
    const right: P2 = [n[1], -n[0]];
    const dir = {
      corner: new THREE.Vector3(n[0] * 1.2 + right[0], 0.75, n[1] * 1.2 + right[1]),
      front: new THREE.Vector3(n[0], 0.22, n[1]),
      side: new THREE.Vector3(right[0], 0.22, right[1]),
      top: new THREE.Vector3(n[0] * 0.001, 1, n[1] * 0.001),
    }[v].normalize();
    const c = bounds.getCenter(new THREE.Vector3()), size = bounds.getSize(new THREE.Vector3());
    const radius = Math.max(size.length() / 2, 2);
    const dist = (radius / Math.sin((camera.fov * Math.PI) / 360)) * 0.95;
    controls.target.copy(c);
    camera.position.copy(c).addScaledVector(dir, dist);
    camera.near = Math.max(0.05, dist / 500); camera.far = dist * 20;
    camera.updateProjectionMatrix();
    controls.update();
  }

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  const v = new THREE.Vector3();
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
    const w = container.clientWidth, h = container.clientHeight;
    for (const t of tags) {
      v.copy(t.at).project(camera);
      t.el.style.display = v.z > 1 ? 'none' : '';
      t.el.style.left = `${((v.x + 1) / 2) * w}px`;
      t.el.style.top = `${((1 - v.y) / 2) * h}px`;
    }
  });

  const ready = renderer.init().then(() => ((renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2'));

  return {
    show, setView, highlight, ready,
    dispose() { renderer.setAnimationLoop(null); ro.disconnect(); controls.dispose(); renderer.dispose(); container.replaceChildren(); },
  };
}
