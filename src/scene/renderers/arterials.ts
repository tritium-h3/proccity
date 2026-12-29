// Arterials: the terrain tinted with each superblock's district colour and the roads painted
// near-black. The cascade (scene/cascade/) keeps a painted road sharp close up; from far off a
// 25 m road is still a few pixels of the 4096 px site texture at 10 km. Bridges are decks over the
// river, meeting the bank at each end (`streets/deck.ts`).

import * as THREE from 'three/webgpu';
import { walk } from '../../doc/tree.js';
import type { RegionNode } from '../../doc/types.js';
import type { DistrictType } from '../../stages/districts/rules.js';
import { blocksOf } from '../../stages/streets/links.js';
import type { Rgba } from '../paint/index.js';
import { deckOf } from '../streets/deck.js';
import type { RenderContext, StageRenderer } from './index.js';
import { aboveBlocks, DISTRICT_COLOUR, passOf, rgbaOf, tintedTerrain, type Tinted } from './tint.js';

export const ASPHALT = '#1c1c1e'; // near-black: arterials, darkest of the road shades
export const COLLECTOR = '#4c4c52'; // dark gray (locals: blocks.ts)
const DECK: Rgba = [85, 85, 90, 255];

export const renderArterials: StageRenderer = (nodes, ctx) => addBridges(tintedTerrain(ctx, (n, above) => {
  if (n.kind === 'arterial') return [{ footprint: n.geometry.footprint, rgba: rgbaOf(ASPHALT, 0.9), pass: passOf(n) }];
  const hex = n.kind === 'superblock' && DISTRICT_COLOUR[above.at(-1)?.attrs['district.type'] as DistrictType];
  return hex ? [{ footprint: n.geometry.footprint, rgba: rgbaOf(hex, 0.85), pass: passOf(n) }] : [];
}, nodes[0]?.stage), ctx);

/** Bridge decks on top of a drawn terrain (shared with later stages, whose roads are only painted
 *  into the ground). Arterials were ribbons draped on the ground until the cascade made painted
 *  strips sharp up close; sampled every site/300, ribbons floated over or sank into the curved
 *  ground at eye level. Decks are real structures over water, so they stay geometry. */
export function addBridges(out: Tinted, ctx: RenderContext, withStreets = false): Tinted {
  const ground = out.pickables, pick = ground[0]?.nodeIdAt, paint = out.update;
  let shown: THREE.Mesh<THREE.BufferGeometry, THREE.Material> | null = null;
  // Each along its road, as its street divides it where there are streets.
  const draw = () => {
    if (shown) { out.object.remove(shown); shown.geometry.dispose(); shown.material.dispose(); shown = null; }
    const bridges: RegionNode[] = [];
    walk(ctx.tree, n => { if (n.kind === 'bridge') bridges.push(n); });
    const lines = new Map((ctx.tree.data?.roads ?? []).map(r => [r.id, r.points])), roads = withStreets ? blocksOf(ctx.tree).net.roads : undefined;
    const deck: number[] = [], shade: number[] = [], color = new THREE.Color();
    out.decks = bridges.flatMap(b => {
      const id = String(b.attrs.road), points = lines.get(id), at = roads?.get(id);
      if (!points || points.length < 2) return [];
      const d = deckOf(b.geometry.footprint, at?.line ?? points, at?.x ?? null, out.heightAt, DECK);
      for (const p of d.pos) deck.push(p);
      for (let i = 0; i < d.rgb.length; i += 3) { color.setRGB(d.rgb[i] / 255, d.rgb[i + 1] / 255, d.rgb[i + 2] / 255, THREE.SRGBColorSpace); shade.push(color.r, color.g, color.b); }
      return [{ footprint: b.geometry.footprint, topAt: d.topAt }];
    });
    if (deck.length) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(deck, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3));
      geo.computeVertexNormals();
      shown = new THREE.Mesh(geo, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }));
      shown.castShadow = true;
      shown.receiveShadow = true;
      out.object.add(shown);
    }
    out.pickables = shown && pick ? [{ mesh: shown, nodeIdAt: pick }, ...ground] : ground;
  };
  draw();
  out.update = (changed, more) => {
    // (a bridge lies above the blocks, and so does the street it carries)
    if (changed.some(aboveBlocks)) draw();
    paint(changed, more);
  };
  return out;
}
