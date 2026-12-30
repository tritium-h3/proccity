// barrier: a fence or a hedge on a strip along a lot line, one level. A fence stands on the line, the strip's side that isn't
// `inside` (else its longest), and the rest of the strip is clearance (the owner: nothing crowded against it); a hedge
// fills it. The ends may slant, where two strips meet at a corner: everything drawn is cut to the strip, so fences meet there
// exactly. Drawn in bays, each closed, so that it can follow the ground (`bentTo`).

import { choice, number } from './entries.js';
import type { ModelBuilder } from './mesh.js';
import { clip, isEmpty, outerSide, prism, sideAxes } from './shape.js';
import type { Detail, Entry, Level, P2, Shape, Start } from './types.js';

const WOODS: Record<string, number> = { cedar: 0x9b7653, gray: 0x8d8f8c, white: 0xeeeeea, black: 0x34363a };
const HEDGE = 0x557f3e;
/** a post's width, its boards' thickness and how far into the post they are, a rail's height, m */
const POST = 0.1, BOARD = 0.04, RAIL = 0.1, MAX_BAY = 2.4, CAP = 0.05;

const dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];
const neg = (a: P2): P2 => [-a[0], -a[1]];

/** The line a strip runs along (its side `i`, from `a` along `d`), how far it goes, and how wide the strip is. */
export function lineOf(s: Shape) {
  const i = outerSide(s), { a, d, n, L } = sideAxes(s.poly, i < 0 ? 0 : i);
  return { a, d, n, L, width: Math.max(...s.poly.map(p => dot(a, n) - dot(p, n))) };
}
/** How many bays a fence this long has. */
export const baysOf = (L: number) => Math.max(1, Math.ceil(L / MAX_BAY));

/** A model of a barrier standing on the ground: each point raised by the ground's height on its line, given at both ends of every
 *  bay (`ground`, evenly spaced) and straight between. */
export function bentTo(positions: ArrayLike<number>, s: Shape, ground: number[]): Float32Array {
  const { a, d, L } = lineOf(s), out = Float32Array.from(positions), n = ground.length - 1;
  for (let k = 0; k < out.length; k += 3) {
    const t = Math.min(n, Math.max(0, ((dot([out[k], out[k + 2]], d) - dot(a, d)) / L) * n)), j = Math.min(n - 1, Math.floor(t));
    out[k + 1] += n ? ground[j] + (ground[j + 1] - ground[j]) * (t - j) : ground[0] ?? 0;
  }
  return out;
}

export const barrierStart: Start = {
  level: 'barrier',
  title: 'Fence or hedge',
  category: 'barrier',
  // long and thin: along the front, then its width (clearance included)
  sample: { width: 16, depth: 0.8, height: 2 },
  ranges: { width: [3, 60], depth: [0.2, 2], height: [0.7, 3] },
};

export const barrierDecisions: Entry[] = [
  choice('barrier.kind', 'Kind', ['board', 'rail', 'hedge'], { setAt: 'layout', help: 'What marks the lot line: a board fence, a rail fence or a hedge' }),
  number('barrier.height', 'Height', [0.6, 2.4], 0.1, 'm', { setAt: 'layout', help: 'How tall the fence or hedge is' }),
  choice('barrier.wood', 'Wood', Object.keys(WOODS), { setAt: 'layout', help: 'The color of a fence\u2019s wood' }),
];

export const barrierLevels: Record<string, Level> = {
  barrier(s, k) {
    const { L, width } = lineOf(s);
    if (L < width) k.refuse('a barrier is a strip, longer than it is wide');
    if (width < 0.2) k.refuse('too thin for a fence post (under 0.2 m)');
    const kind = String(k.decide('barrier.kind', { values: [{ value: 'board', weight: 2 }, { value: 'rail', weight: 1 }, { value: 'hedge', weight: 1 }] }));
    // within the volume: a fence's posts stand a little above its boards
    const top = s.high - (kind === 'hedge' ? 0 : CAP);
    const h = Number(k.decide('barrier.height', { min: 0.6, max: Math.floor(Math.min(2.4, top) * 10 + 1e-9) / 10, step: 0.1, fallback: 1.8 }));
    const wood = kind === 'hedge' ? '' : String(k.decide('barrier.wood', { values: Object.keys(WOODS).map(value => ({ value })) }));
    draw(k.m, s, kind, h, WOODS[wood] ?? WOODS.cedar, k.plinth, k.detail);
  },
};

function draw(m: ModelBuilder, s: Shape, kind: string, h: number, color: number, plinth: number, detail: Detail) {
  const { a, d, n, L, width } = lineOf(s), bays = baysOf(L), from = dot(a, d), out = dot(a, n);
  /** what of the strip lies so far along the line and so far in from it */
  const part = (x: Shape, u0: number, u1: number, in0: number, in1: number): Shape => {
    for (const [g, c] of [[neg(d), -(from + u0)], [d, from + u1], [n, out - in0], [neg(n), in1 - out]] as [P2, number][]) if (!isEmpty(x)) x = clip(x, g, c);
    return x;
  };
  const at = (k: number) => (L * k) / bays;
  for (let k = 0; k < bays; k++) {
    // (the first and last reach past the line's ends, to the strip's own)
    const bay = part(s, k ? at(k) : -width, k + 1 < bays ? at(k + 1) : L + width, 0, width);
    if (isEmpty(bay)) continue;
    if (kind === 'hedge') hedge(m, bay, h, plinth, n, out, width);
    else if (kind === 'rail') for (const y of [h * 0.45, h * 0.9]) prism(m, part(bay, -width, L + width, (POST - BOARD) / 2, (POST + BOARD) / 2), color, 'solid', y - RAIL / 2, y + RAIL / 2);
    else prism(m, part(bay, -width, L + width, (POST - BOARD) / 2, (POST + BOARD) / 2), color, 'solid', -plinth, h);
  }
  if (kind === 'hedge' || detail === 'coarse') return;
  for (let k = 0; k <= bays; k++) {
    const u = Math.min(L - POST, Math.max(0, at(k) - POST / 2));
    prism(m, part(s, k ? u : -width, k < bays ? u + POST : L + width, 0, POST), color, 'solid', -plinth, h + CAP);
  }
}

/** A stretch of hedge, narrowing towards a softened top: each top corner moves along the end it's on, towards its middle. */
function hedge(m: ModelBuilder, bay: Shape, h: number, plinth: number, n: P2, out: number, width: number) {
  const deep = bay.poly.map(p => out - dot(p, n)), ends = bay.poly.length === 4 && deep.every(x => x < 1e-3 || x > width - 1e-3);
  if (!ends) { prism(m, bay, HEDGE, 'solid', -plinth, h); return; }
  const top = bay.poly.map((p, i): [number, number, number] => {
    // the corner across the strip from it: the neighbor at the other depth
    const q = [bay.poly[(i + 1) % 4], bay.poly[(i + 3) % 4]][Math.abs(deep[(i + 1) % 4] - deep[i]) > width / 2 ? 0 : 1];
    return [p[0] + (q[0] - p[0]) * 0.15, h, p[1] + (q[1] - p[1]) * 0.15];
  });
  m.hexa(bay.poly.map(p => [p[0], -plinth, p[1]]), top, HEDGE);
}
