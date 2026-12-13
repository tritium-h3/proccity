// Runs the whole pipeline on a seed and checks the layout stage: time, counts, region total, the
// partition of a sample of lots, and the saved size. Usage: npx tsx scripts/layout-stage-check.ts [seed]
import { createCityDoc } from '../src/doc/create.js';
import { walk } from '../src/doc/tree.js';
import { checkPartition } from '../src/grammar/partition.js';
import { generate } from '../src/pipeline/generate.js';
import { STAGES } from '../src/stages/index.js';
import { defaultsFor } from '../src/stages/settings.js';

const seed = Number(process.argv[2] ?? 1);
const base = createCityDoc({ name: 'r', seed, now: 'n', id: 'o', stages: STAGES.map(st => ({ id: st.id, defaults: defaultsFor(st.settings) })) });
const t0 = performance.now();
const doc = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES });
console.log(`generated in ${Math.round(performance.now() - t0)} ms`);
console.log('layoutStats', doc.tree.data?.layoutStats);
let regions = 0, bad = 0, checked = 0, laid = 0;
const kinds: Record<string, number> = {};
walk(doc.tree, n => {
  regions++;
  if (n.stage === 'layout') kinds[n.kind] = (kinds[n.kind] ?? 0) + 1;
  if (n.kind === 'lot' && n.children.length) {
    laid++;
    if (laid % 50 === 0) {
      checked++;
      const r = checkPartition(n.geometry, n.children.map(c => c.geometry), 1e-4);
      if (!r.ok) { bad++; if (bad < 4) console.log(n.id, r.problems); }
    }
  }
});
console.log({ regions, kinds, checked, bad });
console.log(`saved ${(JSON.stringify(doc).length / 1e6).toFixed(1)} MB`);
// What the renderer draws: walls per band, a top per footprint.
let tris = 0;
const zoneOf = new Map<string, string>();
walk(doc.tree, n => { if (n.kind === 'block') for (const c of n.children) zoneOf.set(c.id, String(n.attrs['block.zone'] ?? '')); });
walk(doc.tree, n => {
  if (n.kind !== 'building') return;
  const lot = n.id.slice(0, n.id.lastIndexOf('/')), bands = n.attrs.role !== 'garage' && (zoneOf.get(lot) ?? '').length > 2 ? 2 : 1;
  for (const poly of n.geometry.footprint) for (const ring of poly) tris += ring.length * 2 * bands + Math.max(0, ring.length - 2);
});
console.log(`boxes draw ${tris} triangles`);
const pre = JSON.stringify({ ...doc, tree: prune(doc.tree) }).length;
function prune(n: typeof doc.tree): typeof doc.tree { return { ...n, children: n.stage === 'lots' && n.kind === 'lot' ? [] : n.children.map(prune), data: n.data?.layout ? undefined : n.data }; }
console.log(`without the layout ${(pre / 1e6).toFixed(1)} MB`);
