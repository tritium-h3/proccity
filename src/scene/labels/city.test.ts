// The labels and the walking address on a real city (seed 1, 10 km, generated through lots).
import { describe, expect, it } from 'vitest';
import { createCityDoc } from '../../doc/create.js';
import { walk } from '../../doc/tree.js';
import type { Point2 } from '../../doc/types.js';
import { displayNames } from '../../naming/display.js';
import { generate } from '../../pipeline/generate.js';
import { STAGES } from '../../stages/index.js';
import { locator } from '../walk/locate.js';
import { layoutLabels, overlaps, type Measure } from './layout.js';
import { labelSources, piece } from './sources.js';
import { cpuMs } from '../../stages/testing.js';

const base = createCityDoc({ name: 'Ashford', seed: 1, now: 'n', id: 'o', stages: STAGES });
const doc = { ...base, generatedThrough: STAGES.length - 1, tree: generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES }).tree };
const names = displayNames(doc);
const measure: Measure = (text, style) => ({ w: text.length * (style === 'district' ? 8.5 : 6.3), h: 14 });

describe('map labels on a 10 km city', () => {
  const src = labelSources(doc.tree, names, new Set(STAGES.map(s => s.id)));
  it('labels districts zoomed out and streets zoomed in, never overlapping', () => {
    const report: string[] = [];
    for (const [gpp, cx, cz] of [[9, 0, 0], [4, 0, 0], [1.5, 0, 0], [0.6, 0, 0], [0.3, 0, 0]] as const) {
      let placed: ReturnType<typeof layoutLabels> = [];
      // the best of three: one may fall on a collection of the whole city's garbage
      const ms = Math.min(...[0, 1, 2].map(() => cpuMs(() => { placed = layoutLabels(src, { cx, cz, gpp, w: 1400, h: 900 }, measure); })));
      const count = (s: string) => placed.filter(p => p.style === s).length;
      report.push(`${gpp} m/px: ${count('district')} districts, ${count('A')} A, ${count('C')} C, ${count('L')} L, ${ms.toFixed(1)} ms`);
      const boxes = placed.map(p => ({ x: p.x, y: p.y, angle: p.angle, hx: measure(p.text, p.style).w / 2, hy: 7 }));
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) expect(overlaps(boxes[i], boxes[j])).toBe(false);
      if (gpp >= 4) expect(count('district')).toBeGreaterThan(2);
      if (gpp <= 0.6) expect(count('L') + count('C')).toBeGreaterThan(5);
      expect(ms).toBeLessThan(60);
    }
    console.log(`${report.join('\n')}`);
  });
});

describe('the walking address on a 10 km city', () => {
  it('gives a numbered address on most streets that lots front, else the street\'s name', () => {
    const at = locator(doc.tree, names);
    // Lots front their highest-ranked road (a corner lot, a block-sized lot in M and U zones), so some
    // streets have no lot of their own: there the walker sees the street's name.
    const fronted = new Set<string>();
    walk(doc.tree, n => { const m = n.kind === 'lot' && typeof n.attrs.address === 'string' ? /^\d+ (.+)$/.exec(n.attrs.address) : null; if (m) fronted.add(m[1]); });
    const points: Point2[] = [], hasLots: boolean[] = [];
    // Halfway along each street (not a middle vertex: a two-point street's is its end, on a junction).
    for (const s of doc.tree.data?.streets ?? []) {
      const p = piece(s.points), half = p.along[p.along.length - 1] / 2;
      const i = p.along.findIndex(a => a >= half), a = s.points[i - 1], b = s.points[i], t = (half - p.along[i - 1]) / (p.along[i] - p.along[i - 1] || 1);
      points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      hasLots.push(!!s.name && fronted.has(s.name));
    }
    const places = points.map(at);
    const isNumbered = (p: { street?: string }) => !!p.street && /^\d+ /.test(p.street);
    const numbered = places.filter((p, i) => hasLots[i] && isNumbered(p)).length, withLots = hasLots.filter(Boolean).length;
    const withDistrict = places.filter(p => p.district).length;
    console.log(`${points.length} street midpoints, ${withLots} with lots of their own: ${numbered} of those numbered, ${withDistrict} with a district; e.g. ${places.slice(0, 3).map(p => [p.street, p.district, p.city].join(', ')).join(' | ')}`);
    expect(numbered / withLots).toBeGreaterThan(0.85);
    expect(withLots / points.length).toBeGreaterThan(0.7);
    // a street no lot fronts is named, never numbered (one of a few meters may be within a junction, on the other road)
    places.forEach((p, i) => { const { name } = doc.tree.data!.streets![i]; if (!hasLots[i] && isNumbered(p)) expect(p.street!.replace(/^\d+ /, '')).not.toBe(name); });
    expect(withDistrict).toBe(points.length);
    let lots = 0; walk(doc.tree, n => { if (n.kind === 'lot') lots++; });
    expect(lots).toBeGreaterThan(1000);
  });
});
