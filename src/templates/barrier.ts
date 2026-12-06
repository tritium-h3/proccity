// barrier: a fence or a hedge on a thin footprint, a one-rule grammar. The footprint's width is clearance (the
// owner: nothing crowded against it), so a fence stands down its middle and a hedge fills it.

import { at, mid, sideLength } from './footprint.js';
import { fbox, frame, ModelBuilder } from './mesh.js';
import { choices } from './palette.js';
import type { Footprint, Template } from './types.js';
import type { Settings } from '../doc/types.js';

const WOODS: Record<string, number> = { cedar: 0x9b7653, grey: 0x8d8f8c, white: 0xeeeeea, black: 0x34363a };
const HEDGE = 0x557f3e;
const POST = 0.05, MAX_BAY = 2.4;

/** The centre line, from the middle of one short side to the other's, and the strip's width. */
function strip(fp: Footprint) {
  const long0 = sideLength(fp, 0) + sideLength(fp, 2) >= sideLength(fp, 1) + sideLength(fp, 3);
  const e1 = long0 ? 1 : 0, e3 = e1 + 2;
  const a = mid(fp[e3], fp[(e3 + 1) % 4]), b = mid(fp[e1], fp[(e1 + 1) % 4]);
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { a, L, e1, u: [(b[0] - a[0]) / L, 0, (b[1] - a[1]) / L] as [number, number, number], width: (sideLength(fp, e1) + sideLength(fp, e3)) / 2 };
}

export const barrier: Template = {
  id: 'barrier',
  // 2: compacted (hidden faces dropped, flat runs merged); it looks the same.
  version: 2,
  title: 'Fence or hedge',
  category: 'barrier',
  params: [
    { key: 'kind', label: 'Kind', type: 'choice', default: 'board', options: [{ value: 'board', label: 'Board fence' }, { value: 'rail', label: 'Rail fence' }, { value: 'hedge', label: 'Hedge' }] },
    { key: 'height', label: 'Height', type: 'number', min: 0.6, max: 2.4, step: 0.1, default: 1.8, unit: 'm' },
    { key: 'wood', label: 'Wood', type: 'choice', default: 'cedar', options: choices(WOODS), help: 'fences only' },
  ],
  sample: { width: 16, depth: 0.8 },
  // long and thin: along the front, then its width (clearance included)
  size: () => ({ width: [3, 60], depth: [0.2, 2] }),
  validate(_params, fp) {
    const { L, width } = strip(fp);
    if (L < 3 * width) return 'a barrier is a long thin strip (at least 3 times as long as it is wide)';
    if (width < 0.2) return 'too thin for a fence post (under 0.2 m)';
    return null;
  },
  height: ({ params: p }) => Number(p.height) + (p.kind === 'hedge' ? 0 : POST),
  start: 'barrier',
  rules: { barrier: (s, { m, params, plinth }) => draw(m, s.poly as Footprint, params, plinth) },
};

/** The one rule: a hedge filling the strip, or a fence down its middle. */
function draw(m: ModelBuilder, fp: Footprint, params: Settings, plinth: number) {
  const h = Number(params.height), { a, L, e1, u, width } = strip(fp);
  const F = frame(at(a, 0), u);
  if (params.kind === 'hedge') {
    // Fills the strip, narrowing towards a softened top: each top corner moves along its end
    // towards the end's middle (straight across would step off a slanted end).
    const top = fp.map((p, i) => {
      const e = i === e1 || i === (e1 + 1) % 4 ? e1 : (e1 + 2) % 4, q = mid(fp[e], fp[(e + 1) % 4]);
      return at([p[0] + (q[0] - p[0]) * 0.3, p[1] + (q[1] - p[1]) * 0.3], h);
    });
    m.hexa(fp.map(p => at(p, -plinth)), top, HEDGE);
    return;
  }
  const wood = WOODS[String(params.wood)] ?? WOODS.cedar, bays = Math.max(1, Math.ceil(L / MAX_BAY));
  const half = Math.min(POST, width / 2);
  // The ends may slant (up to 5° off square): keep everything clear of them.
  const e = (width / 2) * Math.tan((5 * Math.PI) / 180) + 1e-4, u0 = e, u1 = L - e;
  for (let k = 0; k <= bays; k++) {
    const x = u0 + ((u1 - u0) * k) / bays;
    fbox(m, F, Math.max(u0, x - half), Math.min(u1, x + half), -plinth, h + POST, -half, half, wood);
  }
  if (params.kind === 'rail') {
    for (const y of [h * 0.45, h * 0.9]) fbox(m, F, u0, u1, y - 0.05, y + 0.05, half, Math.min(width / 2, half + 0.04), wood);
  } else {
    fbox(m, F, u0, u1, -plinth + 0.05, h, -half * 0.4, half * 0.4, wood);
  }
}
