// The sun's shadow filter: a smooth 5×5-texel tent in nine hardware-compared samples (Castaño, "Shadow
// Mapping Summary", 2013). Three's own reaches one texel and dithers, so the map's stair-steps showed
// along every shadow's edge, and as speckle.

import * as THREE from 'three/webgpu';
import { add, float, Fn, texture, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';

interface FilterInputs { depthTexture: THREE.DepthTexture; shadowCoord: Node<'vec3'>; shadow: THREE.LightShadow }

const softFilter = /*@__PURE__*/ Fn((inputs: Readonly<Record<string, unknown>>) => {
  const { depthTexture, shadowCoord, shadow } = inputs as unknown as FilterInputs;
  const size = float(shadow.mapSize.x); // square, and never changed once set
  const at = shadowCoord.xy.mul(size), corner = at.add(0.5).floor(), f = at.add(0.5).sub(corner);
  const base = corner.sub(0.5);
  const weights = [f.mul(-3).add(4), vec2(7), f.mul(3).add(1)];
  const offsets = [f.mul(-2).add(3).div(weights[0]).sub(2), f.add(3).div(7), f.div(weights[2]).add(2)];
  const taps = weights.flatMap((wx, i) => weights.map((wy, j) =>
    texture(depthTexture, base.add(vec2(offsets[i].x, offsets[j].y)).div(size)).compare(shadowCoord.z).mul(wx.x).mul(wy.y)));
  return taps.reduce((a, b) => add(a, b) as typeof a).div(144);
});

/** Gives a light's shadow the smooth filter (`filterNode` isn't in three's types). */
export function soften(shadow: THREE.LightShadow) { (shadow as unknown as { filterNode: unknown }).filterNode = softFilter; }
