// Arterials: the terrain tinted with each superblock's district colour and the roads painted
// near-black. The cascade (scene/cascade/) keeps a painted road sharp close up; from far off a
// 25 m road is still a few pixels of the 4096 px site texture at 10 km. Bridges are decks over the
// river, meeting the bank at each end (`streets/deck.ts`).

import * as THREE from 'three/webgpu';
import { groundHeightAt } from '../../doc/ground.js';
import { walk } from '../../doc/tree.js';
import type { RegionNode } from '../../doc/types.js';
import { bounds } from '../../grammar/polygon.js';
import type { DistrictType } from '../../stages/districts/rules.js';
import { section } from '../../stages/streets/section.js';
import { heightSampler } from '../heightSampler.js';
import type { Rgba } from '../paint/index.js';
import { deckOf } from '../streets/deck.js';
import type { RenderContext, Rendered, StageRenderer } from './index.js';
import { DISTRICT_COLOUR, rgbaOf, tintedTerrain } from './tint.js';

export const ASPHALT = '#1c1c1e'; // near-black: arterials, darkest of the road shades (collectors, locals: blocks.ts)
const DECK: Rgba = [85, 85, 90, 255];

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
export function addBridges(out: Rendered, ctx: RenderContext, withStreets = false): Rendered {
  const pick = out.pickables[0]?.nodeIdAt;
  const bridges: RegionNode[] = [];
  walk(ctx.tree, n => { if (n.kind === 'bridge') bridges.push(n); });

  const sb = bounds(ctx.tree.geometry.footprint);
  const size = Math.max(sb.maxX - sb.minX, sb.maxZ - sb.minZ);
  const heightAt = out.ground ? heightSampler(out.ground.pos, out.ground.tris, { minX: sb.minX, minZ: sb.minZ, size }, size / 1500) : (x: number, z: number) => groundHeightAt(ctx.tree, x, z) * ctx.exaggeration;
  // Bridge decks, each along its road, as its street divides it where there are streets.
  const lines = new Map((ctx.tree.data?.roads ?? []).map(r => [r.id, r.points])), sections = new Map((withStreets ? ctx.tree.data?.sections ?? [] : []).flatMap(s => s.roads.map(r => [r.id, { s, back: !!r.back }] as const)));
  const deck: number[] = [], shade: number[] = [], color = new THREE.Color();
  out.decks = bridges.flatMap(b => {
    const id = String(b.attrs.road), points = lines.get(id), at = sections.get(id);
    if (!points || points.length < 2) return [];
    const d = deckOf(b.geometry.footprint, at?.back ? [...points].reverse() : points, at ? section(at.s.category, at.s.width, at.s.decisions) : null, heightAt, DECK);
    for (const p of d.pos) deck.push(p);
    for (let i = 0; i < d.rgb.length; i += 3) { color.setRGB(d.rgb[i] / 255, d.rgb[i + 1] / 255, d.rgb[i + 2] / 255, THREE.SRGBColorSpace); shade.push(color.r, color.g, color.b); }
    return [{ footprint: b.geometry.footprint, topAt: d.topAt }];
  });
  if (deck.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(deck, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }));
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    out.object.add(mesh);
    if (pick) out.pickables.unshift({ mesh, nodeIdAt: pick });
  }
  return out;
}
