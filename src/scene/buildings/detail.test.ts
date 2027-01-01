// What's made in detail near the camera, where it's going, and what's kept for going back.
import * as THREE from 'three/webgpu';
import { beforeEach, expect, it, vi } from 'vitest';
import type { RegionNode } from '../../doc/types.js';
import type { Pose } from '../controls/frame.js';
import type { PickableMesh } from '../renderers/index.js';
import { BuildingDetail, type Chunk, type Stood } from './detail.js';
import type { BuildItem, Built } from './build.js';
import type { BuildRequest } from './worker.js';

/** The workers: they answer when they're told to. */
let asked: { x: string; detail: string }[] = [], waiting: (() => void)[] = [], floats = 9;
vi.stubGlobal('Worker', class {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  postMessage(m: BuildRequest) {
    asked.push({ x: m.items[0].id, detail: m.detail });
    const part = () => ({ positions: new Float32Array(floats), colors: new Float32Array(floats), a: new Float32Array(0), b: new Float32Array(0) }), none = { positions: new Float32Array(0), colors: new Float32Array(0), a: new Float32Array(0), b: new Float32Array(0) };
    waiting.push(() => this.onmessage!({ data: { job: m.job, built: { solid: part(), glass: none, facade: none } as unknown as Built } }));
  }
});
const answer = () => { const all = waiting; waiting = []; for (const f of all) f(); };
beforeEach(() => { asked = []; waiting = []; floats = 9; });

const building = (x: number, height = 10): Stood => ({ building: { id: `b${x}`, name: '', kind: 'building', stage: 's', attrs: { height }, children: [], geometry: { type: 'slab', footprint: [[[[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]]]], height: { min: 0, max: height } } } as unknown as RegionNode, look: { item: { id: `b${x}` } as BuildItem, bands: null } });
const boxes = (bs: Stood[]): PickableMesh => { const x = bs[0].building.geometry.footprint[0][0][0][0], g = new THREE.BoxGeometry(10, 10, 10).translate(x + 5, 5, 5); return { mesh: new THREE.Mesh(g, new THREE.MeshBasicMaterial()) } as PickableMesh; };
const camera = (x: number) => { const c = new THREE.PerspectiveCamera(45, 1.5); c.position.set(x, 5, 40); return c; };
const at = (x: number): Pose => ({ at: [x, 5, 40], yaw: 0, pitch: 0 });
const shown = (d: BuildingDetail, i: number) => (d as unknown as { chunks: Chunk[] }).chunks[i].shown;
const FAR = 100_000;

it('has a view ready before the camera is there, without showing it', () => {
  const d = new BuildingDetail([building(0), building(FAR)], boxes), next = [at(FAR)];
  for (let i = 0; i < 3; i++) { d.update(camera(0), 900, { now: [], next: [next] }); answer(); }
  expect([shown(d, 0), shown(d, 1)]).toEqual(['full', 'box']);
  expect(d.ready(next)).toBe(true);
  asked = [];
  d.update(camera(FAR), 900, { now: next, next: [] });
  expect([shown(d, 0), shown(d, 1)]).toEqual(['box', 'full']);
  d.update(camera(0), 900, { now: [], next: [] }); // and back
  expect(shown(d, 0)).toBe('full');
  expect(asked).toEqual([]);
  d.dispose();
});

it('makes again what was kept, once its buildings change', () => {
  const d = new BuildingDetail([building(0), building(FAR)], boxes), next = [at(FAR)];
  for (let i = 0; i < 3; i++) { d.update(camera(0), 900, { now: [], next: [next] }); answer(); }
  d.replace(new Set([`b${FAR}`]), [building(FAR, 30)]);
  expect(d.ready(next)).toBe(false);
  for (let i = 0; i < 3; i++) { d.update(camera(0), 900, { now: [], next: [next] }); answer(); }
  expect(d.ready(next)).toBe(true);
  d.dispose();
});

it('shows one level all through a view that’s known', () => {
  const d = new BuildingDetail([building(0)], boxes), view = [at(0), at(3000)];
  for (let i = 0; i < 3; i++) { d.update(camera(0), 900, { now: view, next: [] }); answer(); }
  for (const x of [0, 1000, 3000]) { d.update(camera(x), 900, { now: view, next: [] }); expect(shown(d, 0)).toBe('full'); }
  d.update(camera(3000), 900, { now: [], next: [] });
  expect(shown(d, 0)).not.toBe('full');
  d.dispose();
});

it('keeps only so much that isn’t wanted', () => {
  floats = 3_000_000; // 36 MB of positions, colors and normals each
  const n = 12, d = new BuildingDetail(Array.from({ length: n }, (_, i) => building(i * FAR)), boxes);
  for (let i = 0; i < n; i++) { for (let k = 0; k < 2; k++) { d.update(camera(i * FAR), 900, { now: [], next: [] }); answer(); } }
  const held = (d as unknown as { chunks: Chunk[] }).chunks.map(c => c.made.size);
  expect(held.at(-1)).toBe(1);
  expect(held[0]).toBe(0);
  expect(held.reduce((a, b) => a + b, 0)).toBeLessThan(8);
  d.dispose();
});
