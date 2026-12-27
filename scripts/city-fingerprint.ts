// Fingerprints a generated city, to show a refactor left it as it was: the geometry, the answers in
// force on each piece and each building's drawn model's inputs. Usage: npx tsx scripts/city-fingerprint.ts [seed]
import { createHash } from 'node:crypto';
import { createCityDoc } from '../src/doc/create.js';
import { walk } from '../src/doc/tree.js';
import { generate } from '../src/pipeline/generate.js';
import { STAGES } from '../src/stages/index.js';
import { defaultsFor } from '../src/stages/settings.js';

const seed = Number(process.argv[2] ?? 1);
const base = createCityDoc({ name: 'r', seed, now: 'n', id: 'o', stages: STAGES.map(st => ({ id: st.id, defaults: defaultsFor(st.settings) })) });
const t0 = performance.now();
const doc = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES });
const ms = Math.round(performance.now() - t0);
// as text, so a value's type may change (a step from '5' to 5, an empty lot from 'yes' to true)
const text = (v: unknown) => (v === true ? 'yes' : v === false ? 'no' : String(v));
const sorted = (o: object) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, text(v)] as const).sort(([a], [b]) => (a < b ? -1 : 1)));
const hashes = { geometry: createHash('sha256'), attrs: createHash('sha256'), layouts: createHash('sha256'), rows: createHash('sha256'), buildings: createHash('sha256') };
let pieces = 0;
walk(doc.tree, n => {
  pieces++;
  hashes.geometry.update(n.id + JSON.stringify(n.geometry));
  hashes.attrs.update(n.id + JSON.stringify(sorted(n.attrs)));
  if (n.data?.layout) hashes.layouts.update(n.id + JSON.stringify(sorted(n.data.layout)));
  if (n.data?.row) hashes.rows.update(n.id + JSON.stringify(sorted(n.data.row)));
  const b = n.data?.building;
  if (b) hashes.buildings.update(n.id + JSON.stringify([b.origin, b.shape, sorted({ ...b.given, ...b.decisions })]));
});
console.log(JSON.stringify({ seed, ms, pieces, MB: +(JSON.stringify(doc).length / 1e6).toFixed(1), ...Object.fromEntries(Object.entries(hashes).map(([k, h]) => [k, h.digest('hex').slice(0, 12)])) }));
