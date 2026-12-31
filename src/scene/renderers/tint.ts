// Shared by stages drawn as the terrain with color baked on top (districts, arterials): their
// regions are rasterized into a texture over the site that the ground shader mixes in, so they
// add no triangles and follow the ground exactly.

import * as THREE from 'three/webgpu';
import { groundHeightAt } from '../../doc/ground.js';
import { ancestry, pathAt, walk } from '../../doc/tree.js';
import type { Point2, RegionNode } from '../../doc/types.js';
import { bounds } from '../../grammar/polygon.js';
import type { DistrictType } from '../../stages/districts/rules.js';
import type { Painted } from '../paint/index.js';
import { Picture, type Keyed } from '../paint/picture.js';
import { heightSampler } from '../heightSampler.js';
import { putTiles } from '../paint/tiles.js';
import { rasterize } from '../rasterize.js';
import type { Changed, RenderContext, Rendered } from './index.js';
import { buildTerrain } from './terrain.js';

export const DISTRICT_COLOR: Record<DistrictType, string> = {
  countryside: '#b7c69a', rural: '#c9b458', suburban: '#8fbf6a', 'town-core': '#d9884a', 'town-business': '#e0a03c',
  'low-urban': '#c86a8a', urban: '#a04aa8', financial: '#4a5ad0',
};

export type Rgba = [number, number, number, number];
/** sRGB hex + alpha as texture bytes (the texture is tagged sRGB, so bytes go straight in). */
export const rgbaOf = (hex: string, alpha: number): Rgba => {
  const v = parseInt(hex.slice(1), 16);
  return [v >> 16, (v >> 8) & 255, v & 255, Math.round(alpha * 255)];
};

/** Paler, by the share of white mixed in. */
export const towardWhite = ([r, g, b, a]: Rgba, k: number): Rgba => [r + (255 - r) * k, g + (255 - g) * k, b + (255 - b) * k, a].map(Math.round) as Rgba;
/** share of white mixed into a type's sparsest land */
const PALEST = 0.55;
/** How pale land is at a step of its type's range, densest first. */
export const paleness = (range: number[], step: number) => (range.length > 1 ? (PALEST * Math.max(0, range.indexOf(step))) / (range.length - 1) : 0);

/** What a view paints for a piece, which lies in `above` (from the site down). */
export type Paints = (n: RegionNode, above: readonly RegionNode[]) => Painted[];

/** Streets, larger ones first: a lesser one lies over them where they meet, and what's between them over those. */
const STREET: Record<string, number> = { arterial: 0, collector: 1, local: 2 };
export const passOf = (n: RegionNode): number => STREET[n.kind] ?? 3;

/** Goes through a piece and all in it, telling each what it lies in (`above`, only while it's told). */
export function visit(n: RegionNode, above: RegionNode[], fn: (n: RegionNode, above: readonly RegionNode[]) => void) {
  fn(n, above);
  above.push(n);
  for (const c of n.children) visit(c, above, fn);
  above.pop();
}
/** The pieces an edit may have changed the look of: with one that changed, all that's in it, as what a piece looks
 *  like may come from what it lies in. (What a piece above the blocks holds says nothing of those in it.) */
export function touched(tree: RegionNode, changed: Changed[], gone: (n: RegionNode) => void, made: (n: RegionNode, above: readonly RegionNode[]) => void) {
  const all = changed.filter(({ before: a, after: b, own }) => !own || a!.geometry !== b!.geometry || a!.attrs !== b!.attrs);
  // (each once: one told of may lie in another)
  const seen = new Set<RegionNode>(), once = (n: RegionNode) => !seen.has(n) && !!seen.add(n);
  for (const { before } of all) if (before) walk(before, n => { if (once(n)) gone(n); });
  seen.clear();
  for (const { after } of all) if (after) visit(after, ancestry(tree, after.id).slice(0, -1), (n, above) => { if (once(n)) made(n, above); });
}

/** Whether a change is to a piece that lies above the blocks, not to a block or in one. */
export const aboveBlocks = ({ before, after }: Changed): boolean => { const n = (after ?? before)!; return n.kind !== 'block' && !n.id.includes('/block:'); };

/** The terrain with a view's paint on it. */
export interface Tinted extends Rendered {
  /** the ground's height as drawn */
  heightAt(x: number, z: number): number;
  /** `more`: whatever else is painted otherwise */
  update(changed: Changed[], more?: Keyed): void;
}

/** The terrain, tinted by what each piece paints and `more`, picking the regions of the stage `first` first. */
export function tintedTerrain(ctx: RenderContext, paints: Paints, first: string | undefined, px = 4096, more?: Keyed): Tinted {
  const terrainNodes: RegionNode[] = [], all: Keyed = new Map();
  visit(ctx.tree, [], (n, above) => {
    if (n.stage === 'terrain') terrainNodes.push(n);
    const items = paints(n, above);
    if (items.length) all.set(n.id, items);
  });
  for (const [k, items] of more ?? []) all.set(k, items);
  const picture = new Picture(all), list = picture.list;
  const b = bounds(ctx.tree.geometry.footprint);
  const size = Math.max(b.maxX - b.minX, b.maxZ - b.minZ);
  const seen = (ps: Painted[]) => ps.filter(p => size / px <= (p.upTo ?? Infinity));
  const pixels = rasterize(seen(list), b.minX, b.minZ, size, px);
  const tex = new THREE.DataTexture(pixels, px, px, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter; // seen at a slant, thin lines broke up without
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  ctx.cascade?.setPolys(list, { minX: b.minX, minZ: b.minZ, size, px }, (tiles, painted) => { putTiles(pixels, tiles, painted, px); tex.needsUpdate = true; });
  const base = buildTerrain(terrainNodes, { texture: tex, minX: b.minX, minZ: b.minZ, size, cascade: ctx.cascade });
  // The regions picked first are one stage's: on the way down to the point, not one by one.
  const pickables = base.pickables.map(p => ({
    mesh: p.mesh,
    nodeIdAt: (pt: Point2) => { const path = pathAt(ctx.tree, pt); return (path.find(n => n.stage === first) ?? path.at(-1))?.id ?? null; },
  }));
  // Materials don't dispose their textures: without this each rebuild (every slider drag)
  // stranded another texture on the GPU.
  base.object.userData.dispose = () => tex.dispose();
  base.object.userData.tint = pixels; // (for tests)
  let sampler: Tinted['heightAt'] | undefined;
  const out: Tinted = {
    object: base.object, pickables, ground: base.ground,
    heightAt: (x, z) => (sampler ??= base.ground ? heightSampler(base.ground.pos, base.ground.tris, { minX: b.minX, minZ: b.minZ, size }, size / 1500) : (x, z) => groundHeightAt(ctx.tree, x, z))(x, z),
    update(changed, more) {
      const next: Keyed = new Map();
      touched(ctx.tree, changed, n => next.set(n.id, []), (n, above) => next.set(n.id, paints(n, above)));
      for (const [k, items] of more ?? []) next.set(k, items);
      ctx.cascade?.change(picture.change(next));
    },
  };
  return out;
}
