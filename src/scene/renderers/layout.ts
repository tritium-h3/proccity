// Lot layout: the lots view with each lot's pieces painted (yards and gardens green, drives and paths
// pale, parking dark, fences brown) and each building drawn as a massing box (the owner: walking a city
// whose buildings aren't fleshed out shows its layouts as boxes). A box stands on the ground as drawn,
// its ground floor at the highest point under it and its plinth down to the lowest, at its real height.
// Colored by use; a mixed-use
// building shows its ground floor's use in a band below the floors above.

import * as THREE from 'three/webgpu';
import type { RegionNode, Ring } from '../../doc/types.js';
import { builtAs } from '../../levels/density.js';
import type { Zone } from '../../stages/blocks/rules.js';
import { BuildingDetail, type Look, type Stood } from '../buildings/detail.js';
import type { Keyed } from '../paint/picture.js';
import { addBridges } from './arterials.js';
import { ZONE_COLOR } from './blocks.js';
import type { PickableMesh, RenderContext, StageRenderer } from './index.js';
import { passOf, rgbaOf, tintedTerrain, touched, visit, type Paints, type Tinted } from './tint.js';
import { groundUnder } from '../../stages/blocks/relief.js';

const ARTERIAL = '#1c1c1e', COLLECTOR = '#4c4c52', LOCAL = '#a8a8ac', OPEN = '#9aa67e', UNZONED = '#d8d4c8';
const PIECE: Record<string, string> = {
  yard: '#93ad6c', garden: '#6f9a4e', plaza: '#cdc6b8', drive: '#a3a29c', path: '#d2c9b4', parking: '#6c6c70', barrier: '#7a6650', building: '#8e8a84',
  pitch: '#7cab55', sand: '#dccba0', woods: '#5f7f48', meadow: '#a3b06c', pasture: '#9dba6a', orchard: '#8faa5c',
};
const CROPS = ['#cdbb72', '#a8b25e', '#d8c98c', '#8ea653', '#b8a266', '#bfc27a'], GRAVEL = '#b5b0a5', FIELDS = '#a9b073';
const USE: Record<string, string> = { R: '#ebdfc6', C: '#d98a70', O: '#93a9c9', garage: '#c2bbaf' };
/** a mixed-use building's ground floor band, m */
const GROUND_BAND = 4.5;
const ALPHA = 0.95;

type V3 = [number, number, number];

/** What's painted of a city laid out: streets, open ground, and each lot's pieces. */
const paints = (n: RegionNode, above: readonly RegionNode[], barrier = 'barrier'): ReturnType<Paints> => {
  const paint = (hex: string, alpha: number) => [{ footprint: n.geometry.footprint, rgba: rgbaOf(hex, alpha), pass: passOf(n) }];
  switch (n.kind) {
    case 'arterial': return paint(ARTERIAL, 0.9);
    case 'collector': return paint(COLLECTOR, 1);
    case 'local': return paint(LOCAL, 1);
    // (behind the houses out of town, more fields)
    case 'open': return n.stage === 'lots' ? paint(above.some(x => x.attrs['district.type'] === 'rural') ? FIELDS : OPEN, ALPHA) : [];
    case 'block': return n.children.length ? [] : paint(UNZONED, ALPHA);
    // (which crop is a field's own to say)
    case 'field': return paint(CROPS[cropOf(n.id)], ALPHA);
    case 'yard': return paint(zoneOf(above) === 'UT' ? GRAVEL : PIECE.yard, ALPHA);
    // a lot the layout couldn't use keeps its zone's color
    case 'lot': return n.children.length ? [] : paint(ZONE_COLOR[zoneOf(above) as Zone] ?? UNZONED, ALPHA);
    default: return n.stage === 'layout' && PIECE[n.kind] ? paint(PIECE[n.kind === 'barrier' ? barrier : n.kind], ALPHA) : [];
  }
};
const cropOf = (id: string) => { let h = 7; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); return (h >>> 0) % CROPS.length; };
const zoneOf = (above: readonly RegionNode[]) => String(above.find(x => x.kind === 'block')?.attrs['block.zone'] ?? 'LR');

/** A city laid out: the lots' pieces painted on the ground, and its buildings standing on it, in chunks. */
export interface Standing extends Tinted { detail: BuildingDetail }

/** `look`: how a building on a lot is drawn, given its zone. */
export function standing(nodes: RegionNode[], ctx: RenderContext, look: (b: RegionNode, lot: RegionNode, zone: string, heightAt: Tinted['heightAt']) => Look, /** painted over it all */ over?: Keyed, streets = false,
  /** how a lot's fences are drawn: without it they're only painted */ fences?: (n: RegionNode, lot: RegionNode, heightAt: Tinted['heightAt']) => Look): Standing {
  // (where a fence stands, its strip is grass)
  const out = addBridges(tintedTerrain(ctx, fences ? (n, above) => paints(n, above, 'yard') : paints, nodes[0]?.stage, 4096, over), ctx, streets), below = out.update;
  const stood = (n: RegionNode, above: readonly RegionNode[], to: Stood[]) => {
    if (n.kind === 'building') to.push({ building: n, look: look(n, above.at(-1)!, zoneOf(above), out.heightAt) });
    else if (fences && n.kind === 'barrier') to.push({ building: n, look: fences(n, above.at(-1)!, out.heightAt) });
  };
  const all: Stood[] = [];
  visit(ctx.tree, [], (n, above) => stood(n, above, all));
  const detail = new BuildingDetail(all, bs => boxMesh(bs, out.heightAt));
  out.object.add(detail.group);
  let ground = out.pickables;
  out.pickables = [...detail.pickables, ...ground];
  out.update = (changed, more) => {
    const gone = new Set<string>(), made: Stood[] = [];
    touched(ctx.tree, changed, n => { if (n.kind === 'building' || n.kind === 'barrier') gone.add(n.id); }, (n, above) => stood(n, above, made));
    out.pickables = ground;
    below(changed, more);
    ground = out.pickables;
    detail.replace(gone, made);
    out.pickables = [...detail.pickables, ...ground];
  };
  return Object.assign(out, { detail, live: detail });
}

export const renderLayout: StageRenderer = (nodes, ctx) => standing(nodes, ctx, (b, _lot, zone) => ({ item: null, bands: bandsByUse(b, zone) }));

/** A box's bands from the ground up, by use (a mixed-use building shows its ground floor's use below
 *  the rest), and its top's color. */
export interface Bands { bands: { to: number | null; color: string | number }[]; top: string | number; /** how high it's built, where that's short of its height */ height?: number; /** its wings, where some are lower: each one's outline, and how high it's built */ wings?: { ring: Ring; height: number }[] }
export function bandsByUse(b: RegionNode, code: string): Bands {
  const zone = builtAs(code), uses = zone.slice(1);
  if (b.attrs.role === 'garage') return { bands: [{ to: null, color: USE.garage }], top: USE.garage };
  if (uses.length > 1) return { bands: [{ to: GROUND_BAND, color: USE[uses[0]] }, { to: null, color: USE[uses.at(-1)!] }], top: USE[uses.at(-1)!] };
  return { bands: [{ to: null, color: USE[uses] ?? USE.R }], top: USE[uses] ?? USE.R };
}

/** One merged mesh of boxes, with a face → building lookup for picking: each box from the lowest ground
 *  under it to its height above the highest, in bands (`to`: meters above that floor; null, the top). */
export function boxMesh(buildings: Stood[], heightAt: (x: number, z: number) => number): PickableMesh | null {
  if (!buildings.some(b => b.look.bands)) return null;
  const pos: number[] = [], col: number[] = [], starts: number[] = [], ids: string[] = [];
  const color = new THREE.Color();
  const tri = (a: V3, b: V3, c: V3, want: V3) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const p of n[0] * want[0] + n[1] * want[1] + n[2] * want[2] >= 0 ? [a, b, c] : [a, c, b]) { pos.push(...p); col.push(color.r, color.g, color.b); }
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
  for (const { building: b, look: { bands: look } } of buildings) {
    if (!look) continue;
    starts.push(pos.length / 9);
    ids.push(b.id);
    const { high: floor, low } = groundUnder(b.geometry.footprint, heightAt), base = low - 0.3, full = Math.min(Number(b.attrs.height ?? 6), look.height ?? Infinity);
    const boxes = look.wings?.map(w => ({ footprint: [[w.ring]], top: floor + Math.min(full, w.height) })) ?? [{ footprint: b.geometry.footprint, top: floor + full }];
    for (const { footprint, top } of boxes) {
      let lo = base;
      for (const band of look.bands) {
        const hi = band.to === null ? top : Math.min(top, floor + band.to);
        if (hi <= lo) continue;
        color.set(band.color);
        for (const [outer, ...holes] of footprint) {
          if (!outer || outer.length < 3) continue;
          walls(outer, lo, hi, true);
          for (const h of holes) walls(h, lo, hi, false);
        }
        lo = hi;
      }
      color.set(look.top).multiplyScalar(0.9);
      for (const [outer, ...holes] of footprint) {
        if (!outer || outer.length < 3) continue;
        const all = [...outer, ...holes.flat()];
        for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(outer.map(([x, z]) => new THREE.Vector2(x, z)), holes.map(h => h.map(([x, z]) => new THREE.Vector2(x, z)))))
          tri([all[i][0], top, all[i][1]], [all[j][0], top, all[j][1]], [all[k][0], top, all[k][1]], [0, 1, 0]);
      }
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
