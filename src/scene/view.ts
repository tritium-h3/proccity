// Turns a ViewState into Three.js objects: the site always, plus the current
// stage's regions (the newest leaves); earlier stages are hidden.

import * as THREE from 'three/webgpu';
import { findById, onlyData, UNSEEN, walk } from '../doc/tree.js';
import { groundHeightAt } from '../doc/ground.js';
import type { MultiPolygon, Point2, RegionData, RegionNode } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import { partsOf } from '../levels/shape.js';
import type { Shape } from '../levels/types.js';
import type { Stage } from '../stages/types.js';
import type { DisplayNames } from '../naming/display.js';
import { declaredIn, type DeclaredOn } from '../pipeline/declaredIn.js';
import type { Cascade } from './cascade/cascade.js';
import { rasterise } from './rasterise.js';
import { heightSampler } from './heightSampler.js';
import { RENDERERS, type Changed, type Live, type PickableMesh, type RenderContext, type Rendered } from './renderers/index.js';
import { waterSurfaceAt } from './renderers/terrain.js';

export interface ViewState {
  tree: RegionNode;
  stages: Stage[];
  generatedThrough: number;
  currentStage: number;
  selectedId: string | null;
  /** vertical exaggeration of the ground (display only): structures keep their real heights
   *  and sit on the stretched ground */
  exaggeration: number;
  /** names as shown (renames applied), for map labels and the walking address */
  names?: DisplayNames;
  /** everything declared on the way down to a piece (default: only what the tree holds) */
  declared?: DeclaredOn;
}

export interface BuiltView {
  group: THREE.Group; pickables: PickableMesh[]; dispose(): void;
  /** height of the ground as drawn (smoothed, exaggerated), when a stage drew terrain */
  groundAt?: (x: number, z: number) => number;
  /** what you'd stand on: a bridge's deck, else the ground as drawn */
  surfaceAt?: (x: number, z: number) => number;
  /** what a camera keeps above: `surfaceAt`, or the water surface where that's higher */
  floorAt?: (x: number, z: number) => number;
  /** drawing that follows the camera */
  live?: Live;
  /** draws only some pieces again, after an edit to them alone; false if it can't */
  update(v: ViewState, changed: Changed[]): boolean;
}

function nodesOfStage(tree: RegionNode, stageId: string): RegionNode[] {
  const out: RegionNode[] = [];
  walk(tree, n => { if (n.stage === stageId) out.push(n); });
  return out;
}

export function buildView(v: ViewState, cascade?: Cascade): BuiltView {
  // Nothing painted for the last view may show in this one (it may not be tinted at all).
  cascade?.clear();
  const group = new THREE.Group();
  const pickables: PickableMesh[] = [];
  let drawn: { pos: ArrayLike<number>; tris: ArrayLike<number> } | undefined;
  let decks: NonNullable<Rendered['decks']> = [];
  let raisedAt: Rendered['raisedAt'];
  let live: Live | undefined;
  const declared = v.declared ?? declaredIn({ tree: v.tree, parameters: {}, overrides: [] }, v.stages);
  let shown: { ctx: RenderContext; r: Rendered } | undefined;
  const add = (stageId: string, nodes: RegionNode[], isCurrent: boolean) => {
    const render = RENDERERS[stageId];
    if (!render || nodes.length === 0) return;
    const ctx: RenderContext = { tree: v.tree, isCurrent, exaggeration: v.exaggeration, cascade, declared };
    const r = render(nodes, ctx);
    shown = { ctx, r };
    group.add(r.object);
    pickables.push(...r.pickables);
    drawn = r.ground ?? drawn;
    decks = r.decks ?? decks;
    raisedAt = r.raisedAt ?? raisedAt;
    live = r.live ?? live;
  };

  // The current stage's regions partition the site, so they cover it completely:
  // drawing the site ground underneath as well only z-fights with them.
  // A stage that only annotates (buildings adds descriptions, no regions) shows the newest regions
  // before it, through its own renderer.
  const current = v.stages[v.currentStage];
  let currentNodes: RegionNode[] = [];
  if (current && v.currentStage <= v.generatedThrough)
    for (let i = v.currentStage; i >= 0 && !currentNodes.length; i--) currentNodes = nodesOfStage(v.tree, v.stages[i].id);
  if (currentNodes.length) add(current.id, currentNodes, true);
  else add('site', [v.tree], true);

  // Outlines drape on the ground as drawn: the curve lifts it up to several metres at 30 km
  // above the stored surface, which buried outlines on hilltops.
  const b = v.tree.geometry.footprint[0]?.[0] ?? [];
  const half = Math.max(0, ...b.map(p => Math.abs(p[0])));
  let sampler: ((x: number, z: number) => number) | undefined;
  const groundAt = drawn ? (x: number, z: number) => (sampler ??= heightSampler(drawn!.pos, drawn!.tris, { minX: -half, minZ: -half, size: 2 * half }, (2 * half) / 1500))(x, z) : undefined;
  const surfaceAt = groundAt && ((x: number, z: number) => decks.find(d => containsPoint(d.footprint, [x, z]))?.topAt(x, z) ?? groundAt(x, z) + (raisedAt?.(x, z) ?? 0));
  // Water regions by point, rasterised once (an index per pixel; 20 m pixels at 10 km are plenty
  // for keeping a camera out of the water): the camera's floor was the riverbed.
  let waterAt: ((x: number, z: number) => number) | undefined;
  const floorAt = surfaceAt && ((x: number, z: number) => {
    if (!waterAt) {
      const water: ((p: Point2) => number)[] = [], polys: { footprint: MultiPolygon; rgba: [number, number, number, number] }[] = [];
      walk(v.tree, n => {
        const fn = n.stage === 'terrain' ? waterSurfaceAt(n) : null;
        if (fn && water.length < 255) { water.push(fn); polys.push({ footprint: n.geometry.footprint, rgba: [water.length, 0, 0, 255] }); }
      });
      const px = 512, grid = rasterise(polys, -half, -half, 2 * half, px);
      waterAt = (x, z) => {
        const i = Math.floor(((x + half) / (2 * half)) * px), j = Math.floor(((z + half) / (2 * half)) * px);
        const w = i >= 0 && j >= 0 && i < px && j < px ? grid[(j * px + i) * 4] : 0;
        return w ? water[w - 1]([x, z]) * v.exaggeration : -Infinity;
      };
    }
    return Math.max(surfaceAt(x, z), waterAt(x, z));
  });
  return {
    group,
    pickables,
    groundAt,
    surfaceAt,
    floorAt,
    live,
    update(next, changed) {
      if (!shown || changed.length > MANY) return false;
      // Above the blocks, only what a piece holds may differ (its streets' answers), and only the views of the stage that
      // settled it and later ones show it. Anything else redraws it all.
      const inside = (c: Changed) => c.after.kind === 'block' || c.after.kind === 'lot' || c.after.id.includes('/block:');
      if (!changed.every(c => inside(c) || onlyData(c))) return false;
      const at = (id: string | undefined) => next.stages.findIndex(s => s.id === id), blocks = at('blocks');
      const shows = ({ before: a, after: b }: Changed) => (Object.keys({ ...a.data, ...b.data }) as (keyof RegionData)[]).some(k => !UNSEEN.has(k) && a.data?.[k] !== b.data?.[k] && at(b.dataStage?.[k] ?? a.dataStage?.[k]) <= next.currentStage);
      // Only the stages after the blocks make pieces in them: a view of an earlier one shows nothing of theirs
      // (but for what the blocks' own stage settled again on one: its zone, tinted there).
      const seen = changed.filter(c => (!inside(c) ? shows(c) : next.currentStage > blocks || JSON.stringify(c.before.attrs) !== JSON.stringify(c.after.attrs)));
      const { ctx, r } = shown, before = { tree: ctx.tree, declared: ctx.declared };
      ctx.tree = next.tree;
      ctx.declared = next.declared ?? ctx.declared;
      if (!seen.length) return true;
      if (!r.update?.(seen)) { Object.assign(ctx, before); return false; }
      pickables.splice(0, pickables.length, ...r.pickables);
      return true;
    },
    dispose() {
      live?.dispose();
      group.traverse(o => {
        // Renderers attach userData.dispose for what materials don't own (baked textures).
        if (typeof o.userData.dispose === 'function') o.userData.dispose();
        if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
          o.geometry.dispose();
          (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
        }
      });
    },
  };
}

/** More pieces changed than this, and drawing it all again is sooner. */
const MANY = 1000;

export { groundHeightAt };

/** Split long edges so a draped line follows the ground. */
function densify(ring: Point2[], step: number): Point2[] {
  const out: Point2[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    for (let t = 0; t < n; t++) out.push([a[0] + ((b[0] - a[0]) * t) / n, a[1] + ((b[1] - a[1]) * t) / n]);
  }
  return out;
}

/** Outline of a region's footprint: at its top when capped, draped 1 m over the ground when open. */
export function outline(tree: RegionNode, id: string, colour: number, opacity: number, exaggeration = 1,
  groundAt?: (x: number, z: number) => number): THREE.Group | null {
  const node = findById(tree, id);
  if (!node) return null;
  const { high } = node.geometry.height;
  const group = new THREE.Group();
  for (const [outer] of node.geometry.footprint) {
    if (!outer) continue;
    // Drape points every site/250 (8 m at 2 km): a fixed 8 m meant thousands of height lookups
    // per outline at 30 km, and the hover outline was rebuilt every frame while orbiting.
    const siteSpan = Math.max(...tree.geometry.footprint[0][0].map(p => Math.abs(p[0]))) * 2;
    const ring = high === null ? densify(outer, Math.max(8, siteSpan / 250)) : outer;
    // A closed Line, not LineLoop: WebGPURenderer doesn't support LineLoop.
    // Over water the ground is the bed; draw on the water surface instead, or it's hidden.
    const water = waterSurfaceAt(node);
    // Ground (and water) stretch with the exaggeration; heights above the ground don't.
    const k = exaggeration;
    const ground = groundAt ?? ((x: number, z: number) => groundHeightAt(tree, x, z) * k);
    const y = (x: number, z: number) => high !== null ? ground(x, z) + high + 0.3
      : Math.max(ground(x, z), water ? water([x, z]) * k : -Infinity) + 1;
    const pts = [...ring, ring[0]].map(([x, z]) => new THREE.Vector3(x, y(x, z), z));
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    group.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: colour, transparent: opacity < 1, opacity })));
  }
  return group;
}

/** A piece inside a building: its shape in the building's own frame (`origin` in the city). Or a block side's ground. */
export type PartShape = { building: string; origin: Point2; shape: Shape } | { ground: Point2[] }

/** Its edges, on the building as drawn (its ground floor at the highest ground under it), over whatever
 *  is in front of it. */
export function partOutline(tree: RegionNode, p: PartShape, colour: number, groundAt: (x: number, z: number) => number): THREE.Group | null {
  if ('ground' in p) {
    const pts = densify([...p.ground], 5).map(([x, z]) => new THREE.Vector3(x, groundAt(x, z) + 0.3, z)), l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([...pts, pts[0]]), new THREE.LineBasicMaterial({ color: colour, depthTest: false, transparent: true }));
    l.renderOrder = 10;
    return new THREE.Group().add(l);
  }
  const b = findById(tree, p.building);
  if (!b) return null;
  const floor = Math.max(...b.geometry.footprint.flat(2).map(([x, z]) => groundAt(x, z))), group = new THREE.Group();
  const line = (pts: THREE.Vector3[]) => {
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: colour, depthTest: false, transparent: true }));
    l.renderOrder = 10;
    group.add(l);
  };
  for (const s of partsOf(p.shape)) {
    const at = (i: number, y: number) => { const [x, z] = s.poly[i % s.poly.length]; return new THREE.Vector3(x + p.origin[0], floor + y, z + p.origin[1]); };
    const round = s.poly.map((_, i) => i).concat(0);
    line(round.map(i => at(i, s.low)));
    line(round.map(i => at(i, s.high)));
    s.poly.forEach((_, i) => line([at(i, s.low), at(i, s.high)]));
  }
  return group;
}
