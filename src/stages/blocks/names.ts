// Street names, one per route (segments a cut carried on across roads share a route). The category
// picks the suffix (collectors Avenue, Boulevard…; local roads Street, Lane…; Drive or Circle for
// curving ones, Terrace on slopes); the type of the district holding most of the route picks the
// style. Dense districts number or letter runs of parallel streets (1st Street, A Street). A route
// keeps one name across every district it crosses (the owner's Maple Street). Arterial route names
// are taken first, so no street repeats one.

import type { Point2 } from '../../doc/types.js';
import { streetName, type StreetStyle } from '../../naming/forms.js';
import { namerFor } from '../../naming/site.js';
import type { StageInput } from '../types.js';
import type { DistrictType } from '../districts/rules.js';

export interface StreetToName { id: string; route?: string; category: 'C' | 'L'; points: Point2[]; type: DistrictType; stem?: string }

const STYLE: Partial<Record<DistrictType, StreetStyle>> = {
  suburban: 'suburban', rural: 'rural', 'town-core': 'town', 'town-business': 'town',
  'low-urban': 'dense', urban: 'dense', financial: 'dense',
};
const len = (pts: Point2[]) => pts.reduce((m, p, i) => (i ? m + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

/** Street id → its route's name. */
export function nameStreets(streets: StreetToName[], taken: string[], height: (x: number, z: number) => number, naming: StageInput['naming']): Map<string, string> {
  const namer = namerFor(naming, taken);
  const routes = new Map<string, StreetToName[]>();
  for (const s of streets) routes.set(s.route ?? s.id, [...(routes.get(s.route ?? s.id) ?? []), s]);

  const info = [...routes.entries()].map(([id, segs]) => {
    const byType = new Map<DistrictType, number>();
    let length = 0, turn = 0, rise = 0, collector = 0;
    for (const s of segs) {
      const L = len(s.points);
      length += L;
      byType.set(s.type, (byType.get(s.type) ?? 0) + L);
      if (s.category === 'C') collector += L;
      for (let i = 1; i + 1 < s.points.length; i++) {
        const [a, b, c] = [s.points[i - 1], s.points[i], s.points[i + 1]];
        const h1 = Math.atan2(b[1] - a[1], b[0] - a[0]), h2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
        turn += Math.abs(Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)));
      }
      const [p, q] = [s.points[0], s.points[s.points.length - 1]];
      if (L > 0) rise = Math.max(rise, Math.abs(height(q[0], q[1]) - height(p[0], p[1])) / L);
    }
    const type = [...byType].sort((a, b) => b[1] - a[1])[0][0];
    const first = segs[0];
    const [a, b] = [first.points[0], first.points[first.points.length - 1]];
    return {
      // A route joined across a junction may change size: the category holding most of it names it.
      id, segs, length, type, category: (collector * 2 >= length ? 'C' : 'L') as 'C' | 'L', stem: first.stem,
      style: STYLE[type] ?? 'town', curving: length > 0 && (turn * 180 / Math.PI) / (length / 1000) > 150 && length < 1500,
      steep: rise > 0.08, heading: ((Math.atan2(b[1] - a[1], b[0] - a[0]) % Math.PI) + Math.PI) % Math.PI, mid: first.points[Math.floor(first.points.length / 2)],
    };
  }).sort((x, y) => y.length - x.length);

  // Numbered and lettered series: the dense routes running in the commonest direction get 1st,
  // 2nd, … across that direction; the next commonest direction, sometimes, A, B, …
  const series = new Map<string, { kind: 'ordinal' | 'letter'; index: number }>();
  const dense = info.filter(r => r.style === 'dense' && !r.curving);
  const bins = new Map<number, typeof dense>();
  for (const r of dense) { const k = Math.round(r.heading / (Math.PI / 12)) % 12; bins.set(k, [...(bins.get(k) ?? []), r]); }
  const ranked = [...bins.entries()].filter(([, rs]) => rs.length >= 3).sort((a, b) => b[1].length - a[1].length);
  ranked.slice(0, 2).forEach(([k, rs], i) => {
    if (namer.on(`series:${i}`).rng() > (i === 0 ? 0.7 : 0.4)) return;
    const h = (k * Math.PI) / 12, across: Point2 = [-Math.sin(h), Math.cos(h)];
    rs.sort((a, b) => (a.mid[0] * across[0] + a.mid[1] * across[1]) - (b.mid[0] * across[0] + b.mid[1] * across[1]))
      .slice(0, i === 0 ? 30 : 21).forEach((r, index) => series.set(r.id, { kind: i === 0 ? 'ordinal' : 'letter', index }));
  });

  const out = new Map<string, string>();
  for (const r of info) {
    const name = streetName(namer.on(r.id), { category: r.category, style: r.style, related: r.stem ? [r.stem] : [], curving: r.curving, steep: r.steep, series: series.get(r.id) });
    for (const s of r.segs) out.set(s.id, name);
  }
  return out;
}
