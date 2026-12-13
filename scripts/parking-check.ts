// Parking that doesn't reach a street: every built lot of a city laid out, and each parking piece
// checked for a chain of parking and drive pieces to one of the lot's street sides. Counts by zone and
// what was decided. Usage: npx tsx scripts/parking-check.ts [seed]
import { createCityDoc } from '../src/doc/create.js';
import { walk } from '../src/doc/tree.js';
import { generate } from '../src/pipeline/generate.js';
import { STAGES } from '../src/stages/index.js';
import { defaultsFor } from '../src/stages/settings.js';
import { derive } from '../src/levels/derive.js';
import { lotFromCity } from '../src/levels/fromCity.js';
import { groundOf } from '../src/levels/layout.js';
import type { P2 } from '../src/levels/types.js';

const seed = Number(process.argv[2] ?? 1);
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const stream = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);
const onSeg = (p: P2, a: P2, b: P2, tol = 1e-3) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1, u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / L2));
  return Math.hypot(a[0] + u * dx - p[0], a[1] + u * dz - p[1]) < tol;
};
/** edge overlap, not just a corner: a midpoint of one's edge on the other's */
const touch = (a: P2[], b: P2[]) => [[a, b], [b, a]].some(([x, y]) => x.some((p, i) => { const q = x[(i + 1) % x.length], m: P2 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; return y.some((r, j) => onSeg(m, r, y[(j + 1) % y.length], 0.01)); }));

const base = createCityDoc({ name: 'r', seed, now: 'n', id: 'o', stages: STAGES.map(st => ({ id: st.id, defaults: defaultsFor(st.settings) })) });
const tree = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES }).tree;
const zoneOf = new Map<string, string>();
walk(tree, n => { if (n.kind === 'block' && typeof n.attrs['block.zone'] === 'string') for (const c of n.children) zoneOf.set(c.id, n.attrs['block.zone']); });
const bad: Record<string, number> = {}, all: Record<string, number> = {}, examples: string[] = [];
walk(tree, n => {
  const zone = zoneOf.get(n.id);
  if (n.kind !== 'lot' || !zone || n.attrs['lot.empty'] === 'yes') return;
  const input = lotFromCity(n.geometry.footprint[0][0] as P2[], String(n.attrs.edges ?? ''), n.attrs.front as string | undefined);
  if (!input) return;
  let r;
  try { r = derive('lot', { footprint: input.footprint, context: input.context, height: 150, plinth: 0, rng: stream(hash(n.id)), given: { 'layout.zone': zone, ...(input.front !== undefined ? { 'layout.front': input.front } : {}) } }); } catch { return; }
  const g = groundOf(r.tree), pieces = g.filter(x => x.level === "parking" || x.level === "drive"), polys = pieces.map(x => x.poly);
  if (!g.some(x => x.level === 'parking')) return;
  const key = `${zone} ${r.decisions['layout.fill'] ?? ''} ${r.decisions['layout.parking'] ?? ''}`.replace(/  +/g, ' ');
  all[key] = (all[key] ?? 0) + 1;
  const fp = input.footprint, streets = input.context.sides.map((s, i) => (s.facing.startsWith('street') ? [fp[i], fp[(i + 1) % fp.length]] as [P2, P2] : null)).filter(x => x) as [P2, P2][];
  const seen = new Set(polys.flatMap((p, i) => (p.some((q, j) => { const m: P2 = [(q[0] + p[(j + 1) % p.length][0]) / 2, (q[1] + p[(j + 1) % p.length][1]) / 2]; return streets.some(([a, b]) => onSeg(m, a, b, 0.05)); }) ? [i] : [])));
  for (let grew = true; grew;) { grew = false; polys.forEach((p, i) => { if (!seen.has(i) && [...seen].some(j => touch(p, polys[j]))) { seen.add(i); grew = true; } }); }
  const lost = polys.some((p, i) => !seen.has(i) && pieces[i].level === "parking");
  if (lost) { bad[key] = (bad[key] ?? 0) + 1; if (examples.length < 6) examples.push(`${n.id} ${key} ${JSON.stringify(r.decisions)}`); }
});
console.log('lots with parking', all);
console.log('parking cut off', bad);
console.log(examples.join('\n'));
