// Which curbs go on showing after the streets change.
import * as THREE from 'three/webgpu';
import { expect, it } from 'vitest';
import type { GroundIndex } from './drape.js';
import { CurbDetail } from './curbs.js';
import type { StreetPaint } from './paint.js';

it('shows no curbs from before an edit that are too far off to be made again', () => {
  const none = { curbsIn: () => ({ land: [], roadway: [], cuts: [], medians: [] }) } as unknown as StreetPaint, level = { at: () => 0, within: () => [] } as unknown as GroundIndex;
  const d = new CurbDetail(() => none, () => level, new THREE.Material()), camera = new THREE.PerspectiveCamera();
  const chunks = (d as unknown as { chunks: Map<string, { stale: boolean }> }).chunks, settle = () => { for (let i = 0; i < 100; i++) d.update(camera); };
  camera.position.set(0, 2, 0);
  settle();
  const all = chunks.size;
  camera.position.set(90, 2, 0); // some are now farther than they'd be made at
  settle();
  expect(chunks.size).toBeGreaterThan(all);
  d.again();
  settle();
  expect([...chunks.values()].filter(c => c.stale)).toEqual([]);
  d.dispose();
});
