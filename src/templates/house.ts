// house: stories of walls under a roof, as a grammar. The house divides by height (foundation,
// body, roof space); the body sets back from the footprint to leave room for the eaves and any
// steps; each story is a shell of walls; each wall, by what it faces and the entrances on it,
// divides into bays of window, door or plain wall. The roof is a choice: gable, hip or mansard.
// Every piece stays within the footprint, eaves and steps included.

import { at, mid } from './footprint.js';
import { fbox, frame } from './mesh.js';
import { choices, DOOR, FOUNDATION, GLASS, TRIM } from './palette.js';
import { inset, outerSide, prism, setback, shapeFrame, sideAxes, shell, splitAlong, splitHeight } from './shape.js';
import type { BuildInput, Footprint, Opening, P2, RuleKit, Shape, Template, V3 } from './types.js';
import type { Settings } from '../doc/types.js';
import type { Size } from '../grammar/ops.js';

const WALLS: Record<string, number> = { white: 0xece8df, cream: 0xe6d9b8, sage: 0xa9b59a, blue: 0x8fa3b3, red: 0xa65446, gray: 0x9a9c99 };
const ROOFS: Record<string, number> = { charcoal: 0x45474b, brown: 0x6e5444, slate: 0x56636d, red: 0x8e4637, green: 0x4f6450 };
const GARAGE = 0xdedcd6, SERVICE = 0x6b6f75;
const SLAB = 0.18; // roof thickness (a gable's slabs; a hip's or mansard's fascia)
// The widest span under the ridge: about the deepest a real gable house gets (the owner raised it
// from 16 m, 2026-12-05). Over 24 m at 35° the roof alone is 8.4 m tall.
const MAX_SPAN = 24, MIN_SPAN = 3, MAX_RIDGE = 30;
/** the layer in front of a wall's face that trims, glass and doors stand out into */
const AIR = 0.06;
const WALL = 0.2;
const RISE = 0.18, RUN = 0.28, MAX_STEPS = 4;
const WINDOW_BAY = 1.5, DOOR_MARGIN = 0.25;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]); return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const num = (p: Settings, k: string) => Number(p[k]);

/** Steps up to a ground-floor entrance, if the ground falls far enough to need them. */
const steps = (plinth: number) => (plinth > 0.05 ? Math.min(MAX_STEPS, Math.max(1, Math.ceil(plinth / RISE))) : 0);
const stepped = (e: Opening) => e.kind !== 'vehicle' && e.low < 0.05;

const party = (s: { facing: string; distance: number }) => s.facing === 'neighbor' && s.distance < 0.01;
/** Which of the footprint's sides are eaves under a gable (the others are its ends). */
const eaveSide = (params: Settings, i: number) => i % 2 === (params.ridge === 'across' ? 1 : 0);
const gable = (params: Settings) => params.roof === 'gable';

/** How far the walls' line stands in from each side of the footprint: room for the eaves, or
 *  for steps where the side has a ground-floor entrance and the ground falls. Against a party
 *  wall the house is built to the line: a gable end there has no overhang at all, an eave just
 *  room for the slab's edge. */
function margins(sides: { facing: string; distance: number; entrances: Opening[] }[], params: Settings, plinth: number): number[] {
  // A gable's slabs reach past the overhang by their thickness; a hipped roof's edge is the
  // overhang (every side of it is an eave).
  const o = num(params, 'overhang'), eaves = Math.max(0, gable(params) ? o + SLAB + 0.02 - AIR : o - AIR), n = steps(plinth);
  return sides.map((s, i) => party(s)
    ? (gable(params) && eaveSide(params, i) ? Math.max(0, SLAB + 0.02 - AIR) : 0)
    : Math.max(eaves, n && s.entrances.some(stepped) ? n * RUN : 0));
}
/** The overhang over each side: none over a party wall. */
const overhangs = (sides: { facing: string; distance: number }[], params: Settings) => sides.map(s => (party(s) ? 0 : num(params, 'overhang')));

/** The gable's layout over the walls' faces `W`: corners rotated so side 0 (c0 → c1) is an eave. */
function layout(W: P2[], params: Settings, low: number) {
  const e = params.ridge === 'across' ? 1 : 0;
  const c = [0, 1, 2, 3].map(k => W[(e + k) % 4]);
  const m1 = mid(c[0], c[1]), m2 = mid(c[2], c[3]), halfSpan = Math.hypot(m1[0] - m2[0], m1[1] - m2[1]) / 2;
  const pitch = (num(params, 'pitch') * Math.PI) / 180, o = num(params, 'overhang');
  // The eaves line sits at the top of the body; the walls rise a little above it (a knee) so the
  // roof's underside meets them.
  const knee = o * Math.tan(pitch), plate = low + knee, Hr = plate + halfSpan * Math.tan(pitch);
  return { c, pitch, o, plate, Hr, top: Hr + SLAB / Math.cos(pitch) + 0.04 };
}

const bodyHeight = (p: Settings) => num(p, 'stories') * num(p, 'storyHeight');
/** A polygon moved in by a depth per side. */
const faces = (poly: P2[], ins: number | number[]) => setback({ poly, low: 0, high: 1, sides: poly.map(() => ({ facing: 'inside' as const, distance: 0, entrances: [] })) }, ins).core.poly;

const dist = (a: P2, b: P2) => Math.hypot(b[0] - a[0], b[1] - a[1]);
const rad = (deg: number) => (deg * Math.PI) / 180;

/** A hipped roof over a quad from height y: corners rotated so side 0 is along the ridge, and
 *  the ridge's ends (one apex when it's no longer than it is wide). Every slope is at `pitch`. */
function hipped(E: P2[], params: Settings, pitch: number, y: number) {
  const e = params.ridge === 'across' ? 1 : 0, c = [0, 1, 2, 3].map(k => E[(e + k) % 4]);
  const half = dist(mid(c[0], c[1]), mid(c[2], c[3])) / 2, m3 = mid(c[3], c[0]), m1 = mid(c[1], c[2]), L = dist(m3, m1);
  const H = y + half * Math.tan(pitch), apex = L <= 2 * half + 1e-3;
  const along = (p: P2, k: number): V3 => [p[0] + ((m1[0] - m3[0]) / L) * k, H, p[1] + ((m1[1] - m3[1]) / L) * k];
  const R3 = apex ? at(mid(m3, m1), H) : along(m3, half), R1 = apex ? R3 : along(m1, -half);
  return { c, R1, R3, H, apex };
}

/** The faces of a hipped roof's slopes, from its eaves ring at height y. */
function hipFaces(h: ReturnType<typeof hipped>, y: number): V3[][] {
  const t = h.c.map(p => at(p, y)), { R1, R3 } = h;
  return h.apex
    ? [[t[0], t[1], R3], [t[1], t[2], R3], [t[2], t[3], R3], [t[3], t[0], R3]]
    : [[t[0], t[1], R1, R3], [t[1], t[2], R1], [t[2], t[3], R3, R1], [t[3], t[0], R3]];
}

/** How far a mansard's lower slopes rise and reach in: its break height, kept low enough to leave
 *  some upper roof on a narrow house. */
function mansardBreak(E: P2[], params: Settings) {
  const lower = rad(num(params, 'lowerPitch')), least = Math.min(dist(mid(E[0], E[1]), mid(E[2], E[3])), dist(mid(E[1], E[2]), mid(E[3], E[0]))) / 2;
  const rise = Math.min(num(params, 'breakHeight'), 0.7 * least * Math.tan(lower));
  return { rise, reach: rise / Math.tan(lower) };
}

/** The eaves outline of a hip or mansard roof: the walls' faces out by each side's overhang. */
const eavesOf = (poly: P2[], wallLine: number[], overhangs: number[]) => faces(poly, wallLine.map((w, i) => w - overhangs[i]));

/** The top of the roof over the footprint, for the chosen form. */
function roofTop({ footprint, context, params, plinth }: BuildInput) {
  const sides = context.sides.map((x, i) => ({ ...x, entrances: context.entrances.filter(e => e.side === i) }));
  const wallLine = margins(sides, params, plinth).map(m => m + AIR), low = bodyHeight(params);
  if (gable(params)) return layout(faces(footprint, wallLine), params, low).top;
  const E = eavesOf(footprint, wallLine, overhangs(context.sides, params)), y = low + SLAB;
  if (params.roof === 'hip') return hipped(E, params, rad(num(params, 'hipPitch')), y).H;
  const { rise, reach } = mansardBreak(E, params);
  return hipped(faces(E, reach), params, rad(num(params, 'upperPitch')), y + rise).H;
}

/** The span square to the eaves, for side 0's ridge choice. */
function span(params: Settings, fp: Footprint) {
  const e = params.ridge === 'across' ? 1 : 0, c = [0, 1, 2, 3].map(k => fp[(e + k) % 4]);
  const dx = c[1][0] - c[0][0], dz = c[1][1] - c[0][1], L = Math.hypot(dx, dz);
  return (Math.abs((c[2][0] - c[0][0]) * dz - (c[2][1] - c[0][1]) * dx) + Math.abs((c[3][0] - c[0][0]) * dz - (c[3][1] - c[0][1]) * dx)) / (2 * L);
}

const wallColor = (p: Settings) => WALLS[String(p.wall)] ?? WALLS.white;
const roofColor = (p: Settings) => ROOFS[String(p.roofColor)] ?? ROOFS.charcoal;

/** The solid part of a bay behind its air layer. */
function body(s: Shape, k: RuleKit) {
  prism(k.m, inset(s, outerSide(s), AIR).back, wallColor(k.params));
}

export const house: Template = {
  id: 'house',
  // 1: gable-house 4 with its roof a choice (gable, hip, mansard).
  version: 1,
  title: 'House',
  category: 'building',
  params: [
    { key: 'stories', label: 'Stories', type: 'number', min: 1, max: 3, step: 1, default: 2 },
    { key: 'storyHeight', label: 'Story height', type: 'number', min: 2.6, max: 3.6, step: 0.1, default: 3, unit: 'm' },
    { key: 'wall', label: 'Walls', type: 'choice', default: 'white', options: choices(WALLS) },
    { key: 'roof', label: 'Roof', type: 'choice', default: 'gable', options: [
      { value: 'gable', label: 'Gable', weight: 3, params: [
        { key: 'pitch', label: 'Pitch', type: 'number', min: 15, max: 50, step: 1, default: 35, unit: '°' },
      ] },
      { value: 'hip', label: 'Hip', weight: 2, params: [
        { key: 'hipPitch', label: 'Pitch', type: 'number', min: 15, max: 40, step: 1, default: 28, unit: '°' },
      ] },
      { value: 'mansard', label: 'Mansard', weight: 1, params: [
        { key: 'lowerPitch', label: 'Lower pitch', type: 'number', min: 55, max: 80, step: 1, default: 70, unit: '°' },
        { key: 'upperPitch', label: 'Upper pitch', type: 'number', min: 10, max: 35, step: 1, default: 20, unit: '°' },
        { key: 'breakHeight', label: 'Break height', type: 'number', min: 1.6, max: 3.4, step: 0.1, default: 2.6, unit: 'm', help: 'how high the steep lower slopes rise' },
      ] },
    ] },
    { key: 'ridge', label: 'Ridge', type: 'choice', default: 'along', options: [{ value: 'along', label: 'Along side 1' }, { value: 'across', label: 'Across side 1' }] },
    { key: 'overhang', label: 'Roof overhang', type: 'number', min: 0, max: 0.8, step: 0.05, default: 0.4, unit: 'm' },
    { key: 'roofColor', label: 'Roof color', type: 'choice', default: 'charcoal', options: choices(ROOFS) },
  ],
  sample: { width: 12, depth: 9 },
  // The span's least is a little over MIN_SPAN: across a skewed footprint it's narrower than the
  // width by cos(skew).
  size: params => params.ridge === 'across'
    ? { width: [MIN_SPAN + 0.1, MAX_SPAN], depth: [4, MAX_RIDGE] }
    : { width: [4, MAX_RIDGE], depth: [MIN_SPAN + 0.1, MAX_SPAN] },
  validate(params, fp) {
    const s = span(params, fp);
    if (s > MAX_SPAN + 1e-6) return `too wide for one gable roof (${s.toFixed(1)} m under the ridge, at most ${MAX_SPAN})`;
    if (s < MIN_SPAN - 1e-6) return `too narrow for a gable roof (under ${MIN_SPAN} m under the ridge)`;
    return null;
  },
  height: roofTop,
  start: 'house',
  rules: {
    house(s, k) {
      const H = bodyHeight(k.params), ms = margins(s.sides, k.params, k.plinth);
      const sizes: Size[] = k.plinth > 0 ? [k.plinth, H, '1r'] : [H, '1r'];
      const pieces = splitHeight(s, sizes);
      if (k.plinth > 0) k.add('base', pieces.shift()!, { setback: ms });
      k.add('body', pieces[0], { setback: ms });
      k.add('roof', pieces[1], { wallLine: ms.map(m => m + AIR), overhangs: overhangs(s.sides, k.params) });
    },
    // Below the ground floor: a foundation under the walls, and steps up to the entrances.
    base(s, k) {
      const { ring, core } = setback(s, k.attr('setback') as number[]);
      ring.forEach(r => k.add('steps', r));
      k.add('foundation', core);
    },
    foundation: (s, k) => prism(k.m, s, FOUNDATION),
    steps(s, k) {
      const n = steps(k.plinth), { F, L } = shapeFrame(s, 0), { a, d, n: out } = sideAxes(s.poly, 0);
      // The ring piece's inner side: how deep it is, and its extent along the side.
      const q = [s.poly[2], s.poly[3]], depth = -((q[0][0] - a[0]) * out[0] + (q[0][1] - a[1]) * out[1]);
      const us = q.map(p => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]), lo = Math.max(0, Math.min(...us)), hi = Math.min(L, Math.max(...us));
      const run = Math.min(RUN, depth / Math.max(1, n));
      for (const e of s.sides[0].entrances) {
        if (!n || !stepped(e) || Math.abs(e.low - s.high) > 1e-6) continue;
        const u0 = Math.max(lo, e.left - 0.2), u1 = Math.min(hi, e.right + 0.2);
        for (let j = 0; j < n; j++) fbox(k.m, F, u0, u1, s.low, s.low + ((s.high - s.low) * (n - j)) / n, -depth + j * run, -depth + (j + 1) * run, FOUNDATION);
      }
    },
    // The walls' line, set back from the footprint; then the stories.
    body(s, k) {
      const { ring, core } = setback(s, k.attr('setback') as number[]);
      ring.forEach(r => k.add('void', r));
      const n = num(k.params, 'stories');
      splitHeight(core, Array(n).fill(num(k.params, 'storyHeight'))).forEach(st => k.add('story', st));
    },
    story(s, k) {
      const { walls, inner } = shell(s, AIR + WALL);
      walls.forEach(w => k.add('wall', w));
      k.add('void', inner);
    },
    // A wall divides into bays by what it faces: windows spaced evenly along it (the same on
    // every story), fewer facing a close neighbor, none against one; a door bay at each
    // entrance that starts on this story, replacing any window in its way.
    wall(s, k) {
      const side = s.sides[0], L = sideAxes(s.poly, 0).L;
      // No windows within a meter of a neighbor (a party wall), half as many within 2.5 m.
      const near = side.facing === 'neighbor' ? side.distance : Infinity;
      let n = near < 1 ? 0 : Math.max(0, Math.floor((L - 0.8) / 2.6));
      if (near < 2.5) n = Math.floor(n / 2);
      const doors = side.entrances.filter(e => e.low >= s.low - 1e-6 && e.low < s.high - 1e-6)
        .map(e => [Math.max(0, e.left - DOOR_MARGIN), Math.min(L, e.right + DOOR_MARGIN)] as [number, number]);
      const features: { span: [number, number]; rule: string }[] = [];
      for (const span of doors) {
        const last = features.at(-1);
        if (last && span[0] < last.span[1]) last.span[1] = Math.max(last.span[1], span[1]);
        else features.push({ span, rule: 'door-bay' });
      }
      for (let j = 0; j < n; j++) {
        const c = (L * (j + 0.5)) / n, span: [number, number] = [c - WINDOW_BAY / 2, c + WINDOW_BAY / 2];
        if (span[0] < 0 || span[1] > L || doors.some(([l, r]) => span[0] < r && l < span[1])) continue;
        features.push({ span, rule: 'window-bay' });
      }
      features.sort((x, y) => x.span[0] - y.span[0]);
      const sizes: number[] = [], rules: string[] = [];
      let cursor = 0;
      for (const f of features) {
        if (f.span[0] > cursor + 1e-6) { sizes.push(f.span[0] - cursor); rules.push('plain-bay'); }
        sizes.push(f.span[1] - Math.max(cursor, f.span[0])); rules.push(f.rule);
        cursor = f.span[1];
      }
      if (L > cursor + 1e-6 || !sizes.length) { sizes.push(L - cursor); rules.push('plain-bay'); }
      splitAlong(s, 0, sizes).forEach((b, i) => k.add(rules[i], b));
    },
    'plain-bay': body,
    'window-bay'(s, k) {
      body(s, k);
      const { F, L } = shapeFrame(s, outerSide(s)), c = L / 2, v = s.low + 0.9;
      fbox(k.m, F, c - 0.62, c + 0.62, v - 0.07, v + 1.37, -AIR, -AIR + 0.03, TRIM);
      fbox(k.m, F, c - 0.55, c + 0.55, v, v + 1.3, -AIR, -AIR + 0.05, GLASS, 'glass');
    },
    // Each entrance's door, by kind: a main entrance gets a wider surround and a transom.
    'door-bay'(s, k) {
      body(s, k);
      const o = outerSide(s), { F } = shapeFrame(s, o);
      for (const e of s.sides[o].entrances) {
        if (e.low < s.low - 1e-6 || e.low >= s.high - 1e-6) continue;
        const top = Math.min(e.high, s.high - 0.12);
        const w = e.main ? 0.14 : e.kind === 'service' ? 0.05 : 0.08;
        fbox(k.m, F, e.left - w, e.right + w, e.low, top + w, -AIR, -AIR + 0.03, TRIM);
        fbox(k.m, F, e.left, e.right, e.low, top, -AIR, -AIR + 0.05, e.kind === 'vehicle' ? GARAGE : e.kind === 'service' ? SERVICE : DOOR);
        if (e.main && e.kind === 'pedestrian' && top + w + 0.45 < s.high)
          fbox(k.m, F, e.left, e.right, top + w + 0.04, top + w + 0.36, -AIR, -AIR + 0.05, GLASS, 'glass');
      }
    },
    // The roof space goes to the roof the description chose.
    roof: { choose: 'roof' },
    // Walls rising to the gable ends, the roof planes, and slabs out over the eaves: all within
    // the roof's space, which reaches to the footprint.
    gable(s, k) {
      const ins = k.attr('wallLine') as number[], oh = k.attr('overhangs') as number[], e = k.params.ridge === 'across' ? 1 : 0;
      const { c, pitch, plate, Hr } = layout(faces(s.poly, ins), k.params, s.low);
      const wall = wallColor(k.params), roof = roofColor(k.params), m = k.m;
      const M1 = at(mid(c[1], c[2]), Hr), M3 = at(mid(c[3], c[0]), Hr);
      const g = c.map(p => at(p, s.low)), t = c.map(p => at(p, plate));
      // With no overhang there's no knee: the gable ends rise straight from the body.
      m.shell(plate - s.low > 1e-6
        ? [g, [g[0], g[1], t[1], t[0]], [g[1], g[2], t[2], M1, t[1]], [g[2], g[3], t[3], t[2]], [g[3], g[0], t[0], M3, t[3]], [t[0], t[1], M1, M3], [t[2], t[3], M3, M1]]
        : [t, [t[1], t[2], M1], [t[3], t[0], M3], [t[0], t[1], M1, M3], [t[2], t[3], M3, M1]],
      plate - s.low > 1e-6 ? [wall, wall, wall, wall, wall, roof, roof] : [wall, wall, wall, roof, roof]);
      // Slabs out past the walls by each side's overhang: at the eaves (down to the body's top)
      // and the gable ends. Corners in the same order along the ridge for both slopes (A and D at
      // the M3 end), or the overhang pulls one slope's gable ends inwards.
      const r = norm(sub(M1, M3)), o3 = oh[(e + 3) % 4], o1 = oh[(e + 1) % 4];
      const slab = (A: V3, B: V3, C: V3, D: V3, o: number) => {
        const out = (p: V3, q: V3) => { const v = sub(p, q), h = Math.hypot(v[0], v[2]); return add(p, v, o / h); };
        const bottom = [add(out(A, D), r, -o3), add(out(B, C), r, o1), add(C, r, o1), add(D, r, -o3)];
        let n = norm(cross(sub(B, A), sub(D, A)));
        if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
        m.hexa(bottom, bottom.map(p => add(p, n, SLAB)), roof);
      };
      // An eave with no overhang (over a party wall) starts at the walls' top.
      slab(t[0], t[1], M1, M3, oh[e]);
      slab(t[3], t[2], M1, M3, oh[(e + 2) % 4]);
      // A ridge cap closes the notch where the slabs meet.
      const R0 = add(M3, r, -o3), ridgeLen = Math.hypot(M1[0] - M3[0], M1[2] - M3[2]) + o3 + o1;
      const capW = SLAB * Math.sin(pitch) + 0.05;
      fbox(m, frame(R0, r), 0, ridgeLen, Hr - 0.05, Hr + SLAB / Math.cos(pitch) + 0.04, -capW, capW, roof);
    },
    // One closed solid out to the eaves: a soffit, a fascia SLAB deep, and four slopes at one
    // pitch meeting in a ridge (or an apex).
    hip(s, k) {
      const E = eavesOf(s.poly, k.attr('wallLine') as number[], k.attr('overhangs') as number[]), y = s.low + SLAB;
      const h = hipped(E, k.params, rad(num(k.params, 'hipPitch')), y);
      k.m.shell([...fascia(h.c, s.low, y), ...hipFaces(h, y)], roofColor(k.params));
    },
    // The same, with steep lower slopes up to the break, and a shallow hip above.
    mansard(s, k) {
      const E = eavesOf(s.poly, k.attr('wallLine') as number[], k.attr('overhangs') as number[]), y = s.low + SLAB;
      const { rise, reach } = mansardBreak(E, k.params), B = faces(E, reach);
      const h = hipped(B, k.params, rad(num(k.params, 'upperPitch')), y + rise);
      // the eaves in the same rotation as the upper hip's corners
      const e = k.params.ridge === 'across' ? 1 : 0, c = [0, 1, 2, 3].map(j => at(E[(e + j) % 4], y)), b = h.c.map(p => at(p, y + rise));
      const lower = c.map((p, i) => [p, c[(i + 1) % 4], b[(i + 1) % 4], b[i]]);
      k.m.shell([...fascia(h.c.map((_, j) => E[(e + j) % 4]), s.low, y), ...lower, ...hipFaces(h, y + rise)], roofColor(k.params));
    },
  },
};

/** A roof's soffit (its underside, at y0) and its fascia up to y1, round the eaves `c`. */
function fascia(c: P2[], y0: number, y1: number): V3[][] {
  const g = c.map(p => at(p, y0)), t = c.map(p => at(p, y1));
  return [g, ...g.map((p, i) => [p, g[(i + 1) % g.length], t[(i + 1) % t.length], t[i]])];
}
