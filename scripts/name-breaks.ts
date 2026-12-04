// Where road names stop short: route ends that face another route's end nearby, roughly in line,
// under a different name. Usage: npx tsx scripts/name-breaks.ts [seed ...]
import { createCityDoc } from '../src/doc/create.js';
import type { Point2 } from '../src/doc/types.js';
import { generate } from '../src/pipeline/generate.js';
import { STAGES } from '../src/stages/index.js';
import { defaultsFor } from '../src/stages/settings.js';
import { distanceTo } from '../src/naming/routes.js';

const seeds = process.argv.slice(2).map(Number);
if (!seeds.length) seeds.push(1, 2, 3);
const len = (pts: Point2[]) => pts.reduce((m, p, i) => (i ? m + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

type Road = { id: string; cat: 'A' | 'C' | 'L'; name: string; points: Point2[] };
const tally: Record<string, number> = {};
const add = (k: string, n = 1) => { tally[k] = (tally[k] ?? 0) + n; };

for (const seed of seeds) {
  const base = createCityDoc({ name: 'r', seed, now: 'n', id: 'o', stages: STAGES.map(st => ({ id: st.id, defaults: defaultsFor(st.settings) })) });
  const tree = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES }).tree;
  const roads: Road[] = [
    ...(tree.data?.roads ?? []).map(r => ({ id: r.id, cat: 'A' as const, name: r.name ?? r.id, points: r.points })),
    ...(tree.data?.streets ?? []).map(s => ({ id: s.id, cat: s.category, name: s.name ?? s.id, points: s.points })),
  ];
  // Names as routes: total length per name and category.
  const byName = new Map<string, { cat: string; length: number; pieces: number }>();
  for (const r of roads) {
    const k = `${r.cat}|${r.name}`, e = byName.get(k) ?? { cat: r.cat, length: 0, pieces: 0 };
    e.length += len(r.points); e.pieces++; byName.set(k, e);
  }
  for (const e of byName.values()) { add(`names:${e.cat}`); add(`metres:${e.cat}`, e.length); add(`pieces:${e.cat}`, e.pieces); }

  // Each piece end with its outward direction (over 40 m).
  type End = { r: Road; p: Point2; out: Point2 };
  const ends: End[] = [];
  for (const r of roads) for (const last of [false, true]) {
    const pts = last ? [...r.points].reverse() : r.points;
    if (pts.length < 2) continue;
    let i = 1;
    while (i + 1 < pts.length && Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]) < 40) i++;
    const L = Math.hypot(pts[0][0] - pts[i][0], pts[0][1] - pts[i][1]) || 1;
    ends.push({ r, p: pts[0], out: [(pts[0][0] - pts[i][0]) / L, (pts[0][1] - pts[i][1]) / L] });
  }
  // An end continues its own name if another piece of the same name has an end within 3 m.
  // (or across a gap: up to 60 m away, the two ends facing each other).
  const sameName = (e: End) => ends.some(o => {
    if (o.r === e.r || o.r.name !== e.r.name) return false;
    const dx = o.p[0] - e.p[0], dz = o.p[1] - e.p[1], d = Math.hypot(dx, dz);
    return d < 3 || (d < 60 && (e.out[0] * dx + e.out[1] * dz) / d > 0.5 && -(o.out[0] * dx + o.out[1] * dz) / d > 0.5);
  });
  const free = ends.filter(e => !sameName(e));
  const seen = new Set<string>();
  for (const a of free) for (const b of free) {
    if (a.r === b.r || a.r.name === b.r.name) continue;
    if ((a.r.cat === 'A') !== (b.r.cat === 'A')) continue;
    const dx = b.p[0] - a.p[0], dz = b.p[1] - a.p[1], d = Math.hypot(dx, dz);
    if (d > 60) continue;
    const turn = (Math.acos(Math.max(-1, Math.min(1, -(a.out[0] * b.out[0] + a.out[1] * b.out[1])))) * 180) / Math.PI;
    if (d > 3) {
      const v = [dx / d, dz / d];
      if (a.out[0] * v[0] + a.out[1] * v[1] < 0.5 || -(b.out[0] * v[0] + b.out[1] * v[1]) < 0.5) continue;
    }
    const lateral = d > 3 ? Math.abs(a.out[0] * dz - a.out[1] * dx) : 0;
    const k = [a.r.id, b.r.id].sort().join('|');
    if (seen.has(k)) continue;
    seen.add(k);
    const pair = [a.r.cat, b.r.cat].sort().join('');
    const gap = d <= 3 ? 'meet' : d <= 20 ? 'gap≤20' : d <= 40 ? 'gap≤40' : 'gap≤60';
    const tb = turn <= 40 ? '≤40°' : turn <= 70 ? '≤70°' : turn <= 100 ? '≤100°' : '>100°';
    if (d <= 3) add('target: meeting ends');
    else if (d > 37) {
      const mid: Point2 = [(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2];
      const between = roads.filter(r => r !== a.r && r !== b.r && distanceTo(r.points, mid) < 15).map(r => r.cat).sort().join('') || 'nothing';
      add(`other: gap over 37 m, ${pair}, across ${between}${turn <= 60 && lateral <= 25 ? '' : ' (sharp or jogging)'}`);
    }
    else if (turn <= 60 && lateral <= 25) add('target: across, ≤60° and ≤25 m jog');
    else add('other: across, sharper or further');
    if (turn > 100) continue;
    add(`break ${pair} ${gap} ${tb}${lateral > 12 ? ' jog>12' : ''}`);
  }
}
const n = seeds.length;
for (const c of ['A', 'C', 'L']) console.log(`${c}: ${Math.round(tally[`names:${c}`] / n)} names, ${Math.round(tally[`pieces:${c}`] / n)} pieces, mean ${Math.round(tally[`metres:${c}`] / tally[`names:${c}`])} m per name`);
console.log('\nunpaired ends facing another name (per city):');
for (const [k, v] of Object.entries(tally).filter(([k]) => k.startsWith('target') || k.startsWith('other')).sort()) console.log(`  ${k.padEnd(36)} ${(v / n).toFixed(1)}`);
if (process.env.DETAIL) for (const [k, v] of Object.entries(tally).filter(([k]) => k.startsWith('break')).sort()) console.log(`  ${k.padEnd(36)} ${(v / n).toFixed(1)}`);
