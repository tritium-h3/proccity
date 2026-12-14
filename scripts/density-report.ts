// Density report: generate cities and summarise blocks and lots by district type and step.
// Usage: npx tsx scripts/density-report.ts [seed ...]
import { createCityDoc } from '../src/doc/create.js';
import { walk } from '../src/doc/tree.js';
import type { RegionNode } from '../src/doc/types.js';
import { area } from '../src/grammar/polygon.js';
import { generate } from '../src/pipeline/generate.js';
import { STAGES } from '../src/stages/index.js';
import { defaultsFor } from '../src/stages/settings.js';

let total = 0;
const seeds = process.argv.slice(2).map(Number);
if (!seeds.length) seeds.push(1, 2, 3);

type Row = { vacant: number; nlots: number; blocks: number; blockHa: number[]; lots: number[]; lotM2: number[]; openShare: number[]; zones: Record<string, number> };
const rows = new Map<string, Row>();
const med = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };

for (const seed of seeds) {
  const base = createCityDoc({ name: 'r', seed, now: 'n', id: 'o', stages: STAGES.map(st => ({ id: st.id, defaults: defaultsFor(st.settings) })) });
  const tree = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES }).tree;
  const typeOf = new Map<string, string>();
  walk(tree, n => { if (n.kind === 'district' && typeof n.attrs['district.type'] === 'string') typeOf.set(n.id, n.attrs['district.type']); });
  const visit = (n: RegionNode, type: string | undefined, step: unknown) => {
    const t = typeOf.get(n.id) ?? type, s = n.attrs['subdistrict.step'] ?? step;
    if (n.kind === 'block' && n.attrs['block.zone']) {
      const key = `${t} ${s}`;
      const r = rows.get(key) ?? { vacant: 0, nlots: 0, blocks: 0, blockHa: [], lots: [], lotM2: [], openShare: [], zones: {} };
      rows.set(key, r);
      const a = area(n.geometry.footprint);
      const lots = n.children.filter(k => k.kind === 'lot');
      const open = n.children.filter(k => k.kind === 'open').reduce((m, k) => m + area(k.geometry.footprint), 0);
      r.blocks++; r.blockHa.push(a / 1e4); r.lots.push(lots.length); r.openShare.push(open / a);
      for (const l of lots) { r.lotM2.push(area(l.geometry.footprint)); r.nlots++; if (l.attrs['lot.empty'] === 'yes') r.vacant++; }
      r.zones[String(n.attrs['block.zone'])] = (r.zones[String(n.attrs['block.zone'])] ?? 0) + 1;
      return;
    }
    for (const k of n.children) visit(k, t, s);
  };
  visit(tree, undefined, undefined);
  total += Number((tree.data?.lotStats as Record<string, number> | undefined)?.lots ?? 0);
}

console.log('type step | blocks | block ha (med) | lots/block (med) | lot m² (med) | open % | vacant % | lots/ha | zones');
for (const [k, r] of [...rows].sort()) {
  const open = (100 * r.openShare.reduce((m, x) => m + x, 0) / r.blocks).toFixed(0);
  const zones = Object.entries(r.zones).sort((a, b) => b[1] - a[1]).map(([z, c]) => `${z}:${c}`).join(' ');
  console.log(`${k.padEnd(18)} | ${String(r.blocks).padStart(5)} | ${med(r.blockHa).toFixed(2).padStart(6)} | ${String(med(r.lots)).padStart(4)} | ${med(r.lotM2).toFixed(0).padStart(6)} | ${open.padStart(3)} | ${(100 * r.vacant / r.nlots).toFixed(0).padStart(3)} | ${(r.nlots / r.blockHa.reduce((m, x) => m + x, 0)).toFixed(1).padStart(5)} | ${zones}`);
}
console.log(`lots per city: ${Math.round(total / seeds.length)}`);
