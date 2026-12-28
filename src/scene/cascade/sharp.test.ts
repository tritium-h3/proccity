import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { MultiPolygon } from '../../doc/types.js';
import { pack, PolyIndex, type Rgba } from '../paint/index.js';
import { sharpWindow, toTexture } from './sharp.js';

describe('toTexture', () => {
  it('sends a point of the plane to where the camera sees it, and what’s behind it to w below 0', () => {
    for (const cam of [new THREE.PerspectiveCamera(60, 1.5, 0.1, 1000), new THREE.OrthographicCamera(-300, 300, 200, -200, 1, 5000)]) {
      cam.position.set(4000, 30, -2500); cam.rotation.set(-0.5, 0.7, 0, 'YXZ'); cam.updateMatrixWorld(true);
      const o = new THREE.Vector3(3960, 12, -2560), m = toTexture(cam, o);
      for (const [x, z] of [[0, 0], [12, -30], [-25, 8]]) {
        const p = new THREE.Vector3(x, z, 1).applyMatrix3(m), ndc = new THREE.Vector3(o.x + x, o.y, o.z + z).project(cam);
        expect(p.x / p.z).toBeCloseTo((ndc.x + 1) / 2, 5);
        expect(p.y / p.z).toBeCloseTo((1 - ndc.y) / 2, 5);
        expect(p.z).toBeGreaterThan(0);
      }
      if (cam instanceof THREE.PerspectiveCamera) expect(new THREE.Vector3(140, 160, 1).applyMatrix3(m).z).toBeLessThan(0);
    }
  });
});

describe('sharpWindow', () => {
  it('reaches ahead of the camera, and grows with its height', () => {
    expect(sharpWindow([0, 0], [1, 0], 1.7)).toEqual({ size: 400, focus: [120, 0] });
    expect(sharpWindow([5, 5], [0, 0], 100)).toEqual({ size: 1600, focus: [5, 5] });
  });
});

describe('a window’s shapes', () => {
  const box = (x: number, z: number, s: number): MultiPolygon => [[[[x, z], [x + s, z], [x + s, z + s], [x, z + s]]]];
  const red: Rgba = [255, 0, 0, 255], blue: Rgba = [0, 0, 255, 128];
  const holed: MultiPolygon = [[box(0, 0, 10)[0][0], [[2, 2], [2, 4], [4, 4], [4, 2]]]];
  const ix = new PolyIndex(pack([{ footprint: holed, rgba: red }, { footprint: box(3, 3, 1), rgba: blue, upTo: 0.5 }, { footprint: box(900, 900, 5), rgba: red }]));
  const area = (m: ReturnType<PolyIndex['mesh']>) => { let a = 0; for (let i = 0; i < m.index.length; i += 3) { const [p, q, r] = [0, 1, 2].map(k => m.index[i + k] * 2); a += Math.abs((m.at[q] - m.at[p]) * (m.at[r + 1] - m.at[p + 1]) - (m.at[q + 1] - m.at[p + 1]) * (m.at[r] - m.at[p])) / 2; } return a; };
  it('cover what’s painted there, in order, holes left open', () => {
    const m = ix.mesh(-50, -50, 100, 0.01);
    expect(area(m)).toBeCloseTo(97);
    expect([...m.rgba.slice(0, 4)]).toEqual(red);
    expect([...m.rgba.slice(-4)]).toEqual(blue);
    expect([m.thin[0], m.thin.at(-1)]).toEqual([0, 1]);
  });
  it('leave out thin things when pixels are coarse', () => { expect(area(ix.mesh(-50, -50, 100, 1))).toBeCloseTo(96); });
});
