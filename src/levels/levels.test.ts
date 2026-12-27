import { isLevel } from './city.js';
import { beforeEach, describe, expect, it } from 'vitest';
import { build, derive, isName, levelOf, makerOf, MAX_ATTEMPTS, nodes, Refusal, type DerivationNode } from './derive.js';
import { checkDescription } from './descriptions.js';
import { givenFrom } from './given.js';
import { LEVELS, STARTS } from './library.js';
import { groundOf } from './layout.js';
import { checkFootprint, sampleFootprint, sideLength } from './footprint.js';
import { FINGERPRINTS } from './fingerprints.js';
import { area, inset, overlap, partsOf, sideAxes, splitAlong, startShape, volume } from './shape.js';
import { group } from './compound.js';
import type { BuildInput, Context, Decisions, Description, Entrance, Footprint, Level, Model, P2, Shape, Start } from './types.js';

const door = (fp: Footprint, side: number, at: number, w: number, kind: Entrance['kind'] = 'pedestrian', main = false): Entrance[] => {
  const L = sideLength(fp, side);
  return L < w + 1 ? [] : [{ side, left: L * at - w / 2, right: L * at + w / 2, low: 0, high: kind === 'vehicle' ? 2.3 : 2.1, kind, main }];
};
/** A house on a street with neighbors either side and behind, its main door facing the street. */
const plain = (fp: Footprint): Context => ({
  sides: [{ facing: 'street-L', distance: 6 }, { facing: 'neighbor', distance: 2 }, { facing: 'neighbor', distance: 12 }, { facing: 'neighbor', distance: 2 }],
  entrances: door(fp, 0, 0.5, 1, 'pedestrian', true),
});
/** A corner lot: a second street on side 1, with the garage on it; a back door. */
const corner = (fp: Footprint): Context => ({
  sides: [{ facing: 'street-L', distance: 6 }, { facing: 'street-L', distance: 3 }, { facing: 'neighbor', distance: 10 }, { facing: 'neighbor', distance: 2 }],
  entrances: [...door(fp, 0, 0.5, 1, 'pedestrian', true), ...door(fp, 1, 0.6, 2.6, 'vehicle'), ...door(fp, 2, 0.3, 0.9)],
});
/** A town-core row: built to the sidewalk, party walls either side. */
const row = (fp: Footprint): Context => ({
  sides: [{ facing: 'street-C', distance: 0 }, { facing: 'neighbor', distance: 0 }, { facing: 'neighbor', distance: 6 }, { facing: 'neighbor', distance: 0 }],
  entrances: door(fp, 0, 0.3, 1.2, 'pedestrian', true),
});

/** A seeded stream, for drawing decisions as a generator would. */
const stream = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);

/** Inputs per starting level: its fallbacks on plain, corner and row lots (flat, skewed, on a plinth),
 *  stored decisions that pick each style, and generated draws. The first four are fingerprinted. */
function cases(t: Start): { name: string; input: BuildInput }[] {
  const fp = sampleFootprint(t.sample.width, t.sample.depth), skewed = sampleFootprint(t.sample.width, t.sample.depth, 5), H = t.sample.height;
  const on = (footprint: Footprint, context: Context, plinth = 0, decisions: Decisions = {}, rng?: () => number, height = H): BuildInput =>
    ({ footprint, context, height, plinth, decisions, rng });
  const all = [
    { name: 'fallbacks', input: on(fp, plain(fp)) },
    { name: 'skewed corner on a plinth', input: on(skewed, corner(skewed), 0.7) },
    { name: 'town-core row', input: on(fp, row(fp)) },
    { name: 'second empire', input: on(fp, plain(fp), 0, { 'building.style': 'second-empire' }) },
    { name: 'town-core row, skewed, on a plinth', input: on(skewed, row(skewed), 0.4) },
    { name: 'steep ground', input: on(skewed, corner(skewed), 2.5) },
    { name: 'craftsman hip, ridge across', input: on(skewed, corner(skewed), 0.3, { 'building.style': 'craftsman', 'roof.form': 'hip', 'roof.ridge': 'across' }) },
    { name: 'southwestern', input: on(fp, plain(fp), 0, { 'building.style': 'southwestern' }) },
    // buildings that aren't houses (other starts ignore the zone)
    { name: 'shops and apartments in a row', input: on(fp, row(fp), 0, { 'block.zone': 'HCR' }) },
    { name: 'shops and offices on a corner, on a plinth', input: on(skewed, corner(skewed), 0.7, { 'block.zone': 'HCO' }) },
    { name: 'a store', input: on(fp, plain(fp), 0.3, { 'block.zone': 'LC' }) },
    { name: 'a garage', input: on(fp, corner(fp), 0, { 'building.role': 'garage' }) },
    { name: 'a tower', input: on(fp, corner(fp), 0, { 'block.zone': 'UCOR' }, undefined, 45) },
  ];
  const zones = ['HCR', 'HO', 'MR', 'MCO', 'UO', 'LO'];
  zones.forEach((zone, j) => all.push({ name: `draw ${20 + j}`, input: on(j % 2 ? fp : skewed, [plain, corner, row][j % 3](j % 2 ? fp : skewed), (j % 3) * 0.4, { 'block.zone': zone }, stream(20 + j), 8 + 4 * j) }));
  for (let seed = 1; seed <= 12; seed++) {
    const ctx = [plain, corner, row][seed % 3];
    all.push({ name: `draw ${seed}`, input: on(seed % 2 ? fp : skewed, ctx(seed % 2 ? fp : skewed), (seed % 4) * 0.3, {}, stream(seed)) });
  }
  return all;
}

/** FNV-1a over positions (to 0.1 mm), colours and materials. */
function fingerprint(m: Model): string {
  let h = 0x811c9dc5;
  const mix = (x: number) => { h ^= x & 0xffff; h = Math.imul(h, 0x01000193); h ^= x >>> 16; h = Math.imul(h, 0x01000193); };
  for (const v of m.positions) mix(Math.round(v * 1e4));
  for (const c of m.colours) mix(c);
  for (const k of m.materials) mix(k);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Every directed edge is matched by its reverse (closed shells), and every connected piece
 *  encloses positive volume (faces point outwards). */
function closedAndOutward(m: Model): string | null {
  const p = m.positions, n = p.length / 9;
  const key = (t: number, k: number) => `${p[t * 9 + k * 3]},${p[t * 9 + k * 3 + 1]},${p[t * 9 + k * 3 + 2]}`;
  const directed = new Map<string, number>(), owner = new Map<string, number[]>();
  const parent = [...Array(n).keys()];
  const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
  for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
    const a = key(t, k), b = key(t, (k + 1) % 3);
    if (a === b) return `triangle ${t} is degenerate`;
    directed.set(`${a}>${b}`, (directed.get(`${a}>${b}`) ?? 0) + 1);
    const u = a < b ? `${a}|${b}` : `${b}|${a}`;
    const list = owner.get(u) ?? [];
    for (const o of list) parent[find(o)] = find(t);
    list.push(t); owner.set(u, list);
  }
  for (const [e, c] of directed) {
    const [a, b] = e.split('>');
    if ((directed.get(`${b}>${a}`) ?? 0) !== c) return `edge ${e} is open or doubled`;
  }
  const vol = new Map<number, number>();
  for (let t = 0; t < n; t++) {
    const o = t * 9, [ax, ay, az, bx, by, bz, cx, cy, cz] = p.subarray(o, o + 9);
    const v = (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
    vol.set(find(t), (vol.get(find(t)) ?? 0) + v);
  }
  for (const [, v] of vol) if (!(v > 0)) return `a piece encloses ${v} m³`;
  return null;
}

/** Each rule's pieces lie within its shape, don't overlap one another, and fill it (a compound by
 *  its parts). */
function tiling(tree: DerivationNode): string | null {
  const polys = (s: DerivationNode['shape']) => partsOf(s).map(p => p.poly);
  const shared = (a: DerivationNode['shape'], b: DerivationNode['shape']) => {
    let t = 0;
    for (const p of polys(a)) for (const q of polys(b)) t += overlap(p, q);
    return t;
  };
  const flat = (s: DerivationNode['shape']) => polys(s).reduce((t, p) => t + area(p), 0);
  for (const n of nodes(tree)) {
    if (!n.children.length) continue;
    const ps = n.children.map(c => c.shape), where = `${n.rule} → ${n.children.map(c => c.rule).join(', ')}`;
    for (const p of ps) {
      if (Math.abs(shared(p, n.shape) - flat(p)) > 1e-6 || p.low < n.shape.low - 1e-9 || p.high > n.shape.high + 1e-9) return `${where}: a piece reaches outside`;
    }
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const h = Math.min(ps[i].high, ps[j].high) - Math.max(ps[i].low, ps[j].low);
      if (h > 1e-9 && shared(ps[i], ps[j]) * h > 1e-6) return `${where}: pieces ${i} and ${j} overlap`;
    }
    const sum = ps.reduce((t, p) => t + volume(p), 0);
    if (Math.abs(sum - volume(n.shape)) > 1e-6 * Math.max(1, volume(n.shape))) return `${where}: pieces fill ${sum} of ${volume(n.shape)} m³`;
  }
  return null;
}

/** Every terminal's triangles lie within its shape (a compound: within one of its parts). */
function drawsWithin(tree: DerivationNode, m: Model): string | null {
  for (const n of nodes(tree)) {
    const { low, high } = n.shape, polys = partsOf(n.shape).map(p => p.poly);
    for (let t = n.tris[0]; t < n.tris[1]; t++) {
      // a triangle lies within a convex part if all its corners do
      const pts = [0, 1, 2].map(k => [m.positions[t * 9 + k * 3], m.positions[t * 9 + k * 3 + 1], m.positions[t * 9 + k * 3 + 2]]);
      for (const [, y] of pts) if (y < low - 1e-4 || y > high + 1e-4) return `${n.rule}: a point at y ${y} outside ${low}–${high}`;
      const outside = (poly: P2[]) => Math.max(...pts.map(([x, , z]) => Math.max(...poly.map((_, i) => {
        const { a, n: out } = sideAxes(poly, i);
        return (x - a[0]) * out[0] + (z - a[1]) * out[1];
      }))));
      const best = Math.min(...polys.map(outside));
      if (best > 1e-4) return `${n.rule}: a triangle ${best.toFixed(4)} m outside its shape`;
    }
  }
  return null;
}

/** What a ray from outside sees first, as a renderer culling back faces would: the distance and
 *  colour of the nearest triangle facing it, or null. */
function firstHit(m: Model, o: number[], d: number[]): [number, number] | null {
  const p = m.positions;
  let best: [number, number] | null = null;
  for (let t = 0; t < m.colours.length; t++) {
    const k = t * 9;
    const e1 = [p[k + 3] - p[k], p[k + 4] - p[k + 1], p[k + 5] - p[k + 2]], e2 = [p[k + 6] - p[k], p[k + 7] - p[k + 1], p[k + 8] - p[k + 2]];
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] >= 0) continue; // back face
    const q = [d[1] * e2[2] - d[2] * e2[1], d[2] * e2[0] - d[0] * e2[2], d[0] * e2[1] - d[1] * e2[0]];
    const det = e1[0] * q[0] + e1[1] * q[1] + e1[2] * q[2], s = [o[0] - p[k], o[1] - p[k + 1], o[2] - p[k + 2]];
    const u = (s[0] * q[0] + s[1] * q[1] + s[2] * q[2]) / det;
    if (u < 0 || u > 1) continue;
    const r = [s[1] * e1[2] - s[2] * e1[1], s[2] * e1[0] - s[0] * e1[2], s[0] * e1[1] - s[1] * e1[0]];
    const v = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / det;
    if (v < 0 || u + v > 1) continue;
    const dist = (e2[0] * r[0] + e2[1] * r[1] + e2[2] * r[2]) / det;
    if (dist > 0 && (!best || dist < best[0])) best = [dist, m.colours[t]];
  }
  return best;
}

/** The share of rays, from all round, that see something different in the two models. */
function looksDifferent(a: Model, b: Model, rays = 1500): number {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < a.positions.length; i++) { lo[i % 3] = Math.min(lo[i % 3], a.positions[i]); hi[i % 3] = Math.max(hi[i % 3], a.positions[i]); }
  const c = lo.map((x, i) => (x + hi[i]) / 2), R = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]);
  let seed = 12345, differ = 0;
  const rnd = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
  for (let i = 0; i < rays; i++) {
    const z = rnd() * 2 - 1, th = rnd() * Math.PI * 2, rr = Math.sqrt(1 - z * z);
    const o = [c[0] + R * rr * Math.cos(th), c[1] + R * z, c[2] + R * rr * Math.sin(th)];
    const target = lo.map((x, k) => x + rnd() * (hi[k] - x)), d0 = target.map((x, k) => x - o[k]), L = Math.hypot(d0[0], d0[1], d0[2]);
    const d = d0.map(x => x / L), ha = firstHit(a, o, d), hb = firstHit(b, o, d);
    if (!ha !== !hb || (ha && hb && (Math.abs(ha[0] - hb[0]) > 1e-3 || ha[1] !== hb[1]))) differ++;
  }
  return differ / rays;
}

/** Corners lying inside another triangle's edge (where a crack can open). */
function tJunctions(m: Model): number {
  const p = m.positions, pts = new Map<string, number[]>();
  for (let i = 0; i < p.length; i += 3) pts.set(`${p[i].toFixed(4)},${p[i + 1].toFixed(4)},${p[i + 2].toFixed(4)}`, [p[i], p[i + 1], p[i + 2]]);
  const all = [...pts.values()];
  let n = 0;
  for (let t = 0; t < m.colours.length; t++) for (let e = 0; e < 3; e++) {
    const a = t * 9 + e * 3, b = t * 9 + ((e + 1) % 3) * 3, d = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
    for (const q of all) {
      const w = [q[0] - p[a], q[1] - p[a + 1], q[2] - p[a + 2]], s = (w[0] * d[0] + w[1] * d[1] + w[2] * d[2]) / L2;
      if (s <= 1e-4 || s >= 1 - 1e-4) continue;
      if (Math.hypot(w[0] - s * d[0], w[1] - s * d[1], w[2] - s * d[2]) < 1e-4) n++;
    }
  }
  return n;
}

describe.each(STARTS.map(t => [t.level, t] as const))('%s', (_id, t) => {
  // fresh each time: a case's stream is used up by a build
  const fresh = () => cases(t);
  let cs = fresh();
  beforeEach(() => { cs = fresh(); });

  it('has cases that build', () => {
    for (const c of cs) expect(() => derive(t.level, c.input), c.name).not.toThrow();
  });

  it('rebuilds the same from the decisions it recorded', () => {
    for (const c of cs) {
      const first = derive(t.level, c.input), again = derive(t.level, { ...c.input, rng: undefined, decisions: first.decisions });
      expect(fingerprint(again.model), c.name).toBe(fingerprint(first.model));
      expect(again.decisions, c.name).toEqual(first.decisions);
    }
  });

  it('is deterministic', () => {
    for (const c of cs) {
      const again = { ...c.input, rng: c.input.rng && stream(Number(c.name.split(' ')[1])) };
      expect(fingerprint(build(t.level, c.input)), c.name).toBe(fingerprint(build(t.level, again)));
    }
  });

  it('builds closed shells with faces pointing outwards', () => {
    for (const c of cs) {
      const { raw } = derive(t.level, c.input);
      expect(raw.colours.length, c.name).toBeGreaterThan(0);
      expect(closedAndOutward(raw), c.name).toBeNull();
    }
  });

  it('stays within its footprint and height', () => {
    for (const { name, input } of cs) {
      const m = build(t.level, input), fp = input.footprint, reach = 0, top = input.height;
      for (let i = 0; i < m.positions.length; i += 3) {
        const x = m.positions[i], y = m.positions[i + 1], z = m.positions[i + 2];
        expect(y, name).toBeGreaterThanOrEqual(-input.plinth - 1e-4);
        expect(y, name).toBeLessThanOrEqual(top + 1e-4);
        for (let s = 0; s < 4; s++) {
          const a = fp[s], b = fp[(s + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const out = ((x - a[0]) * -(b[1] - a[1]) + (z - a[1]) * (b[0] - a[0])) / L;
          expect(out, `${name}: side ${s}`).toBeLessThanOrEqual(reach + 1e-3);
        }
      }
    }
  });

  it('derives by tiling: each rule\'s pieces tile its shape, each terminal draws within its own', () => {
    for (const { name, input } of cs) {
      const { raw, tree } = derive(t.level, input);
      expect(tiling(tree), name).toBeNull();
      expect(drawsWithin(tree, raw), name).toBeNull();
    }
  });

  it('compacts to a model that looks the same, with fewer triangles and no new cracks', () => {
    for (const { name, input } of cs.slice(0, 7)) {
      const { model, raw } = derive(t.level, input);
      expect(model.colours.length, name).toBeLessThanOrEqual(raw.colours.length);
      expect(looksDifferent(raw, model), name).toBeLessThan(0.002);
      expect(tJunctions(model), name).toBeLessThanOrEqual(tJunctions(raw));
    }
  });

  it('matches its fingerprints (a changed model is recorded on purpose)', () => {
    const got = cs.slice(0, 4).map(c => [`${t.level}/${c.name}`, fingerprint(build(t.level, c.input))]);
    // PRINT_FINGERPRINTS=1 npx vitest run src/levels prints the lines to record.
    if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.PRINT_FINGERPRINTS) console.log(got.map(([k, f]) => `  '${k}': '${f}',`).join('\n'));
    for (const [k, f] of got) expect(f, `${k}: if the change is meant, record it in fingerprints.ts`).toBe(FINGERPRINTS[k]);
  });
});

describe('buildings that aren\'t houses', () => {
  const fp = sampleFootprint(24, 18);
  /** An L inside the footprint: the left half and the right half's front, as lot layout groups them. */
  const ell = (): Shape => {
    const s0 = startShape(fp, plain(fp), 0, 12), [left, right] = splitAlong(s0, 0, ['1r', '1r']);
    const { front } = inset(right, right.sides.findIndex(x => x.facing === 'street-L'), 8);
    const out = (x: Shape): Shape => ({ ...x, sides: x.sides.map(d => (d.facing === 'inside' ? { facing: 'neighbor' as const, distance: 5, entrances: [] } : d)) });
    const g = group([out(left), out(front)]);
    if (!g.parts) throw new Error('not a compound');
    return g;
  };
  const on = (zone: string, rng?: () => number): BuildInput => ({ footprint: fp, context: plain(fp), shape: ell(), height: 12, plinth: 0.5, decisions: {}, given: { 'block.zone': zone }, rng });

  it('stacks a compound part by part: closed, tiled, within its shape, no windows where the parts meet', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const { raw, tree } = derive('building', on(['MR', 'HCO', 'MCR'][seed % 3], stream(seed)));
      expect(closedAndOutward(raw), `seed ${seed}`).toBeNull();
      expect(tiling(tree), `seed ${seed}`).toBeNull();
      expect(drawsWithin(tree, raw), `seed ${seed}`).toBeNull();
      expect([...nodes(tree)].some(n => n.rule === 'roof' && n.attrs['roof.form'] === 'flat'), `seed ${seed}`).toBe(true);
    }
  });

  it('refuses a house on several parts (it waits for wings)', () => {
    expect(() => derive('building', on('LR'))).toThrow(/wings/);
  });

  it('bands stories by use from the ground up, each within its height range', () => {
    const fp2 = sampleFootprint(16, 14);
    for (const [zone, want] of [['HCR', ['shop', 'home']], ['UCOR', ['shop', 'office', 'home']], ['HO', ['office']], ['HC', ['shop']]] as const) {
      const r = derive('building', { footprint: fp2, context: row(fp2), height: zone === 'UCOR' ? 60 : 13, plinth: 0, given: { 'block.zone': zone } });
      const stories = [...nodes(r.tree)].filter(n => n.rule === 'story').sort((a, b) => a.shape.low - b.shape.low);
      const uses = stories.map(n => String(n.attrs['stack.use']));
      expect([...new Set(uses)], zone).toEqual(want);
      for (const n of stories) {
        const h = n.shape.high - n.shape.low, [lo, hi] = ({ shop: [4, 5], office: [3.5, 4], home: [2.8, 3.2] } as Record<string, number[]>)[String(n.attrs['stack.use'])];
        expect(h, zone).toBeGreaterThanOrEqual(lo - 1e-6);
        expect(h, zone).toBeLessThanOrEqual(hi + 1e-6);
      }
    }
  });

  it('fronts a shop story on a street with a storefront, and draws no windows on party walls', () => {
    const fp2 = sampleFootprint(16, 14), r = derive('building', { footprint: fp2, context: row(fp2), height: 12, plinth: 0, given: { 'block.zone': 'HCR' } });
    const all = [...nodes(r.tree)];
    expect(all.some(n => n.rule === 'storefront' && n.shape.sides[0].facing === 'street-C')).toBe(true);
    for (const n of all) if (n.rule === 'window-bay' || n.rule === 'storefront') {
      const parent = n.parent!;
      expect(parent.shape.sides[0].distance > 0 || parent.shape.sides[0].facing !== 'neighbor').toBe(true);
    }
  });

  it('gives a garage one story in its house\'s style, or refuses', () => {
    const g = sampleFootprint(3.6, 6.5);
    for (const style of ['colonial', 'craftsman', 'southwestern']) {
      const r = derive('building', { footprint: g, context: plain(g), height: 5.4, plinth: 0, given: { 'building.role': 'garage', 'building.style': style } });
      expect(r.decisions['body.stories'], style).toBe(1);
    }
  });

  it('draws coarse with the same decisions: walls whole, windows as facade panels, far fewer triangles', () => {
    const fp2 = sampleFootprint(30, 26);
    for (const [zone, height, ctx] of [['UCOR', 60, corner], ['HCR', 12, row], ['LR', 9, plain]] as const) {
      const input = { footprint: fp2, context: ctx(fp2), height, plinth: 0.4, given: { 'block.zone': zone } };
      const full = derive('building', input), coarse = derive('building', { ...input, detail: 'coarse' });
      expect(coarse.decisions, zone).toEqual(full.decisions);
      expect(full.model.facades, zone).toBeUndefined();
      const f = coarse.model.facades!;
      expect(f.colours.length, zone).toBeGreaterThan(0);
      expect(coarse.model.colours.length + 2 * f.colours.length, zone).toBeLessThan(full.model.colours.length);
      expect(closedAndOutward(coarse.raw), zone).toBeNull();
      // every panel lies within the footprint and the height
      for (let i = 0; i < f.positions.length; i += 3) {
        expect(f.positions[i + 1]).toBeLessThanOrEqual(height + 1e-4);
        for (let e = 0; e < 4; e++) {
          const a = fp2[e], b = fp2[(e + 1) % 4], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          expect(((f.positions[i] - a[0]) * -(b[1] - a[1]) + (f.positions[i + 2] - a[1]) * (b[0] - a[0])) / L).toBeLessThanOrEqual(1e-3);
        }
      }
    }
  });

  it('decides the same without drawing, and draws nothing', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const input = { ...on(['MR', 'HCO'][seed % 2]), rng: stream(seed) };
      const drawn = derive('building', input), only = derive('building', { ...on(['MR', 'HCO'][seed % 2]), rng: stream(seed), draw: false });
      expect(only.decisions, `seed ${seed}`).toEqual(drawn.decisions);
      expect(only.raw.colours.length).toBe(0);
    }
  });
});

describe('descriptions', () => {
  const fp = sampleFootprint(12, 9, 3);
  const ok: Description = { start: 'building', footprint: fp, context: corner(fp), height: 10, decisions: { 'building.style': 'craftsman', 'body.stories': 2 } };
  const withSide = (i: number, side: object) => ({ context: { ...ok.context, sides: ok.context.sides.map((x, k) => (k === i ? { ...x, ...side } : x)) } });
  const withEntrance = (e: object) => ({ context: { ...ok.context, entrances: [{ ...ok.context.entrances[0], ...e }] } });

  it('accepts a complete description', () => expect(checkDescription(ok)).toBeNull());

  it.each<[string, Partial<Description> | Record<string, unknown>, RegExp]>([
    ['an unknown level', { start: 'castle' }, /unknown level/],
    ['no height', { height: undefined }, /height/],
    ['no decisions', { decisions: undefined }, /decisions/],
    ['a decision not named level.value', { decisions: { stories: 2 } }, /level\.value/],
    ['a decision that is neither text nor a number', { decisions: { 'body.stories': [2] } }, /text, a number, or yes or no/],
    ['a corner past 95°', { footprint: sampleFootprint(12, 9, 8) }, /corner 0/],
    ['corners the wrong way round', { footprint: [...sampleFootprint(12, 9)].reverse() }, /wrong way/],
    ['no context', { context: undefined }, /context/],
    ['three sides', { context: { ...ok.context, sides: ok.context.sides.slice(0, 3) } }, /four sides/],
    ['a side facing inside', withSide(1, { facing: 'inside' }), /can't face "inside"/],
    ['an unknown facing', withSide(1, { facing: 'party' }), /can't face "party"/],
    ['a negative distance', withSide(2, { distance: -1 }), /distance/],
    ['an entrance past its side', withEntrance({ right: 30 }), /within side 0/],
    ['an entrance on a party wall', { context: { sides: row(fp).sides, entrances: [{ ...ok.context.entrances[0], side: 1 }] } }, /party wall/],
    ['an entrance below the ground floor', withEntrance({ low: -1 }), /ground floor/],
    ['an unknown kind', withEntrance({ kind: 'drone' }), /can't be "drone"/],
    ['overlapping entrances', { context: { ...ok.context, entrances: [ok.context.entrances[0], { ...ok.context.entrances[0], left: ok.context.entrances[0].left + 0.3 }] } }, /overlaps/],
  ])('refuses %s', (_name, change, why) => {
    expect(checkDescription({ ...ok, ...change })).toMatch(why);
  });

  it('accepts 85° and 95° corners', () => {
    expect(checkFootprint(sampleFootprint(10, 10, 5))).toBeNull();
    expect(checkFootprint(sampleFootprint(10, 10, -5))).toBeNull();
  });
});

/** The highest point of the model straight above (x, z), or -Infinity if nothing is. */
function topAt(m: Model, x: number, z: number): number {
  let best = -Infinity;
  const p = m.positions;
  for (let t = 0; t < p.length; t += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.subarray(t, t + 9);
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) continue; // vertical
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    if (u < 0 || v < 0 || u + v > 1) continue;
    best = Math.max(best, u * ay + v * by + (1 - u - v) * cy);
  }
  return best;
}

describe('house roofs', () => {
  const t = STARTS.find(x => x.level === 'building')!;
  const w = 12, d = 9, fp = sampleFootprint(w, d);

  it.each([['craftsman', 'gable'], ['craftsman', 'hip'], ['second-empire', 'mansard']].flatMap(([style, form]) => ['along', 'across'].map(ridge => [style, form, ridge])))('%s %s overhangs every wall by the eaves, ridge %s', (style, form, ridge) => {
    const r = derive(t.level, { footprint: fp, context: plain(fp), height: 11, plinth: 0, decisions: { 'building.style': style, 'roof.form': form, 'roof.ridge': ridge } });
    expect(r.decisions['roof.form']).toBe(form);
    const o = Number(r.decisions['house.overhang']), eave = Number(r.decisions['body.stories']) * Number(r.decisions['body.story-height']);
    // The walls' faces stand in from the footprint by the overhang plus the slab (and a little).
    // Half the overhang out from each wall, at a quarter and three quarters along it.
    const out = o + 0.18 + 0.02 - o / 2, x0 = w / 2 - out, z0 = d / 2 - out;
    for (const k of [0.25, 0.75]) {
      for (const [x, z] of [[-x0, d * (k - 0.5)], [x0, d * (k - 0.5)], [w * (k - 0.5), -z0], [w * (k - 0.5), z0]])
        expect(topAt(r.model, x, z), `above (${x}, ${z})`).toBeGreaterThan(eave);
    }
  });

  it('stores only the decisions it reached: a hip has no mansard pitches', () => {
    const r = derive(t.level, { footprint: fp, context: plain(fp), height: 10, plinth: 0, decisions: { 'building.style': 'craftsman', 'roof.form': 'hip' } });
    expect(r.decisions['roof.pitch']).toBeDefined();
    expect(r.decisions['roof.lower-pitch']).toBeUndefined();
  });
});

describe('decisions', () => {
  const t = STARTS.find(x => x.level === 'building')!, fp = sampleFootprint(12, 9);
  const at = (height: number, decisions: Decisions = {}, rng?: () => number) => derive(t.level, { footprint: fp, context: plain(fp), height, plinth: 0, decisions, rng });
  const decided = (n: DerivationNode, key: string) => [...nodes(n)].flatMap(x => x.decided).find(d => d.name === key)!;

  it('a style is refined lower down: walls, roofs and pitches from its table', () => {
    const walls: Record<string, string[]> = { colonial: ['white', 'cream', 'blue', 'gray'], craftsman: ['sage', 'brown', 'cream'], 'second-empire': ['gray', 'cream', 'red'], southwestern: ['adobe', 'sand', 'terracotta'] };
    const seen = new Set<string>();
    for (let seed = 1; seed <= 40; seed++) {
      const r = at(10, {}, stream(seed)), style = String(r.decisions['building.style']);
      seen.add(style);
      expect(walls[style], `seed ${seed}`).toContain(r.decisions['wall.color']);
      if (style === 'second-empire') expect(r.decisions['roof.form']).toBe('mansard');
      if (style === 'southwestern' && r.decisions['roof.form'] !== 'mansard') expect(Number(r.decisions['roof.pitch'])).toBeLessThanOrEqual(20);
    }
    expect(seen.size).toBe(4);
  });

  it('a stored value that no longer fits becomes the nearest candidate, marked adjusted', () => {
    // Colonial fits in 9 m, but 3 stories don't: the nearest that does is 2
    const r = at(9, { 'building.style': 'colonial', 'body.stories': 3 });
    expect(r.decisions['body.stories']).toBe(2);
    expect(decided(r.tree, 'body.stories').adjusted).toBe(true);
    expect(decided(r.tree, 'building.style').adjusted).toBe(false);
  });

  it('a low volume leaves only the styles that fit; one too low refuses, naming the rule', () => {
    for (let seed = 1; seed <= 20; seed++) expect(['craftsman', 'southwestern']).toContain(at(5, {}, stream(seed)).decisions['building.style']);
    expect(() => at(3)).toThrow(Refusal);
    try { at(3); } catch (e) { expect((e as Refusal).rule).toBe('stack'); }
  });

  it('every story is 2.6–3.6 m, filling the body\'s share of the height', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const r = at(6 + (seed % 10), {}, stream(seed)), h = Number(r.decisions['body.story-height']);
      expect(h).toBeGreaterThanOrEqual(2.6);
      expect(h).toBeLessThanOrEqual(3.6);
    }
  });
});

describe('ranges', () => {
  it.each(STARTS.map(t => [t.level, t] as const))('%s: its sample lies within its ranges', (_id, t) => {
    for (const k of ['width', 'depth', 'height'] as const) {
      expect(t.sample[k]).toBeGreaterThanOrEqual(t.ranges[k][0]);
      expect(t.sample[k]).toBeLessThanOrEqual(t.ranges[k][1]);
    }
  });

  it('a house builds at every corner of its footprint ranges, skewed or not, given the height', () => {
    const t = STARTS.find(x => x.level === 'building')!, { width, depth } = t.ranges;
    for (const w of width) for (const d of depth) for (const skew of [-5, 0, 5]) {
      const fp = sampleFootprint(w, d, skew);
      expect(() => derive(t.level, { footprint: fp, context: plain(fp), height: t.ranges.height[1], plinth: 0 }), `${w} × ${d}, skew ${skew}`).not.toThrow();
    }
  });
});

describe('house reads its context', () => {
  const t = STARTS.find(x => x.level === 'building')!;
  const fp = sampleFootprint(12, 9, 3);
  const tree = (context: Context, plinth = 0) => derive(t.level, { footprint: fp, context, height: 10, plinth, decisions: { 'body.stories': 2, 'body.story-height': 3 } }).tree;
  const all = (n: DerivationNode, rule: string) => [...nodes(n)].filter(x => x.rule === rule);
  const facingOf = (n: DerivationNode) => n.shape.sides.find(s => s.facing !== 'inside')!;
  const wallsFacing = (n: DerivationNode, facing: string, distance?: number) =>
    all(n, 'wall').filter(w => w.shape.sides[0].facing === facing && (distance === undefined || w.shape.sides[0].distance < distance));

  it('puts a door bay at every entrance, each holding its whole entrance, and none elsewhere', () => {
    const ctx = corner(fp), doors = all(tree(ctx), 'door-bay');
    expect(doors).toHaveLength(ctx.entrances.length);
    const held = doors.flatMap(d => facingOf(d).entrances).map(e => [e.kind, +(e.right - e.left).toFixed(6)]).sort();
    expect(held).toEqual(ctx.entrances.map(e => [e.kind, +(e.right - e.left).toFixed(6)]).sort());
  });

  it('gives the upper story no ground-floor doors', () => {
    const walls = all(tree(corner(fp)), 'wall').filter(w => w.shape.low >= 2.9);
    expect(walls.length).toBe(4);
    expect(walls.every(w => w.children.every(c => c.rule !== 'door-bay'))).toBe(true);
  });

  it('a corner lot has windows on both streets', () => {
    const streets = wallsFacing(tree(corner(fp)), 'street-L');
    expect(streets.length).toBe(4); // two sides, two stories
    for (const w of streets) expect(w.children.some(c => c.rule === 'window-bay')).toBe(true);
  });

  it('a town-core row has blank party walls', () => {
    expect(wallsFacing(tree(row(fp)), 'neighbor', 0.01).length).toBe(4); // built to the line
    const sides = all(tree(row(fp)), 'wall').filter(w => w.shape.sides[0].facing === 'neighbor' && w.shape.sides[0].distance < 1);
    expect(sides.length).toBe(4);
    for (const w of sides) expect(w.children.every(c => c.rule === 'plain-bay')).toBe(true);
  });

  it('faces inside only within its parent, and keeps its parent\'s facings', () => {
    for (const n of nodes(tree(corner(fp), 0.7))) for (const c of n.children) {
      c.shape.sides.forEach((s, i) => {
        if (s.facing !== 'inside') { expect(n.shape.sides.some(p => p.facing === s.facing), `${n.rule} → ${c.rule}`).toBe(true); return; }
        // an inside side's midpoint isn't on an outside-facing side of the parent
        const a = c.shape.poly[i], b = c.shape.poly[(i + 1) % c.shape.poly.length], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        n.shape.sides.forEach((p, j) => {
          if (p.facing === 'inside') return;
          const { a: pa, d, n: out, L } = sideAxes(n.shape.poly, j), u = (m[0] - pa[0]) * d[0] + (m[1] - pa[1]) * d[1];
          const off = (m[0] - pa[0]) * out[0] + (m[1] - pa[1]) * out[1];
          expect(Math.abs(off) > 1e-6 || u < -1e-6 || u > L + 1e-6, `${n.rule} → ${c.rule}: side ${i} faces inside on the parent's side ${j}`).toBe(true);
        });
      });
    }
  });

  it('builds steps up to its ground-floor doors when the ground falls, within the footprint', () => {
    const flat = tree(corner(fp)), steep = tree(corner(fp), 1.2);
    expect(all(flat, 'steps')).toHaveLength(0);
    const steps = all(steep, 'steps').filter(s => s.tris[1] > s.tris[0]);
    expect(steps).toHaveLength(2); // the front door and the back door, not the garage
  });
});

describe('names', () => {
  it('every decision is named level.value, for a known level (the library\'s, or one above the lot)', () => {
    for (const t of STARTS) for (const { name, input } of cases(t)) {
      const { tree } = derive(t.level, input);
      for (const n of nodes(tree)) for (const d of n.decided) {
        expect(isName(d.name), `${name}: ${d.name}`).toBe(true);
        expect(isLevel(levelOf(d.name), LEVELS), `${name}: ${d.name}`).toBe(true);
      }
    }
  });
});

describe('decisions made above', () => {
  const fp = sampleFootprint(12, 9);
  const lot = (decisions: Decisions = {}, rng?: () => number): BuildInput => ({ footprint: fp, context: plain(fp), height: 10, plinth: 0, decisions, rng });
  const roof: Level = (_s, k) => { k.decide('roof.pitch', { min: 20, max: 40, step: 1, fallback: 25 }); };
  const mandating = (values: number[]): Record<string, Level> => ({
    block(s, k) { k.decide('roof.pitch', { values: values.map((value, i) => ({ value, weight: values.length - i })) }); k.add('roof', s); },
    roof,
  });
  const roofNode = (tree: DerivationNode) => [...nodes(tree)].find(n => n.rule === 'roof')!;

  it('win over the level\'s own choice and its stored value', () => {
    expect(derive('roof', lot(), { roof }).decisions['roof.pitch']).toBe(25);
    const r = derive('block', lot({ 'roof.pitch': 22 }), mandating([30]));
    const d = roofNode(r.tree).decided[0];
    expect(d).toMatchObject({ name: 'roof.pitch', value: 30, above: true });
    expect(makerOf(roofNode(r.tree), 'roof.pitch')).toBe(r.tree);
    expect(r.decisions).toEqual({ 'roof.pitch': 30 }); // stored once, by its maker
  });

  it('one that doesn\'t fit makes the piece refuse, and its maker tries again', () => {
    const r = derive('block', lot(), mandating([50, 30]));
    expect(r.tree.attempts).toBe(2);
    expect(r.decisions['roof.pitch']).toBe(30);
  });

  it('refusals climb until a level finds a configuration that works', () => {
    const levels: Record<string, Level> = {
      site(s, k) { k.decide('site.plan', { values: [{ value: 'steep', weight: 2 }, { value: 'low', weight: 1 }] }); k.add('block', s); },
      block(s, k) { k.decide('roof.pitch', { values: (k.attr('site.plan') === 'steep' ? [50, 60] : [30]).map(value => ({ value })) }); k.add('roof', s); },
      roof,
    };
    const r = derive('site', lot(), levels);
    expect(r.decisions).toEqual({ 'site.plan': 'low', 'roof.pitch': 30 });
    expect(r.tree.attempts).toBe(2);
  });

  it('with no configuration that works the derivation refuses, after a bounded number of tries', () => {
    let tries = 0;
    const levels: Record<string, Level> = {
      block(s, k) { k.decide('block.n', { values: [...Array(40).keys()].map(value => ({ value })) }); k.add('roof', s); },
      roof(_s, k) { tries++; k.refuse('never'); },
    };
    expect(() => derive('block', lot(), levels)).toThrow(Refusal);
    expect(tries).toBe(MAX_ATTEMPTS);
  });

  it('a subdivision can mandate a house style', () => {
    const levels = { ...LEVELS, subdivision: ((s, k) => { k.decide('building.style', { values: [{ value: 'craftsman' }] }); k.add('building', s); }) as Level };
    for (let seed = 1; seed <= 10; seed++) expect(derive('subdivision', lot({}, stream(seed)), levels).decisions['building.style']).toBe('craftsman');
  });

  it('a pitch mandated above leads the house to a style whose roof allows it', () => {
    const levels = { ...LEVELS, block: ((s, k) => { k.decide('roof.pitch', { values: [{ value: 40 }] }); k.add('building', s); }) as Level };
    for (let seed = 1; seed <= 6; seed++) {
      const r = derive('block', lot({}, stream(seed)), levels);
      expect(r.decisions['roof.pitch']).toBe(40);
      // a mansard has no roof.pitch, so it's free of the mandate; a gable or a hip at 40° is colonial
      if (r.decisions['roof.form'] !== 'mansard') expect(r.decisions['building.style'], `seed ${seed}`).toBe('colonial');
      else expect(r.decisions['building.style'], `seed ${seed}`).toBe('second-empire');
    }
  });
});

describe('the bridge: decisions given from the city', () => {
  const fp = sampleFootprint(12, 9);
  const lot = (given: Decisions, rng?: () => number): BuildInput => ({ footprint: fp, context: plain(fp), height: 10, plinth: 0, given, rng });

  it('takes a lot\'s ancestry\'s level.value attributes, the nearest holding', () => {
    const ancestry = [
      { attrs: { type: 'Suburban', 'building.style': 'colonial' } },
      { attrs: { step: '3', 'building.style': 'craftsman', 'castle.moat': 'wide', 'roof.color': 2, 'wall.color': [1] } },
      { attrs: { zone: 'LR' } },
    ];
    expect(givenFrom(ancestry)).toEqual({ 'building.style': 'craftsman', 'roof.color': 2 });
  });

  it('holds a given decision as made above, storing it nowhere', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const r = derive('building', lot({ 'building.style': 'southwestern' }, stream(seed)));
      expect(r.tree.decided.find(d => d.name === 'building.style')).toMatchObject({ value: 'southwestern', above: true });
      expect(r.decisions['building.style']).toBeUndefined();
      expect(['adobe', 'sand', 'terracotta']).toContain(r.decisions['wall.color']);
    }
  });

  it('refuses a structure the given decisions leave no way to build', () => {
    expect(() => derive('building', lot({ 'building.style': 'second-empire', 'roof.form': 'gable' }))).toThrow(Refusal);
  });

  it('refuses names that aren\'t level.value for a known level', () => {
    expect(() => derive('building', lot({ 'castle.moat': 'wide' }))).toThrow(/known level/);
  });
});

describe('lot layout: the layout level', () => {
  const fp = sampleFootprint(24, 40);
  const lotCtx: Context = { sides: [{ facing: 'street-L', distance: 0 }, { facing: 'neighbor', distance: 0 }, { facing: 'neighbor', distance: 0 }, { facing: 'neighbor', distance: 0 }], entrances: [] };
  const lotOf = (decisions: Decisions = {}, given: Decisions = {}, footprint = fp) => derive('lot', { footprint, context: lotCtx, height: 12, plinth: 0, decisions, given });
  const building = (t: DerivationNode) => [...nodes(t)].filter(n => n.rule === 'massing').sort((a, b) => volume(b.shape) - volume(a.shape))[0];

  it('hands the house its context: the street beyond the front yard, neighbors beyond the others', () => {
    const { tree, decisions } = lotOf({ 'layout.garage': 'none', 'layout.parking': 'none' });
    const house = building(tree), sides = partsOf(house.shape).flatMap(p => p.sides);
    const front = sides.find(s => s.facing === 'street-L')!;
    // the setback is a minimum: the house sits a share of the depth to spare further back
    expect(front.distance).toBeGreaterThan(Number(decisions['layout.setback']));
    expect(decisions['layout.placement']).toBeDefined();
    expect(sides.filter(s => s.facing === 'neighbor')).toHaveLength(3);
    expect(front.entrances).toEqual([expect.objectContaining({ kind: 'pedestrian', main: true })]);
  });

  it('puts a garage door where the drive meets the house, or on a detached garage', () => {
    for (const garage of ['house', 'detached']) {
      const { tree } = lotOf({ 'layout.parking': 'drive', 'layout.drive': 'left', 'layout.garage': garage });
      const doors = [...nodes(tree)].filter(n => n.rule === 'massing').flatMap(n => partsOf(n.shape).flatMap(p => p.sides.flatMap(s => s.entrances)));
      expect(doors.filter(e => e.kind === 'vehicle'), garage).toHaveLength(1);
    }
  });

  it('makes an L or a T house one piece of convex parts, meeting along joins', () => {
    for (const plan of ['L', 'T']) {
      const house = building(lotOf({ 'layout.plan': plan, 'layout.garage': 'none' }).tree);
      expect(house.shape.parts, plan).toHaveLength(2);
      const sides = house.shape.parts!.flatMap(p => p.sides);
      expect(sides.some(s => s.joins?.length), plan).toBe(true);
      expect(sides.some(s => s.facing === 'inside'), plan).toBe(true);
    }
  });

  it('falls back to an empty lot when no house fits, and holds an empty lot mandated from above', () => {
    const tiny = sampleFootprint(7, 12), r = lotOf({}, {}, tiny);
    expect(r.decisions['lot.empty']).toBe(true);
    expect(r.tree.attempts).toBe(2);
    expect(r.model.colours.length).toBe(0);
    const vacant = lotOf({}, { 'lot.empty': true });
    expect([...nodes(vacant.tree)].map(n => n.rule)).toEqual(['lot', 'yard']);
  });

  it('holds a setback and a plan mandated from above (a block deciding for its lots)', () => {
    const r = lotOf({}, { 'layout.setback': 10, 'layout.plan': 'T' });
    expect(r.decisions['layout.setback']).toBeUndefined();
    const sides = partsOf(building(r.tree).shape).flatMap(p => p.sides);
    // a minimum: the house may stand further back
    expect(Math.min(...sides.filter(s => s.facing === 'street-L').map(s => s.distance))).toBeGreaterThan(10 - 1e-6);
  });
  const row = (zone: string, given: Decisions = {}, footprint = sampleFootprint(16, 30)) =>
    derive('lot', { footprint, context: lotCtx, height: 150, plinth: 0, given: { 'block.zone': zone, ...given } });

  it('builds from side line to side line where the block mandates party walls (a row)', () => {
    const r = row('HCR', { 'layout.party-wall': 'both', 'layout.setback': 0, 'layout.building-depth': 14 });
    const b = building(r.tree), sides = partsOf(b.shape).flatMap(p => p.sides);
    expect(sides.filter(x => x.facing === 'neighbor' && x.distance < 1e-6)).toHaveLength(2);
    expect(Math.min(...sides.filter(x => x.facing === 'street-L').map(x => x.distance))).toBeCloseTo(0);
    expect(b.shape.poly.length ? Math.abs(area(b.shape.poly)) : 0).toBeCloseTo(16 * 14, 0);
    expect(r.decisions['layout.side-yard']).toBeUndefined();
  });

  it('gives party walls only to H zones: a mandate elsewhere leaves the lot empty', () => {
    expect(row('LR', { 'layout.party-wall': 'both' }, fp).decisions['lot.empty']).toBe(true);
    expect(row('LC', { 'layout.party-wall': 'none' }, sampleFootprint(36, 45)).decisions['lot.empty']).toBe(false);
  });

  it('puts parking in front of a store set back behind it, as a pad', () => {
    const r = row('LC', { 'layout.parking': 'front' }, sampleFootprint(36, 45));
    expect(groundOf(r.tree).some(g => g.level === 'parking')).toBe(true);
    expect(Number(r.decisions['layout.setback'])).toBeGreaterThanOrEqual(14);
  });

  it('gives a rear path a back door, only where it leads somewhere, and parking behind a drive and a back door', () => {
    const doors = (t: DerivationNode) => partsOf(building(t).shape).flatMap(p => p.sides.flatMap(x => x.entrances));
    const backStreet: Context = { ...lotCtx, sides: lotCtx.sides.map((x, i) => (i === 2 ? { facing: 'street-L', distance: 0 } : x)) };
    const given = { 'block.zone': 'HR', 'layout.party-wall': 'both', 'layout.rear-path': true, 'layout.garden': 'no' };
    const r = derive('lot', { footprint: sampleFootprint(16, 30), context: backStreet, height: 150, plinth: 0, given });
    expect(doors(r.tree)).toHaveLength(2);
    // backing onto a neighbor, a rear path would end at the lot line: none is offered
    const blind = row('HR', given);
    expect(doors(blind.tree)).toHaveLength(1);
    expect(groundOf(blind.tree).filter(g => g.level === 'path')).toHaveLength(1);
    const p = row('LC', { 'layout.parking': 'rear' }, sampleFootprint(30, 45));
    expect(groundOf(p.tree).filter(g => g.level === 'drive' || g.level === 'parking').length).toBeGreaterThanOrEqual(2);
    expect(doors(p.tree)).toHaveLength(2);
  });

  it('lines a row up on its block\'s setback: no placement to choose', () => {
    const r = row('HCR', { 'layout.party-wall': 'both', 'layout.setback': 2 });
    expect(r.decisions['layout.placement']).toBeUndefined();
    const sides = partsOf(building(r.tree).shape).flatMap(p => p.sides);
    expect(Math.min(...sides.filter(x => x.facing === 'street-L').map(x => x.distance))).toBeCloseTo(2);
  });

  it('keeps a garden off the back lot line: by the back door beside a path, or a square on its own', () => {
    for (const garden of ['by-house', 'back']) {
      const r = row('LR', { 'layout.garden': garden, 'layout.parking': 'none', 'layout.garden-path': true }, sampleFootprint(24, 50));
      const gardens = groundOf(r.tree).filter(g => g.level === 'garden');
      expect(gardens.length, garden).toBe(1);
      expect(Math.min(...gardens[0].poly.map(p => p[1])), garden).toBeGreaterThan(-25 + 1);
      expect(Math.abs(area(gardens[0].poly)), garden).toBeLessThan(50);
      expect(groundOf(r.tree).filter(g => g.level === 'path').length, garden).toBe(2);
    }
  });

  /** Every parking piece is joined to the street (z = depth / 2) through parking and drives. */
  const reachesStreet = (t: DerivationNode, depth: number) => {
    const polys = groundOf(t).filter(g => g.level === 'parking' || g.level === 'drive').map(g => g.poly);
    const onSeg = (p: P2, a: P2, b: P2) => {
      const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2));
      return Math.hypot(a[0] + u * dx - p[0], a[1] + u * dz - p[1]) < 1e-3;
    };
    const touch = (a: P2[], b: P2[]) => [[a, b], [b, a]].some(([x, y]) => x.some(p => y.some((q, i) => onSeg(p, q, y[(i + 1) % y.length]))));
    const seen = new Set(polys.flatMap((p, i) => (Math.max(...p.map(q => q[1])) > depth / 2 - 1e-3 ? [i] : [])));
    for (let grew = true; grew;) { grew = false; polys.forEach((p, i) => { if (!seen.has(i) && [...seen].some(j => touch(p, polys[j]))) { seen.add(i); grew = true; } }); }
    return polys.length > 0 && seen.size === polys.length;
  };

  it('joins parking to the street, sized to the building rather than the lot', () => {
    for (const parking of ['front', 'side', 'rear']) {
      const r = row('LC', { 'layout.parking': parking }, sampleFootprint(60, 60));
      expect(reachesStreet(r.tree, 60), parking).toBe(true);
      const lot = groundOf(r.tree).filter(g => g.level === 'parking').reduce((a, g) => a + Math.abs(area(g.poly)), 0);
      expect(lot, parking).toBeLessThan(0.3 * 60 * 60);
    }
  });

  describe('M zones fill their lots', () => {
    const big = sampleFootprint(120, 80);
    const fillOf = (zone: string, fill: string, given: Decisions = {}) => row(zone, { 'layout.fill': fill, ...given }, big);
    const builds = (t: DerivationNode) => [...nodes(t)].filter(n => n.rule === 'massing');
    const cover = (t: DerivationNode) => builds(t).reduce((a, b) => a + partsOf(b.shape).reduce((x, p) => x + Math.abs(area(p.poly)), 0), 0) / (120 * 80);

    it('lays out every scheme, each building with a main door', () => {
      for (const [zone, fill] of [['MR', 'perimeter'], ['MR', 'bars'], ['MC', 'strip'], ['MO', 'box'], ['MO', 'campus']]) {
        const r = fillOf(zone, fill);
        expect(r.decisions['lot.empty'], fill).toBe(false);
        expect(builds(r.tree).length, fill).toBeGreaterThan(0);
        for (const b of builds(r.tree)) expect(partsOf(b.shape).flatMap(p => p.sides.flatMap(x => x.entrances)).some(e => e.main), fill).toBe(true);
        expect(cover(r.tree), fill).toBeGreaterThan(0.15);
      }
    });

    it('puts several buildings on a lot for bars and campuses', () => {
      expect(builds(fillOf('MR', 'bars', { 'layout.count': 3, 'layout.parking': 'none' }).tree)).toHaveLength(3);
      expect(builds(fillOf('MO', 'campus', { 'layout.count': 4, 'layout.building-depth': 20 }).tree)).toHaveLength(4);
      expect(builds(fillOf('MC', 'strip', { 'layout.count': 2 }).tree)).toHaveLength(3);
    });

    it('wraps a perimeter round a courtyard, open at the back: one building of three parts', () => {
      const r = fillOf('MCR', 'perimeter', { 'layout.court': 'garden' });
      const [b] = builds(r.tree);
      expect(builds(r.tree)).toHaveLength(1);
      expect(partsOf(b.shape)).toHaveLength(3);
      expect(groundOf(r.tree).some(g => g.level === 'garden')).toBe(true);
    });

    it('covers 35–60% with a box, and centers it when told (the setback is a minimum)', () => {
      const r = fillOf('MO', 'box', { 'layout.parking': 'none', 'layout.placement': 0.5 });
      expect(cover(r.tree)).toBeGreaterThan(0.34);
      expect(cover(r.tree)).toBeLessThan(0.61);
      const sides = partsOf(builds(r.tree)[0].shape).flatMap(p => p.sides);
      // centered in the depth beyond the setback, before the 3 m back yard
      const front = sides.find(x => x.facing === 'street-L')!.distance, deep = Number(r.decisions['layout.building-depth']);
      const sb = Number(r.decisions['layout.setback']);
      expect(front).toBeCloseTo(sb + 0.5 * (80 - sb - 3 - deep), 1);
    });

    it('joins every parking lot to the street: driveways through the front strip, a lane to the back', () => {
      for (const [zone, fill, parking] of [['MO', 'box', 'front'], ['MO', 'box', 'rear'], ['MR', 'bars', 'rear'], ['MR', 'bars', 'side'], ['MR', 'perimeter', 'rear'], ['MO', 'campus', 'around'], ['MC', 'strip', undefined]]) {
        const r = fillOf(zone!, fill!, parking ? { 'layout.parking': parking } : {});
        expect(r.decisions['layout.fill'] ?? fill, `${fill} ${parking}`).toBe(fill);
        expect(reachesStreet(r.tree, 80), `${fill} ${parking}`).toBe(true);
      }
    });

    it('builds strip malls low and parks in front of them', () => {
      const r = fillOf('MC', 'strip');
      for (const b of builds(r.tree)) expect(b.shape.high).toBeLessThanOrEqual(8 + 1e-6);
      expect(groundOf(r.tree).some(g => g.level === 'parking')).toBe(true);
    });
  });

  it('builds taller with density', () => {
    const top = (z: string) => building(row(z, {}, sampleFootprint(36, 35)).tree).shape.high;
    expect(top('UR')).toBeGreaterThan(top('MR'));
    expect(top('MR')).toBeGreaterThan(top('HR') - 1e-6);
  });
});

