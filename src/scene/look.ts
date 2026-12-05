// The city's light and materials, shared with the bench so a template looks the same in both.

import * as THREE from 'three/webgpu';
import { MATERIALS, type Model } from '../templates/types.js';

export const SKY = 0xb9c8d6;
export const TONE_MAPPING = THREE.ACESFilmicToneMapping;

/** The sky's fill and the sun. Callers place the sun and size its shadow box. */
export function addLights(scene: THREE.Scene): { sun: THREE.DirectionalLight } {
  scene.add(new THREE.HemisphereLight(0xdfe9f3, 0x4a4238, 1.2));
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  sun.castShadow = true;
  scene.add(sun, sun.target);
  return { sun };
}

/** One material per template material: vertex coloured, flat shaded by the geometry. */
export function modelMaterials(): Record<typeof MATERIALS[number], THREE.Material> {
  return {
    solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, metalness: 0.1 }),
    clear: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.35, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }),
  };
}

/** A template model as one mesh per material it uses. */
export function modelMeshes(m: Model, materials: Record<typeof MATERIALS[number], THREE.Material>): THREE.Mesh[] {
  const colour = new THREE.Color();
  return MATERIALS.flatMap((name, k) => {
    const tris: number[] = [];
    for (let t = 0; t < m.materials.length; t++) if (m.materials[t] === k) tris.push(t);
    if (!tris.length) return [];
    const pos = new Float32Array(tris.length * 9), col = new Float32Array(tris.length * 9);
    tris.forEach((t, i) => {
      pos.set(m.positions.subarray(t * 9, t * 9 + 9), i * 9);
      colour.setHex(m.colours[t]); // sRGB in, linear out
      for (let v = 0; v < 3; v++) col.set([colour.r, colour.g, colour.b], i * 9 + v * 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals(); // unindexed: flat faces
    const mesh = new THREE.Mesh(g, materials[name]);
    mesh.castShadow = name !== 'clear';
    mesh.receiveShadow = true;
    return [mesh];
  });
}
