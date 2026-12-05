// gable-house: walls and a gable roof on a rectangular-ish footprint. The first template that
// isn't a box: it proves roofs on a skewed footprint, and reads its side roles (the front door,
// a side door on an approach, a back door on the rear).

import { at, checkSides, frontIndex, mid, sideFrame } from './footprint.js';
import { fbox, frame, ModelBuilder } from './mesh.js';
import { choices, DOOR, FOUNDATION, GLASS, TRIM } from './palette.js';
import type { Footprint, P2, SideRole, Sides, Template, V3 } from './types.js';
import type { Settings } from '../doc/types.js';

const WALLS: Record<string, number> = { white: 0xece8df, cream: 0xe6d9b8, sage: 0xa9b59a, blue: 0x8fa3b3, red: 0xa65446, grey: 0x9a9c99 };
const ROOFS: Record<string, number> = { charcoal: 0x45474b, brown: 0x6e5444, slate: 0x56636d, red: 0x8e4637, green: 0x4f6450 };
const SLAB = 0.18; // roof thickness
// The widest span under the ridge: about the deepest a real gable house gets (the owner raised it
// from 16 m, 2026-12-05). Over 24 m at 35° the roof alone is 8.4 m tall.
const MAX_SPAN = 24, MIN_SPAN = 3, MAX_RIDGE = 30;
const STOOP = 1.2; // the most a front stoop reaches out

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The roof's layout: corners rotated so side 0 (c0 → c1) is an eave, and the ridge height. */
function layout(params: Settings, fp: Footprint, sides: Sides) {
  const f = frontIndex(sides), e = (params.ridge === 'across' ? f + 1 : f) % 4;
  const c = [0, 1, 2, 3].map(k => fp[(e + k) % 4]) as [P2, P2, P2, P2];
  const halfSpan = Math.hypot(...([0, 1].map(k => mid(c[0], c[1])[k] - mid(c[2], c[3])[k]) as [number, number])) / 2;
  const pitch = (Number(params.pitch) * Math.PI) / 180;
  const H = Number(params.storeys) * Number(params.storeyHeight);
  return { c, halfSpan, pitch, H, Hr: H + halfSpan * Math.tan(pitch) };
}

/** Doors a side gets from its role, as positions along it (m from its start). */
function doors(role: SideRole, L: number): number[] {
  if (role === 'front') return [L / 2];
  if (role === 'approach') return L > 4 ? [L * 0.7] : [];
  if (role === 'rear') return L > 3 ? [L * 0.3] : [];
  return [];
}

export const gableHouse: Template = {
  id: 'gable-house',
  // 2: the rear slope's overhang at the gable ends pointed inwards in 1
  version: 2,
  title: 'Gable house',
  category: 'building',
  params: [
    { key: 'storeys', label: 'Storeys', type: 'number', min: 1, max: 3, step: 1, default: 2 },
    { key: 'storeyHeight', label: 'Storey height', type: 'number', min: 2.6, max: 3.6, step: 0.1, default: 3, unit: 'm' },
    { key: 'pitch', label: 'Roof pitch', type: 'number', min: 15, max: 50, step: 1, default: 35, unit: '°' },
    { key: 'ridge', label: 'Ridge', type: 'choice', default: 'along', options: [{ value: 'along', label: 'Along the front' }, { value: 'across', label: 'Across the front' }] },
    { key: 'overhang', label: 'Eaves', type: 'number', min: 0, max: 0.8, step: 0.05, default: 0.4, unit: 'm' },
    { key: 'wall', label: 'Walls', type: 'choice', default: 'white', options: choices(WALLS) },
    { key: 'roof', label: 'Roof', type: 'choice', default: 'charcoal', options: choices(ROOFS) },
  ],
  sample: { width: 12, depth: 9 },
  // The span's least is a little over MIN_SPAN: across a skewed footprint it's narrower than the
  // width by cos(skew).
  size: params => params.ridge === 'across'
    ? { width: [MIN_SPAN + 0.1, MAX_SPAN], depth: [4, MAX_RIDGE] }
    : { width: [4, MAX_RIDGE], depth: [MIN_SPAN + 0.1, MAX_SPAN] },
  validate(params, fp, sides) {
    const bad = checkSides(sides);
    if (bad) return bad;
    // The span square to the eaves (between the midpoints, a skewed footprint measured a little
    // more than its depth, and refused the slider's own maximum).
    const { c } = layout(params, fp, sides);
    const dx = c[1][0] - c[0][0], dz = c[1][1] - c[0][1], L = Math.hypot(dx, dz);
    const span = (Math.abs((c[2][0] - c[0][0]) * dz - (c[2][1] - c[0][1]) * dx) + Math.abs((c[3][0] - c[0][0]) * dz - (c[3][1] - c[0][1]) * dx)) / (2 * L);
    if (span > MAX_SPAN + 1e-6) return `too wide for one gable roof (${span.toFixed(1)} m under the ridge, at most ${MAX_SPAN})`;
    if (span < MIN_SPAN - 1e-6) return `too narrow for a gable roof (under ${MIN_SPAN} m under the ridge)`;
    return null;
  },
  reach: params => Math.max(Number(params.overhang) + SLAB + 0.05, STOOP),
  height(params, fp, sides) {
    const { Hr, pitch } = layout(params, fp, sides);
    return Hr + SLAB / Math.cos(pitch) + 0.04;
  },
  build({ footprint: fp, sides, params, plinth }) {
    const m = new ModelBuilder();
    const { c, pitch, H, Hr } = layout(params, fp, sides);
    const wall = WALLS[String(params.wall)] ?? WALLS.white, roof = ROOFS[String(params.roof)] ?? ROOFS.charcoal;
    const o = Number(params.overhang), sh = Number(params.storeyHeight), storeys = Number(params.storeys);

    if (plinth > 0) m.hexa(fp.map(p => at(p, -plinth)), fp.map(p => at(p, 0)), FOUNDATION);

    // The body: walls, gable ends and the roof planes, one closed shell.
    const M1 = at(mid(c[1], c[2]), Hr), M3 = at(mid(c[3], c[0]), Hr);
    const g = c.map(p => at(p, 0)), t = c.map(p => at(p, H));
    m.shell([
      g, [g[0], g[1], t[1], t[0]], [g[1], g[2], t[2], M1, t[1]], [g[2], g[3], t[3], t[2]], [g[3], g[0], t[0], M3, t[3]],
      [t[0], t[1], M1, M3], [t[2], t[3], M3, M1],
    ], [wall, wall, wall, wall, wall, roof, roof]);

    // Roof slabs, out past the walls by the overhang at the eaves and the gable ends.
    const r = norm(sub(M1, M3));
    const slab = (A: V3, B: V3, C: V3, D: V3) => {
      const out = (p: V3, q: V3) => { const s = sub(p, q), h = Math.hypot(s[0], s[2]); return add(p, s, o / h); };
      const bottom = [add(out(A, D), r, -o), add(out(B, C), r, o), add(C, r, o), add(D, r, -o)];
      let n = norm(cross(sub(B, A), sub(D, A)));
      if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
      m.hexa(bottom, bottom.map(p => add(p, n, SLAB)), roof);
    };
    // Corners in the same order along the ridge for both slopes (A and D at the M3 end), or the
    // overhang pulls one slope's gable ends inwards.
    slab(t[0], t[1], M1, M3);
    slab(t[3], t[2], M1, M3);
    // A ridge cap closes the notch where the slabs meet.
    const R0 = add(M3, r, -o), ridgeLen = Math.hypot(M1[0] - M3[0], M1[2] - M3[2]) + 2 * o;
    const capW = SLAB * Math.sin(pitch) + 0.05;
    fbox(m, frame(R0, r), 0, ridgeLen, Hr - 0.05, Hr + SLAB / Math.cos(pitch) + 0.04, -capW, capW, roof);

    // Windows on every storey, fewer on interior sides; doors from the side roles.
    for (let i = 0; i < 4; i++) {
      const { F, L } = sideFrame(fp, i), role = sides[i], ds = doors(role, L);
      let n = Math.max(0, Math.floor((L - 0.8) / 2.6));
      if (role === 'interior') n = Math.floor(n / 2);
      for (let k = 0; k < storeys; k++) for (let j = 0; j < n; j++) {
        const u = (L * (j + 0.5)) / n, v = k * sh + 0.9;
        if (k === 0 && ds.some(d => Math.abs(d - u) < 1.4)) continue;
        fbox(m, F, u - 0.62, u + 0.62, v - 0.07, v + 1.37, 0, 0.03, TRIM);
        fbox(m, F, u - 0.55, u + 0.55, v, v + 1.3, 0, 0.05, GLASS, 'glass');
      }
      for (const u of ds) {
        const w = role === 'front' ? 0.55 : 0.47;
        fbox(m, F, u - w - 0.08, u + w + 0.08, 0, 2.2, 0, 0.03, TRIM);
        fbox(m, F, u - w, u + w, 0, 2.1, 0, 0.06, DOOR);
        if (plinth > 0.05) { // a stoop down to the ground, at most STOOP out
          const steps = Math.min(4, Math.max(1, Math.ceil(plinth / 0.18))), run = Math.min(0.3, STOOP / steps);
          for (let s = 0; s < steps; s++) fbox(m, F, u - w - 0.2, u + w + 0.2, -plinth, -plinth + (plinth * (steps - s)) / steps, s * run, (s + 1) * run, FOUNDATION);
        }
      }
    }
    return m.build();
  },
};
