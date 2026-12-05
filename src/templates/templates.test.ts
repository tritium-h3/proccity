import { describe, expect, it } from 'vitest';
import type { Settings } from '../doc/types.js';
import { build, derive, nodes, type DerivationNode } from './derive.js';
import { checkFootprint, sampleFootprint, sideLength } from './footprint.js';
import { FINGERPRINTS } from './fingerprints.js';
import { checkDescription, defaultParams, TEMPLATES } from './registry.js';
import { area, overlap, sideAxes, volume } from './shape.js';
import type { BuildInput, Context, Description, Entrance, Footprint, Model, Template } from './types.js';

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

/** Fixed inputs per template: defaults, the ranges' ends, and a skewed corner lot on a plinth. */
function cases(t: Template): { name: string; input: BuildInput }[] {
  const d = defaultParams(t.params);
  const ends = (pick: 'min' | 'max'): Settings => Object.fromEntries(t.params.map(f => [f.key,
    f.type === 'number' ? f[pick] : f.type === 'choice' ? f.options[pick === 'min' ? 0 : f.options.length - 1].value : f.default]));
  const fp = sampleFootprint(t.sample.width, t.sample.depth), skewed = sampleFootprint(t.sample.width, t.sample.depth, 5);
  const all: { name: string; input: BuildInput }[] = [
    { name: 'defaults', input: { footprint: fp, context: plain(fp), params: d, plinth: 0 } },
    { name: 'min', input: { footprint: fp, context: plain(fp), params: ends('min'), plinth: 0 } },
    { name: 'max', input: { footprint: fp, context: plain(fp), params: ends('max'), plinth: 0 } },
    { name: 'skewed corner on a plinth', input: { footprint: skewed, context: corner(skewed), params: d, plinth: 0.7 } },
    { name: 'town-core row', input: { footprint: fp, context: row(fp), params: d, plinth: 0 } },
    { name: 'town-core row, ridge across', input: { footprint: skewed, context: row(skewed), params: { ...d, ridge: 'across' }, plinth: 0.4 } },
    { name: 'steep ground', input: { footprint: skewed, context: corner(skewed), params: d, plinth: 2.5 } },
  ];
  // Every choice value, at defaults otherwise.
  for (const f of t.params) if (f.type === 'choice') for (const o of f.options)
    all.push({ name: `${f.key}=${o.value}`, input: { footprint: skewed, context: corner(skewed), params: { ...d, [f.key]: o.value }, plinth: 0.3 } });
  return all.filter(c => !t.validate?.(c.input.params, c.input.footprint, c.input.context));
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

/** Each rule's pieces lie within its shape, don't overlap one another, and fill it. */
function tiling(tree: DerivationNode): string | null {
  for (const n of nodes(tree)) {
    if (!n.children.length) continue;
    const ps = n.children.map(c => c.shape), where = `${n.rule} → ${n.children.map(c => c.rule).join(', ')}`;
    for (const p of ps) {
      if (Math.abs(overlap(p.poly, n.shape.poly) - area(p.poly)) > 1e-6 || p.low < n.shape.low - 1e-9 || p.high > n.shape.high + 1e-9) return `${where}: a piece reaches outside`;
    }
    for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
      const h = Math.min(ps[i].high, ps[j].high) - Math.max(ps[i].low, ps[j].low);
      if (h > 1e-9 && overlap(ps[i].poly, ps[j].poly) * h > 1e-6) return `${where}: pieces ${i} and ${j} overlap`;
    }
    const sum = ps.reduce((t, p) => t + volume(p), 0);
    if (Math.abs(sum - volume(n.shape)) > 1e-6 * Math.max(1, volume(n.shape))) return `${where}: pieces fill ${sum} of ${volume(n.shape)} m³`;
  }
  return null;
}

/** Every terminal's triangles lie within its shape. */
function drawsWithin(tree: DerivationNode, m: Model): string | null {
  for (const n of nodes(tree)) {
    const { poly, low, high } = n.shape;
    for (let t = n.tris[0]; t < n.tris[1]; t++) for (let k = 0; k < 3; k++) {
      const o = t * 9 + k * 3, x = m.positions[o], y = m.positions[o + 1], z = m.positions[o + 2];
      if (y < low - 1e-4 || y > high + 1e-4) return `${n.rule}: a point at y ${y} outside ${low}–${high}`;
      for (let i = 0; i < poly.length; i++) {
        const { a, n: out } = sideAxes(poly, i), d = (x - a[0]) * out[0] + (z - a[1]) * out[1];
        if (d > 1e-4) return `${n.rule}: a point ${d.toFixed(4)} m outside side ${i}`;
      }
    }
  }
  return null;
}

describe.each(TEMPLATES.map(t => [t.id, t] as const))('%s', (_id, t) => {
  const cs = cases(t);

  it('has cases that build', () => {
    expect(cs.length).toBeGreaterThan(2);
    for (const c of cs) expect(c.input.params, c.name).toBeTruthy();
  });

  it('is deterministic', () => {
    for (const c of cs) expect(fingerprint(build(t, c.input)), c.name).toBe(fingerprint(build(t, structuredClone(c.input))));
  });

  it('builds closed shells with faces pointing outwards', () => {
    for (const c of cs) {
      const m = build(t, c.input);
      expect(m.colours.length, c.name).toBeGreaterThan(0);
      expect(closedAndOutward(m), c.name).toBeNull();
    }
  });

  it('stays within its footprint and height', () => {
    for (const { name, input } of cs) {
      const m = build(t, input), fp = input.footprint, reach = 0, top = t.height(input);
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
      const { model, tree } = derive(t, input);
      expect(tiling(tree), name).toBeNull();
      expect(drawsWithin(tree, model), name).toBeNull();
    }
  });

  it('matches its fingerprints (a changed model needs a new version)', () => {
    const got = cs.slice(0, 4).map(c => [`${t.id}@${t.version}/${c.name}`, fingerprint(build(t, c.input))]);
    // PRINT_FINGERPRINTS=1 npx vitest run src/templates prints the lines to record.
    if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.PRINT_FINGERPRINTS) console.log(got.map(([k, f]) => `  '${k}': '${f}',`).join('\n'));
    for (const [k, f] of got) expect(f, `${k}: record it in fingerprints.ts with a new version`).toBe(FINGERPRINTS[k]);
  });
});

describe('descriptions', () => {
  const t = TEMPLATES[1];
  const fp = sampleFootprint(12, 9, 3);
  const ok: Description = { template: t.id, version: t.version, params: defaultParams(t.params), footprint: fp, context: corner(fp) };
  const withSide = (i: number, side: object) => ({ context: { ...ok.context, sides: ok.context.sides.map((x, k) => (k === i ? { ...x, ...side } : x)) } });
  const withEntrance = (e: object) => ({ context: { ...ok.context, entrances: [{ ...ok.context.entrances[0], ...e }] } });

  it('accepts a complete description', () => expect(checkDescription(ok)).toBeNull());

  it.each<[string, Partial<Description> | Record<string, unknown>, RegExp]>([
    ['an unknown template', { template: 'castle' }, /unknown template/],
    ['another version', { version: 99 }, /no version 99/],
    ['an unknown parameter', { params: { ...ok.params, turrets: 4 } }, /unknown parameter/],
    ['a missing parameter', { params: { ...ok.params, pitch: undefined } }, /missing parameter pitch/],
    ['a value out of range', { params: { ...ok.params, storeys: 9 } }, /outside/],
    ['a bad choice', { params: { ...ok.params, ridge: 'diagonal' } }, /can't be/],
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
    ['too wide for the template', { footprint: sampleFootprint(12, 26) }, /too wide/],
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

describe('gable-house roof', () => {
  const t = TEMPLATES.find(x => x.id === 'gable-house')!;
  const w = 12, d = 9, fp = sampleFootprint(w, d);

  it.each(['along', 'across'])('overhangs every wall by the eaves, ridge %s', ridge => {
    const params: Settings = { ...defaultParams(t.params), ridge, overhang: 0.6 };
    const m = build(t, { footprint: fp, context: plain(fp), params, plinth: 0 });
    const eave = Number(params.storeys) * Number(params.storeyHeight); // the body's top
    // The walls' faces stand in from the footprint by the overhang plus the slab (and a little).
    // Half the overhang out from each wall, at a quarter and three quarters along it: both slopes
    // at the gable ends, both ends of each eave.
    const out = 0.6 + 0.18 + 0.02 - 0.3, x0 = w / 2 - out, z0 = d / 2 - out;
    for (const k of [0.25, 0.75]) {
      for (const [x, z] of [[-x0, d * (k - 0.5)], [x0, d * (k - 0.5)], [w * (k - 0.5), -z0], [w * (k - 0.5), z0]])
        expect(topAt(m, x, z), `above (${x}, ${z})`).toBeGreaterThan(eave);
    }
  });
});

describe('size ranges', () => {
  it.each(TEMPLATES.map(t => [t.id, t] as const))('%s: its sample lies within its range', (_id, t) => {
    const size = t.size(defaultParams(t.params));
    expect(t.sample.width).toBeGreaterThanOrEqual(size.width[0]);
    expect(t.sample.width).toBeLessThanOrEqual(size.width[1]);
    expect(t.sample.depth).toBeGreaterThanOrEqual(size.depth[0]);
    expect(t.sample.depth).toBeLessThanOrEqual(size.depth[1]);
  });

  it.each(['along', 'across'])('gable-house builds at every corner of its range, ridge %s, skewed or not', ridge => {
    const t = TEMPLATES.find(x => x.id === 'gable-house')!, params: Settings = { ...defaultParams(t.params), ridge };
    const { width, depth } = t.size(params);
    for (const w of width) for (const d of depth) for (const skew of [-5, 0, 5])
      expect(t.validate!(params, sampleFootprint(w, d, skew), plain(sampleFootprint(w, d, skew))), `${w} × ${d}, skew ${skew}`).toBeNull();
    // and refuses just past the span's end
    const span = ridge === 'along' ? sampleFootprint(width[1], depth[1] + 0.5) : sampleFootprint(width[1] + 0.5, depth[1]);
    expect(t.validate!(params, span, plain(span))).toMatch(/too wide/);
  });
});

describe('gable-house reads its context', () => {
  const t = TEMPLATES.find(x => x.id === 'gable-house')!, params = defaultParams(t.params);
  const fp = sampleFootprint(12, 9, 3);
  const tree = (context: Context, plinth = 0) => derive(t, { footprint: fp, context, params, plinth }).tree;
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
