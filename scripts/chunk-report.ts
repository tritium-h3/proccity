// Chunks of a saved city's buildings, derived as the city draws them: triangles and build time per chunk at
// coarse and full detail, for the densest chunks and a spread of the rest.
// npx tsx scripts/chunk-report.ts city.json
import { readFileSync } from 'node:fs';
import { walk } from '../src/doc/tree.js';
import { declaredIn } from '../src/pipeline/declaredIn.js';
import { describe } from '../src/stages/buildings/describe.js';
import { STAGES } from '../src/stages/index.js';
import { buildChunk, type BuildItem } from '../src/scene/buildings/build.js';
const doc = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const chunks = new Map<string, BuildItem[]>();
let n = 0;
const declared = declaredIn(doc, STAGES), lotOf = new Map<string, any>();
walk(doc.tree, (l: any) => { if (l.kind === 'lot') for (const c of l.children) lotOf.set(c.id, l); });
walk(doc.tree, (b: any) => {
  if (b.kind !== 'building') return;
  n++;
  const d = describe(b, lotOf.get(b.id), declared), ring = b.geometry.footprint[0]?.[0];
  if (!d || !ring) return;
  const x = ring.reduce((t: number, p: number[]) => t + p[0], 0) / ring.length, z = ring.reduce((t: number, p: number[]) => t + p[1], 0) / ring.length;
  const k = `${Math.floor(x / 200)},${Math.floor(z / 200)}`;
  chunks.set(k, [...(chunks.get(k) ?? []), { id: b.id, origin: d.origin, shape: d.shape, given: d.given, decisions: d.decisions, height: Number(b.attrs.height ?? 6), floor: 0, plinth: 0.5 }]);
});
const all = [...chunks.values()].sort((a, b) => b.length - a.length);
console.log('buildings', n, 'chunks', all.length, 'max per chunk', all[0].length, 'median', all[all.length >> 1].length);
// densest 5, plus 15 spread through the list
const sample = [...all.slice(0, 5), ...Array.from({ length: 15 }, (_, i) => all[Math.floor(((i + 0.5) / 15) * all.length)])];
const tris = (b: ReturnType<typeof buildChunk>) => (b.solid.positions.length + b.glass.positions.length + b.facade.positions.length) / 9;
for (const detail of ['coarse', 'full'] as const) {
  const rows = sample.map(items => { const b = buildChunk(items, detail); return { n: items.length, tris: tris(b), ms: Math.round(b.ms), failed: b.failed }; });
  console.log(detail, JSON.stringify(rows));
}
