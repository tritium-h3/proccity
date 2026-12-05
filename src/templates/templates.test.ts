import { describe, expect, it } from 'vitest';
import type { Settings } from '../doc/types.js';
import { checkFootprint, sampleFootprint } from './footprint.js';
import { FINGERPRINTS } from './fingerprints.js';
import { checkDescription, defaultParams, TEMPLATES } from './registry.js';
import type { BuildInput, Description, Model, Sides, Template } from './types.js';

const PLAIN: Sides = ['front', 'interior', 'rear', 'interior'];
const CORNER: Sides = ['front', 'approach', 'rear', 'interior'];

/** Fixed inputs per template: defaults, the ranges' ends, and a skewed corner lot on a plinth. */
function cases(t: Template): { name: string; input: BuildInput }[] {
  const d = defaultParams(t.params);
  const ends = (pick: 'min' | 'max'): Settings => Object.fromEntries(t.params.map(f => [f.key,
    f.type === 'number' ? f[pick] : f.type === 'choice' ? f.options[pick === 'min' ? 0 : f.options.length - 1].value : f.default]));
  const fp = sampleFootprint(t.sample.width, t.sample.depth), skewed = sampleFootprint(t.sample.width, t.sample.depth, 5);
  const all = [
    { name: 'defaults', input: { footprint: fp, sides: PLAIN, params: d, plinth: 0 } },
    { name: 'min', input: { footprint: fp, sides: PLAIN, params: ends('min'), plinth: 0 } },
    { name: 'max', input: { footprint: fp, sides: PLAIN, params: ends('max'), plinth: 0 } },
    { name: 'skewed corner on a plinth', input: { footprint: skewed, sides: CORNER, params: d, plinth: 0.7 } },
  ];
  // Every choice value, at defaults otherwise.
  for (const f of t.params) if (f.type === 'choice') for (const o of f.options)
    all.push({ name: `${f.key}=${o.value}`, input: { footprint: skewed, sides: CORNER, params: { ...d, [f.key]: o.value }, plinth: 0.3 } });
  return all.filter(c => !t.validate?.(c.input.params, c.input.footprint, c.input.sides));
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

describe.each(TEMPLATES.map(t => [t.id, t] as const))('%s', (_id, t) => {
  const cs = cases(t);

  it('has cases that build', () => {
    expect(cs.length).toBeGreaterThan(2);
    for (const c of cs) expect(c.input.params, c.name).toBeTruthy();
  });

  it('is deterministic', () => {
    for (const c of cs) expect(fingerprint(t.build(c.input)), c.name).toBe(fingerprint(t.build(structuredClone(c.input))));
  });

  it('builds closed shells with faces pointing outwards', () => {
    for (const c of cs) {
      const m = t.build(c.input);
      expect(m.colours.length, c.name).toBeGreaterThan(0);
      expect(closedAndOutward(m), c.name).toBeNull();
    }
  });

  it('stays within its footprint, reach and height', () => {
    for (const { name, input } of cs) {
      const m = t.build(input), fp = input.footprint, reach = t.reach(input.params, fp, input.sides), top = t.height(input.params, fp, input.sides);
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

  it('matches its fingerprints (a changed model needs a new version)', () => {
    const got = cs.slice(0, 4).map(c => [`${t.id}@${t.version}/${c.name}`, fingerprint(t.build(c.input))]);
    // PRINT_FINGERPRINTS=1 npx vitest run src/templates prints the lines to record.
    if ((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.PRINT_FINGERPRINTS) console.log(got.map(([k, f]) => `  '${k}': '${f}',`).join('\n'));
    for (const [k, f] of got) expect(f, `${k}: record it in fingerprints.ts with a new version`).toBe(FINGERPRINTS[k]);
  });
});

describe('descriptions', () => {
  const t = TEMPLATES[1];
  const ok: Description = { template: t.id, version: t.version, params: defaultParams(t.params), footprint: sampleFootprint(12, 9, 3), sides: CORNER };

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
    ['no front', { sides: ['rear', 'interior', 'rear', 'interior'] }, /front/],
    ['two fronts', { sides: ['front', 'front', 'rear', 'interior'] }, /only one/],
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
    const m = t.build({ footprint: fp, sides: PLAIN, params, plinth: 0 });
    const eave = Number(params.storeys) * Number(params.storeyHeight) - 0.6; // well below the eaves line
    // Half the eaves out from each wall, at a quarter and three quarters along it: both slopes at
    // the gable ends, both ends of each eave.
    for (const k of [0.25, 0.75]) {
      for (const [x, z] of [[-w / 2 - 0.3, d * (k - 0.5)], [w / 2 + 0.3, d * (k - 0.5)], [w * (k - 0.5), -d / 2 - 0.3], [w * (k - 0.5), d / 2 + 0.3]])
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
      expect(t.validate!(params, sampleFootprint(w, d, skew), PLAIN), `${w} × ${d}, skew ${skew}`).toBeNull();
    // and refuses just past the span's end
    const span = ridge === 'along' ? sampleFootprint(width[1], depth[1] + 0.5) : sampleFootprint(width[1] + 0.5, depth[1]);
    expect(t.validate!(params, span, PLAIN)).toMatch(/too wide/);
  });
});
