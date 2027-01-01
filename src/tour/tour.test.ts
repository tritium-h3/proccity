import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../doc/create.js';
import { findById } from '../doc/tree.js';
import type { RegionNode } from '../doc/types.js';
import { area } from '../grammar/polygon.js';
import { pieceNames } from '../naming/nameOf.js';
import { createRng } from '../pipeline/seeds.js';
import { remade } from '../pipeline/testing.js';
import { seen, type Lens } from '../scene/controls/frame.js';
import { solidsNear } from '../scene/subject.js';
import { groundHeightAt } from '../scene/view.js';
import { STAGES } from '../stages/index.js';
import { Director, run, type Chosen } from './director.js';
import { factsOf, type City } from './facts.js';
import { junctions } from './finders.js';
import { isInside } from './moves.js';
import { worthALook } from './worth.js';

const LENS: Lens = { up: Math.tan(Math.PI / 8), side: 1.6 * Math.tan(Math.PI / 8) };
const all = (c: City) => { const out: RegionNode[] = [], visit = (n: RegionNode) => { out.push(n); n.children.forEach(visit); }; visit(c.tree); return out; };

describe.each([2, 7])('the tour of city %i', seed => {
  const doc = remade({ ...createCityDoc({ name: 'tour', seed, now: 'n', id: 't', size: 3000, stages: STAGES }), generatedThrough: STAGES.length - 1 }).doc;
  const ground = (x: number, z: number) => groundHeightAt(doc.tree, x, z), c = factsOf(doc.tree, pieceNames(doc), ground), nodes = all(c);
  const director = new Director(c, () => LENS, createRng(seed)), shown: Chosen[] = [];
  for (let i = 0; i < 40; i++) { const v = run(director.next()); if (v) shown.push(v); }

  it('goes on, with no two of a kind running and nothing twice', () => {
    expect(shown).toHaveLength(40);
    expect(new Set(shown.map(s => s.view)).size).toBe(40);
    shown.forEach((s, i) => { if (i) expect(s.view.kind).not.toBe(shown[i - 1].view.kind); });
    expect(['skyline', 'district']).toContain(shown[0].view.kind);
  });

  it('shows each clearly, from inside the city and over the ground', () => {
    for (const { view: v, way } of shown) {
      expect(isInside(way, doc.tree.geometry.footprint, LENS, ground)).toBe(true);
      const at = v.subject.center, far = Math.max(v.subject.radius, ...[0, 1].map(t => { const p = way.at(t).at; return Math.hypot(p[0] - at[0], p[2] - at[2]); }));
      const scenery = { ground, solids: solidsNear(doc.tree, [at[0], at[2]], far + 10, new Set(v.own ?? [v.on.id]), ground) };
      for (let t = 0; t <= 1; t += 0.1) {
        const p = way.at(t).at;
        expect(p[1], `${v.title} at ${t}`).toBeGreaterThan(ground(p[0], p[2]) + 0.8);
        // (between the places it was tried a little less may be seen; something wide is tried against what's tall alone)
        if (v.subject.radius < 300) expect(seen(v.subject, p, scenery), `${v.kind}: ${v.title} at ${t.toFixed(1)}`).toBeGreaterThan((v.need ?? 0.6) - 0.25);
      }
    }
  });

  it('says what’s true', () => {
    const tallest = nodes.filter(n => n.kind === 'building' && n.attrs.role !== 'garage').sort((a, b) => Number(b.attrs.height) - Number(a.attrs.height));
    for (const { view: { on, kind, line, title } } of shown) {
      const n = findById(doc.tree, on.id)!;
      expect(n, on.id).toBeTruthy();
      expect(title).not.toMatch(/undefined|site\//);
      expect(line).not.toMatch(/undefined|NaN/);
      if (kind === 'tower') { expect(line).toContain(`${Math.round(Number(n.attrs.height))} m`); const nth = ['the tallest', 'second-', 'third-', 'fourth-', 'fifth-'].findIndex(w => line.includes(w)); if (nth >= 0) expect(n.attrs.height).toBe(tallest[nth].attrs.height); }
      if (kind === 'civic') expect(line).toContain(/the city’s (\d+)/i.test(line) ? String(nodes.filter(x => x.kind === 'lot' && x.attrs['lot.use'] === n.attrs['lot.use']).length) : 'only');
      if (kind === 'district') expect(line).toContain(`${Math.round(area(n.geometry.footprint) / 1e4)} ha`);
      const named = / in (?!the city)([^,]+)/.exec(line)?.[1];
      if (named && kind !== 'junction') expect(nodes.some(d => d.kind === 'district' && c.names.of(d.id) === named && (on.id.startsWith(`${d.id}/`) || kind === 'street' || kind === 'homes')), line).toBe(true);
    }
  });

  it('says an angle only of roads that leave one place', () => {
    for (const v of junctions(c)) { const at = / only (\d+)° apart/.exec(v.line)?.[1]; if (at) expect(Number(at), v.title).toBeGreaterThan(8); }
  });

  it('has places worth a look at every stage', () => {
    for (const s of STAGES) {
      const spots = worthALook(c, s.id, []);
      expect(spots.length, s.id).toBeGreaterThan(0);
      for (const x of spots) { expect(findById(doc.tree, x.on.id)).toBeTruthy(); expect(`${x.name} ${x.why}`).not.toMatch(/undefined|NaN/); }
    }
    const lot = nodes.find(n => n.kind === 'lot')!;
    expect(worthALook(c, 'lots', [{ piece: lot.id, stage: 'lots', what: 'lot', why: 'too thin', handed: {} }])[0].on.id).toBe(lot.id);
  });
});
