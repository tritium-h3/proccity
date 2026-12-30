// Buildings' models for drawing, in world coordinates: pure (no Three.js), run in the buildings worker.
// Each building is derived from its description at the detail asked for (2026-12-12-buildings-stage-
// design.md), on the ground as drawn: its ground floor at the highest ground under it, its plinth down
// to the lowest. A building that won't derive there is drawn as a massing box, so a chunk always shows
// every building it holds.

import type { Point2 } from '../../doc/types.js';
import { bentTo } from '../../levels/barrier.js';
import { derive, Refusal } from '../../levels/derive.js';
import { BARRIER_HEIGHT } from '../../levels/layout.js';
import { standingOn } from '../../stages/layout/fences.js';
import type { Decisions, Detail, Given, Model, Shape } from '../../levels/types.js';

/** A lot's fences: their strips, each with the ground's height as drawn at both ends of every bay. */
export interface FenceItem { id: string; strips: { poly: Point2[]; ground: number[] }[]; given: Given; decisions: Decisions }
/** A building. */
export interface BuildItem {
  id: string;
  origin: [number, number];
  shape: Shape;
  given: Given;
  decisions: Decisions;
  height: number;
  /** the ground floor's height as drawn, and how far the ground falls below it */
  floor: number;
  plinth: number;
}

/** Triangles of one material: 9 positions and 9 linear colors each. */
export interface Batch { positions: Float32Array; colors: Float32Array }
export interface Built {
  solid: Batch;
  glass: Batch;
  /** facade panels: positions and colors as a batch, and their window layout (two vec4 a vertex) */
  facade: Batch & { a: Float32Array; b: Float32Array };
  failed: number;
  ms: number;
}

/** how far a fence goes into the ground, where it dips between a bay's ends, m */
const SUNK = 0.3;

const linear = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const rgb = (hex: number): [number, number, number] => [linear((hex >> 16) & 255), linear((hex >> 8) & 255), linear(hex & 255)];

class Grow {
  data = new Float32Array(1024); n = 0;
  push(...v: number[]) {
    if (this.n + v.length > this.data.length) { const d = new Float32Array(Math.max(this.data.length * 2, this.n + v.length)); d.set(this.data); this.data = d; }
    this.data.set(v, this.n); this.n += v.length;
  }
  take() { return this.data.slice(0, this.n); }
}

export function buildChunk(items: (BuildItem | FenceItem)[], detail: Detail): Built {
  const t0 = performance.now();
  const out = { solid: [new Grow(), new Grow()], glass: [new Grow(), new Grow()], facade: [new Grow(), new Grow(), new Grow(), new Grow()] };
  let failed = 0;
  for (const it of items) {
    if ('strips' in it) {
      for (const { poly, ground } of it.strips) try {
        const shape = standingOn(poly, BARRIER_HEIGHT);
        // (as each bay draws it: merged, a long fence couldn't bend)
        const { raw } = derive('barrier', { footprint: [], context: { sides: [], entrances: [] }, shape, height: BARRIER_HEIGHT, plinth: SUNK, given: it.given, decisions: it.decisions, detail });
        out.solid[0].push(...bentTo(raw.positions, shape, ground));
        for (const hex of raw.colours) { const c = rgb(hex); out.solid[1].push(...c, ...c, ...c); }
      } catch (e) { if (!(e instanceof Refusal)) throw e; failed++; }
      continue;
    }
    let model: Model;
    const input = { footprint: [], context: { sides: [], entrances: [] }, shape: it.shape, height: it.height, plinth: it.plinth, given: it.given, decisions: it.decisions, detail };
    try { model = derive('building', input).model; }
    catch {
      failed++;
      try { model = derive('massing', { ...input, decisions: {} }).model; } catch { continue; }
    }
    const [ox, oz] = it.origin, y0 = it.floor;
    const { positions: p, colours, materials } = model;
    for (let t = 0; t < colours.length; t++) {
      const [pos, col] = materials[t] === 1 ? out.glass : out.solid, c = rgb(colours[t]);
      for (let v = 0; v < 3; v++) { const k = t * 9 + v * 3; pos.push(p[k] + ox, p[k + 1] + y0, p[k + 2] + oz); col.push(...c); }
    }
    const f = model.facades;
    if (f) for (let q = 0; q < f.colours.length; q++) {
      const c = rgb(f.colours[q]);
      for (let v = 0; v < 6; v++) {
        const k = q * 18 + v * 3, j = q * 48 + v * 8;
        out.facade[0].push(f.positions[k] + ox, f.positions[k + 1] + y0, f.positions[k + 2] + oz);
        out.facade[1].push(...c);
        out.facade[2].push(f.params[j], f.params[j + 1], f.params[j + 2], f.params[j + 3]);
        out.facade[3].push(f.params[j + 4], f.params[j + 5], f.params[j + 6], f.params[j + 7]);
      }
    }
  }
  return {
    solid: { positions: out.solid[0].take(), colors: out.solid[1].take() },
    glass: { positions: out.glass[0].take(), colors: out.glass[1].take() },
    facade: { positions: out.facade[0].take(), colors: out.facade[1].take(), a: out.facade[2].take(), b: out.facade[3].take() },
    failed, ms: performance.now() - t0,
  };
}
