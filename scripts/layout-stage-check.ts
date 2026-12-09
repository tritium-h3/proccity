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
