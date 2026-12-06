// Shape report: what city regions look like, by kind (parts, holes, corners, concavity), to size
// the grammar's shape. Usage: npx tsx scripts/shape-report.ts [seed ...]
import { createCityDoc } from '../src/doc/create.js';
import { walk } from '../src/doc/tree.js';
import type { Ring } from '../src/doc/types.js';
import { generate } from '../src/pipeline/generate.js';
import { STAGES } from '../src/stages/index.js';
import { defaultsFor } from '../src/stages/settings.js';

const seeds = process.argv.slice(2).map(Number);
if (!seeds.length) seeds.push(1, 2);
type Row = { n: number; multi: number; holes: number; concave: number; deep: number; corners: number[] };
const rows = new Map<string, Row>();
const pct = (a: number, b: number) => `${((100 * a) / Math.max(1, b)).toFixed(1)}%`;
const med = (a: number[], q = 0.5) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor((s.length - 1) * q)]; };

/** Reflex corners, ignoring ones turning under `tol` degrees (near-straight noise), and the
 *  share of the convex hull's area the ring doesn't fill. */
function ringStats(r: Ring, tol: number) {
  const p = r.length > 1 && r[0][0] === r.at(-1)![0] && r[0][1] === r.at(-1)![1] ? r.slice(0, -1) : r;
  let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; }
  const sign = Math.sign(s);
  let reflex = 0, corners = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length];
    const ux = b[0] - a[0], uz = b[1] - a[1], vx = c[0] - b[0], vz = c[1] - b[1];
    const turn = Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz) * 180 / Math.PI * sign;
    if (Math.abs(turn) > tol) corners++;
    if (turn < -tol) reflex++;
  }
  const hull = (pts: Ring) => { const q = [...pts].sort((x, y) => x[0] - y[0] || x[1] - y[1]); const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo: Ring = [], up: Ring = []; for (const x of q) { while (lo.length > 1 && cr(lo.at(-2)!, lo.at(-1)!, x) <= 0) lo.pop(); lo.push(x); } for (const x of q.reverse()) { while (up.length > 1 && cr(up.at(-2)!, up.at(-1)!, x) <= 0) up.pop(); up.push(x); } return [...lo.slice(0, -1), ...up.slice(0, -1)]; };
  const ar = (q: Ring) => { let t = 0; for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; t += a[0] * b[1] - b[0] * a[1]; } return Math.abs(t) / 2; };
  return { reflex, corners, gap: 1 - Math.abs(s) / 2 / ar(hull(p)) };
}

for (const seed of seeds) {
  const base = createCityDoc({ name: 'r', seed, now: 'n', id: 'o', stages: STAGES.map(st => ({ id: st.id, defaults: defaultsFor(st.settings) })) });
  const tree = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES }).tree;
  walk(tree, n => {
    const fp = n.geometry.footprint; if (!fp.length) return;
    const r = rows.get(n.kind) ?? { n: 0, multi: 0, holes: 0, concave: 0, deep: 0, corners: [] };
    rows.set(n.kind, r);
    r.n++; if (fp.length > 1) r.multi++; if (fp.some(pg => pg.length > 1)) r.holes++;
    const st = ringStats(fp[0][0], 5);
    if (st.reflex > 0) r.concave++; if (st.gap > 0.1) r.deep++; r.corners.push(st.corners);
  });
}
console.log('kind            count   multi-part  holes   concave(>5°)  hull gap>10%  corners med/p90');
for (const [k, r] of [...rows].sort((a, b) => b[1].n - a[1].n))
  console.log(`${k.padEnd(14)} ${String(r.n).padStart(6)}   ${pct(r.multi, r.n).padStart(8)}  ${pct(r.holes, r.n).padStart(6)}  ${pct(r.concave, r.n).padStart(11)}  ${pct(r.deep, r.n).padStart(11)}   ${med(r.corners)}/${med(r.corners, 0.9)}`);
