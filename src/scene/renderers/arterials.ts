// Arterials: the terrain tinted with each superblock's district colour and the roads painted
// near-black. The cascade (scene/cascade/) keeps a painted road sharp close up; from far off a
// 25 m road is still a few pixels of the 4096 px site texture at 10 km. Bridges are decks over the
// river, level with the higher bank plus a metre.

import * as THREE from 'three/webgpu';
import { groundHeightAt } from '../../doc/ground.js';
import { walk } from '../../doc/tree.js';
import type { RegionNode } from '../../doc/types.js';
import { bounds } from '../../grammar/polygon.js';
import type { DistrictType } from '../../stages/districts/rules.js';
import { flatSurface } from '../../stages/terrain/ground.js';
import { heightSampler } from '../heightSampler.js';
import type { RenderContext, Rendered, StageRenderer } from './index.js';
import { DISTRICT_COLOUR, rgbaOf, tintedTerrain } from './tint.js';

export const ASPHALT = '#1c1c1e'; // near-black: arterials, darkest of the road shades (collectors, locals: blocks.ts)
const DECK = 0x55555a;

export const renderArterials: StageRenderer = (nodes, ctx) => {
  const byId = new Map<string, RegionNode>();
  walk(ctx.tree, n => byId.set(n.id, n));
  const parentOf = (n: RegionNode) => byId.get(n.id.slice(0, n.id.lastIndexOf('/')));
  const blocks = nodes.flatMap(n => {
    if (n.kind === 'arterial') return [{ footprint: n.geometry.footprint, rgba: rgbaOf(ASPHALT, 0.9) }];
    if (n.kind !== 'superblock') return [];
    const hex = DISTRICT_COLOUR[parentOf(n)?.attrs['district.type'] as DistrictType];
    return hex ? [{ footprint: n.geometry.footprint, rgba: rgbaOf(hex, 0.85) }] : [];
  });
  const bridges = nodes.filter(n => n.kind === 'bridge');
  const out = tintedTerrain(ctx, blocks, [...bridges, ...nodes.filter(n => n.kind !== 'bridge')], 4096);
  return addBridges(out, ctx);
};

/** Bridge decks on top of a drawn terrain (shared with later stages, whose roads are only painted
 *  into the ground). Arterials were ribbons draped on the ground until the cascade made painted
 *  strips sharp up close; sampled every site/300, ribbons floated over or sank into the curved
 *  ground at eye level. Decks are real structures over water, so they stay geometry. */
export function addBridges(out: Rendered, ctx: RenderContext): Rendered {
  const pick = out.pickables[0]?.nodeIdAt;
  const bridges: RegionNode[] = [];
  walk(ctx.tree, n => { if (n.kind === 'bridge') bridges.push(n); });

  const sb = bounds(ctx.tree.geometry.footprint);
  const size = Math.max(sb.maxX - sb.minX, sb.maxZ - sb.minZ);
  const heightAt = out.ground ? heightSampler(out.ground.pos, out.ground.tris, { minX: sb.minX, minZ: sb.minZ, size }, size / 1500) : (x: number, z: number) => groundHeightAt(ctx.tree, x, z) * ctx.exaggeration;
  const deckTop = new Map(bridges.map(b => [b, Math.max(...b.geometry.footprint.flat(2).map(([x, z]) => heightAt(x, z))) + 1]));

  // Bridge decks.
  const deck: number[] = [];
  for (const b of bridges) {
    const fp = b.geometry.footprint;
    const top = deckTop.get(b)!;
    const g = flatSurface(fp);
    for (const [i, j, k] of g.triangles) {
      const [a, bb, c] = [g.points[i], g.points[j], g.points[k]];
      const ccw = (bb[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (bb[1] - a[1]) > 0;
      for (const p of ccw ? [a, c, bb] : [a, bb, c]) deck.push(p[0], top, p[1]);
    }
  }
  if (deck.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(deck, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardNodeMaterial({ color: DECK, roughness: 0.8 }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.object.add(mesh);
    if (pick) out.pickables.unshift({ mesh, nodeIdAt: pick });
  }
  out.decks = bridges.map(b => ({ footprint: b.geometry.footprint, top: deckTop.get(b)! }));
  return out;
}
