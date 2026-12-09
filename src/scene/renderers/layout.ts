// Lot layout: the lots view with each lot's pieces painted (yards and gardens green, drives and paths
// pale, parking dark, fences brown) and each building drawn as a massing box (the owner: walking a city
// whose buildings aren't fleshed out shows its layouts as boxes). A box stands on the ground as drawn,
// its ground floor at the highest point under it and its plinth down to the lowest, at its real height
// (structures are deliberately out of scale with exaggerated ground). Colored by use; a mixed-use
// building shows its ground floor's use in a band below the floors above.

import * as THREE from 'three/webgpu';
import { groundHeightAt } from '../../doc/ground.js';
import { walk } from '../../doc/tree.js';
import type { RegionNode, Ring } from '../../doc/types.js';
import { bounds } from '../../grammar/polygon.js';
import type { Zone } from '../../stages/blocks/rules.js';
import { heightSampler } from '../heightSampler.js';
import { addBridges } from './arterials.js';
import { ZONE_COLOUR } from './blocks.js';
import type { PickableMesh, StageRenderer } from './index.js';
import { rgbaOf, tintedTerrain, type Rgba } from './tint.js';

const ARTERIAL = '#1c1c1e', COLLECTOR = '#4c4c52', LOCAL = '#a8a8ac', OPEN = '#9aa67e', UNZONED = '#d8d4c8';
const PIECE: Record<string, string> = {
  yard: '#93ad6c', garden: '#6f9a4e', plaza: '#cdc6b8', drive: '#a3a29c', path: '#d2c9b4', parking: '#6c6c70', barrier: '#7a6650', building: '#8e8a84',
};
const USE: Record<string, string> = { R: '#ebdfc6', C: '#d98a70', O: '#93a9c9', garage: '#c2bbaf' };
/** a mixed-use building's ground floor band, m */
const GROUND_BAND = 4.5;
const ALPHA = 0.95;

type V3 = [number, number, number];

export const renderLayout: StageRenderer = (nodes, ctx) => {
  const polys: { footprint: RegionNode['geometry']['footprint']; rgba: Rgba }[] = [];
  const zoneOf = new Map<string, string>();
  walk(ctx.tree, n => {
    if (n.kind === 'arterial') polys.push({ footprint: n.geometry.footprint, rgba: rgbaOf(ARTERIAL, 0.9) });
    else if (n.kind === 'collector') polys.push({ footprint: n.geometry.footprint, rgba: rgbaOf(COLLECTOR, 1) });
    else if (n.kind === 'local') polys.push({ footprint: n.geometry.footprint, rgba: rgbaOf(LOCAL, 1) });
    else if (n.kind === 'open' && n.stage === 'lots') polys.push({ footprint: n.geometry.footprint, rgba: rgbaOf(OPEN, ALPHA) });
    else if (n.kind === 'block') {
      if (!n.children.length) polys.push({ footprint: n.geometry.footprint, rgba: rgbaOf(UNZONED, ALPHA) });
      for (const lot of n.children) if (typeof n.attrs.zone === 'string') {
        zoneOf.set(lot.id, n.attrs.zone);
        // A lot the layout couldn't use keeps its zone's color.
        if (lot.kind === 'lot' && !lot.children.length) polys.push({ footprint: lot.geometry.footprint, rgba: rgbaOf(ZONE_COLOUR[n.attrs.zone as Zone] ?? UNZONED, ALPHA) });
      }
    }
  });
  const buildings: RegionNode[] = [];
  for (const n of nodes) {
    if (PIECE[n.kind]) polys.push({ footprint: n.geometry.footprint, rgba: rgbaOf(PIECE[n.kind], ALPHA) });
    if (n.kind === 'building') buildings.push(n);
  }
  const out = addBridges(tintedTerrain(ctx, polys, nodes, 4096), ctx);

  const sb = bounds(ctx.tree.geometry.footprint), size = Math.max(sb.maxX - sb.minX, sb.maxZ - sb.minZ);
  const heightAt = out.ground ? heightSampler(out.ground.pos, out.ground.tris, { minX: sb.minX, minZ: sb.minZ, size }, size / 1500)
    : (x: number, z: number) => groundHeightAt(ctx.tree, x, z) * ctx.exaggeration;
  const boxes = boxMesh(buildings, n => zoneOf.get(n.id.slice(0, n.id.lastIndexOf('/'))) ?? 'LR', heightAt);
  if (boxes) { out.object.add(boxes.mesh); out.pickables.unshift(boxes); }
  return out;
};

/** One merged mesh of boxes, with a face → building lookup for picking. */
function boxMesh(buildings: RegionNode[], zoneOf: (n: RegionNode) => string, heightAt: (x: number, z: number) => number): PickableMesh | null {
  if (!buildings.length) return null;
  const pos: number[] = [], col: number[] = [], starts: number[] = [], ids: string[] = [];
  const colour = new THREE.Color();
  const tri = (a: V3, b: V3, c: V3, want: V3) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const p of n[0] * want[0] + n[1] * want[1] + n[2] * want[2] >= 0 ? [a, b, c] : [a, c, b]) { pos.push(...p); col.push(colour.r, colour.g, colour.b); }
  };
  const walls = (ring: Ring, lo: number, hi: number, outer: boolean) => {
    // Which way is out: by the ring's own orientation (x, z), whatever the source wrote.
    const s = ring.reduce((t, p, i) => { const q = ring[(i + 1) % ring.length]; return t + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 === outer ? 1 : -1;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
      const want: V3 = [s * (bz - az), 0, -s * (bx - ax)];
      tri([ax, lo, az], [bx, lo, bz], [bx, hi, bz], want);
      tri([ax, lo, az], [bx, hi, bz], [ax, hi, az], want);
    }
  };
  for (const b of buildings) {
    starts.push(pos.length / 9);
    ids.push(b.id);
    const pts = b.geometry.footprint.flat(2), hs = pts.map(([x, z]) => heightAt(x, z));
    const floor = Math.max(...hs), base = Math.min(...hs) - 0.3, top = floor + Number(b.attrs.height ?? 6);
    const zone = zoneOf(b), uses = zone.slice(1);
    const bands: [number, number, string][] = b.attrs.role === 'garage' ? [[base, top, 'garage']]
      : uses.length > 1 ? [[base, floor + GROUND_BAND, uses[0]], [floor + GROUND_BAND, top, uses.at(-1)!]]
      : [[base, top, uses]];
    for (const [lo, hi, use] of bands) {
      colour.set(USE[use] ?? USE.R);
      for (const [outer, ...holes] of b.geometry.footprint) {
        if (!outer || outer.length < 3) continue;
        walls(outer, lo, hi, true);
        for (const h of holes) walls(h, lo, hi, false);
      }
    }
    colour.set(USE[bands.at(-1)![2]] ?? USE.R).multiplyScalar(0.9);
    for (const [outer, ...holes] of b.geometry.footprint) {
      if (!outer || outer.length < 3) continue;
      const all = [...outer, ...holes.flat()];
      for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(outer.map(([x, z]) => new THREE.Vector2(x, z)), holes.map(h => h.map(([x, z]) => new THREE.Vector2(x, z)))))
        tri([all[i][0], top, all[i][1]], [all[j][0], top, all[j][1]], [all[k][0], top, all[k][1]], [0, 1, 0]);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.triangles = pos.length / 9;
  return {
    mesh,
    nodeIdForFace(face) {
      let lo = 0, hi = starts.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= face) lo = mid; else hi = mid - 1; }
      return ids[lo];
    },
  };
}
