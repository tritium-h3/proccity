// A view updated after an edit, against one drawn from nothing (`update*.test.ts`): what's painted, at a site's pixels and
// close up; the buildings, their boxes and what each is derived from; bridges; and what's raised and stands near a camera.
import { UNKNOWN } from './renderers/index.js';
import * as THREE from 'three/webgpu';
import { expect, it, vi } from 'vitest';
import { changedPieces, walk } from '../doc/tree.js';
import { createCityDoc } from '../doc/create.js';
import type { CityDoc, RegionNode } from '../doc/types.js';
import { editStateOf, madeThrough, type EditState } from '../editor/history.js';
import { pointIn } from '../editor/reselect.js';
import { DECISIONS } from '../levels/library.js';
import type { Declared } from '../levels/types.js';
import { edits, smallCity, type Edit } from '../pipeline/anyEdit.js';
import { declaredIn } from '../pipeline/declaredIn.js';
import { edited, remade } from '../pipeline/testing.js';
import { STAGES } from '../stages/index.js';
import type { Chunk } from './buildings/detail.js';
import { Cascade } from './cascade/cascade.js';
import { PolyIndex } from './paint/index.js';
import type { PaintRequest } from './paint/protocol.js';
import { buildView, staysOn, type BuiltView, type ViewState } from './view.js';

/** The workers: the paint's keeps its footprints as the real one does, and buildings are never derived. */
let index: PolyIndex | undefined;
vi.stubGlobal('Worker', class {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  postMessage(m: PaintRequest) { if (m.type === 'polys') index = new PolyIndex(m.polys); else if (m.type === 'change') index!.change(m.gone, m.made); else if (m.type === 'tiles') this.onmessage?.({ data: { type: 'tiles', view: m.view, tiles: m.tiles, pixels: index!.tiles(m.tiles, m.frame) } }); }
  terminate() {}
});

/** A cascade with none of its levels (they're painted from the same footprints, as `near` below). */
const site = () => new Cascade(1);

const stateOf = (doc: CityDoc, stage: number): ViewState => ({ tree: doc.tree, stages: STAGES, generatedThrough: STAGES.length - 1, currentStage: stage, selectedId: null, declared: declaredIn(doc, STAGES) });

/** what a building is derived from: it's handed all that's declared above it, streets' values too */
const STRUCTURES: ReadonlySet<string> = new Set(DECISIONS.map(e => e.key));

/** A view, updated as the page does. */
function viewing(doc: CityDoc, stage: number) {
  const cascade = site(), v = buildView(stateOf(doc, stage), cascade);
  return { v, update(from: CityDoc, to: CityDoc) { const kept = v.update(stateOf(to, stage), changedPieces(from.tree, to.tree)); cascade.update([0, 0], 1); return kept; } };
}

const round = (v: number) => Math.round(v * 1000) / 1000;
const triangles = (g: THREE.BufferGeometry, names: string[]) => {
  const n = g.getAttribute('position').count, out: string[] = [];
  for (let i = 0; i < n; i += 3) out.push(names.map(a => Array.from((g.getAttribute(a).array as Float32Array).slice(i * 3, i * 3 + 9), round).join()).join('|'));
  return out;
};
/** How many bytes differ. */
const apart = (a: Uint8Array, b: Uint8Array) => { let n = Math.abs(a.length - b.length); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
/** All that a view shows, whatever order it was made in. */
function shows(v: BuiltView, at: [number, number][]) {
  const byPiece = new Map<string, string[]>(), other: string[] = [], standing: string[] = [];
  for (const p of v.pickables) if (p.nodeIdForFace) triangles(p.mesh.geometry, ['position', 'color']).forEach((t, i) => { const id = p.nodeIdForFace!(i); byPiece.set(id, [...(byPiece.get(id) ?? []), t]); });
  let tint: Uint8Array | undefined;
  v.group.traverse(o => { tint ??= o.userData.tint; });
  const near = !tint ? [] : at.map(([x, z]) => [index!.paint(x - 40, z - 40, 80, 512).slice(), index!.paint(x - 40, z - 40, 80, 512, 3).slice()]);
  // (near a camera, once all has been made)
  const camera = new THREE.PerspectiveCamera(60, 1.5);
  if (v.live) for (const [x, z] of at.slice(0, 2)) {
    // (from afar first: what's raised already stays a little beyond where it would be made)
    camera.position.set(x, 5000, z);
    v.live.update(camera, 800, UNKNOWN);
    camera.position.set(x, v.surfaceAt!(x, z) + 20, z);
    for (let i = 0; i < 400; i++) v.live.update(camera, 800, UNKNOWN);
    v.group.traverse(o => {
      if (o instanceof THREE.InstancedMesh) { if (o.visible) for (let i = 0; i < o.count; i++) standing.push(Array.from(o.instanceMatrix.array.slice(i * 16, i * 16 + 16), round).join()); }
      else if (o instanceof THREE.LineSegments) standing.push(...triangles(o.geometry, ['position']));
      else if (o instanceof THREE.Mesh && !v.pickables.some(p => p.mesh === o)) other.push(...triangles(o.geometry, ['position']));
    });
  }
  let chunks: Chunk[] = [];
  v.group.traverse(o => { chunks = o.userData.detail?.chunks ?? chunks; });
  const bridges = v.pickables.filter(p => !p.nodeIdForFace && !!p.mesh.geometry.getAttribute('color')).flatMap(p => triangles(p.mesh.geometry, ['position', 'color']));
  return {
    tint, near, boxes: byPiece, bridges,
    land: v.pickables.filter(p => p.nodeIdAt && !p.mesh.geometry.getAttribute('color')).map(p => p.mesh.geometry.getAttribute('position').array as Float32Array),
    items: new Map(chunks.flatMap(c => c.items.map(i => [i.id, { ...i, given: Object.fromEntries(Object.entries(i.given).filter(([k]) => STRUCTURES.has(k))) }] as const))),
    picked: at.map(([x, z]) => v.pickables.map(p => p.nodeIdAt?.([x, z]))),
    raised: other.sort(), standing: standing.sort(),
  };
}

/** Where to look close up: at what changed, and somewhere else. */
function looking(a: CityDoc, b: CityDoc): [number, number][] {
  const out = changedPieces(a.tree, b.tree).filter(c => !c.own || c.after!.children.length < 1).map(c => (c.after ?? c.before)!.geometry.footprint[0]?.[0]?.[0]).filter(p => !!p);
  return [...[0, 0.35, 0.7, 0.99].flatMap(k => (out.length ? [out[Math.floor(k * out.length)]] : [])), [0, 0], [300, 200]];
}

function matches(v: BuiltView, doc: CityDoc, stage: number, at: [number, number][]) {
  const mine = index, got = shows(v, at), fresh = buildView(stateOf(doc, stage), site()), want = shows(fresh, at);
  index = mine;
  expect(!!got.tint, 'whether it’s painted').toBe(!!want.tint);
  if (got.tint) expect(apart(got.tint, want.tint!), 'the site’s picture').toBe(0);
  expect(got.land.length === want.land.length && got.land.every((a, i) => a.length === want.land[i].length && a.every((y, k) => y === want.land[i][k])), 'the land').toBe(true);
  got.near.forEach((g, i) => g.forEach((px, k) => expect(apart(px, want.near[i][k]), `the picture at ${at[i]}`).toBe(0)));
  for (const k of ['boxes', 'items', 'bridges', 'picked', 'raised', 'standing'] as const) expect(got[k], k).toEqual(want[k]);
  fresh.dispose();
}

let city: CityDoc | undefined;
/** Edits made and undone, seen from a stage. */
export function updating(stage: string, pick: (all: Edit[]) => Edit[]) {
  vi.setConfig({ testTimeout: 60_000 });
  const at = STAGES.findIndex(s => s.id === stage), all = pick(edits(city ??= smallCity(), 0));
  it.each(all.map(e => [`${e.name} on ${e.on}`, e] as const))(`the ${stage} view after %s`, (_, e) => {
    const was = city!, { v, update } = viewing(was, at), next = e.make(was), part = edited(was, next), doc = part?.doc ?? next;
    const places = looking(was, doc), kept = update(was, doc);
    // only the land itself being moved draws it all again
    expect(kept).toBe(!['region.elevation', 'region.grade'].includes(e.name));
    if (!kept) return;
    matches(v, doc, at, places);
    const back = edited(doc, { ...doc, overrides: was.overrides, parameters: was.parameters })?.doc ?? was;
    expect(update(doc, back)).toBe(true);
    matches(v, back, at, places);
    v.dispose();
  });
}

/** The same value set twice over: what's stored on what it's held by may stay the same. */
export const twice = (name: string, on: string, first: Declared, then: Declared) => it(`the buildings view after ${name} on a ${on}, set again`, () => {
  const at = STAGES.findIndex(s => s.id === 'buildings'), base = city ??= smallCity();
  let node: RegionNode | undefined;
  walk(base.tree, n => { if (!node && n.kind === on && holds(n, name)) node = n; });
  const set = (value: Declared): CityDoc => ({ ...base, overrides: [...base.overrides, { id: 'edit', stage: node!.stage, kind: on, anchor: pointIn(node!), settings: { [name]: value }, createdAt: '2026-12-28T12:00:00Z' }] });
  const was = edited(base, set(first))!.doc, { v, update } = viewing(was, at), doc = edited(was, { ...was, overrides: set(then).overrides })!.doc;
  expect(update(was, doc)).toBe(true);
  matches(v, doc, at, [[0, 0]]);
  v.dispose();
}, 60_000);
const holds = (n: RegionNode, name: string): boolean => name in (n.data?.building?.decisions ?? {}) || n.children.some(c => holds(c, name));

/** The page, as far as the view goes: each step is shown at once on the city as it still is, then again with what's made. */
class Page {
  private cascade = site();
  private state: ViewState;
  private view: BuiltView;
  constructor(public doc: CityDoc, public stage: number) { this.state = this.stateNow(); this.view = buildView(this.state, this.cascade); }
  private stateNow = (): ViewState => ({ ...stateOf(this.doc, this.stage), generatedThrough: this.doc.generatedThrough });
  private show() {
    const was = this.state, now = this.state = this.stateNow();
    if (!staysOn(was, now) || !this.view.update(now, changedPieces(was.tree, now.tree))) { this.view.dispose(); this.view = buildView(now, this.cascade); }
    this.cascade.update([0, 0], 1);
  }
  /** Makes an edit, looking on at `stage`, and checks what's then shown. */
  step(change: (s: EditState) => void, stage = this.stage) {
    const was = this.doc, next = editStateOf(was);
    change(next);
    this.stage = stage;
    this.doc = { ...was, ...next };
    this.show();
    this.doc = edited(was, this.doc)!.doc;
    this.show();
    matches(this.view, this.doc, this.stage, looking(was, this.doc));
  }
  done() { this.view.dispose(); }
}
const bare = (through: number) => remade({ ...createCityDoc({ name: 'next', seed: 2, now: 'n', id: 'n', size: 3000, stages: STAGES }), generatedThrough: through }).doc;
const cities = new Map<number, CityDoc>();
const through = (k: number) => { let c = cities.get(k); if (!c) cities.set(k, c = bare(k)); return c; };
const indexOf = (stage: string) => STAGES.findIndex(s => s.id === stage);

/** Going on to a stage, back again (undone), and on once more. */
export const arriving = (...stages: string[]) => it.each(stages)('the %s view once its pieces are made, and undone', stage => {
  const at = indexOf(stage), page = new Page(through(at - 1), at - 1);
  page.step(s => { s.generatedThrough = at; }, at);
  page.step(s => { s.generatedThrough = at - 1; }, at - 1);
  page.step(s => { s.generatedThrough = at; }, at);
  page.done();
}, 60_000);

/** A stage drawn afresh, and back, seen from another. */
export const rerolling = (...pairs: [stage: string, seen: string][]) => it.each(pairs)('%s rerolled, and undone, seen from %s', (stage, seen) => {
  const page = new Page(through(indexOf(seen)), indexOf(seen)), by = (n: number) => (s: EditState) => { s.stages.find(x => x.id === stage)!.seedOffset += n; };
  page.step(by(1));
  page.step(by(-1));
  page.done();
}, 60_000);

/** A finished city's stage drawn afresh while looking at it, which leaves those after it waiting; then those made. */
export const waiting = (...stages: string[]) => it.each(stages)('%s changed in a finished city, seen from there', stage => {
  const last = STAGES.length - 1, at = indexOf(stage), page = new Page(through(last), at);
  page.step(s => { const was = structuredClone(s); s.stages[at].seedOffset += 1; s.generatedThrough = madeThrough(was, s, at, STAGES); expect(s.generatedThrough).toBe(at); });
  page.step(s => { s.generatedThrough = last; });
  page.done();
}, 60_000);

export const named = (...names: string[]) => (all: Edit[]) => all.filter(e => names.includes(e.name));

