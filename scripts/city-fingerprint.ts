// Fingerprints a generated city, to show a refactor left it as it was: the geometry, the answers in
// force on each piece and each building's drawn model's inputs. Usage: npx tsx scripts/city-fingerprint.ts [seed]
import { createHash } from 'node:crypto';
import { createCityDoc } from '../src/doc/create.js';
import { heldBy, walk } from '../src/doc/tree.js';
import type { RegionNode } from '../src/doc/types.js';
import { derive, nodes, Refusal } from '../src/levels/derive.js';
import { declaredIn } from '../src/pipeline/declaredIn.js';
import { describe } from '../src/stages/buildings/describe.js';
import { generate } from '../src/pipeline/generate.js';
import { STAGES } from '../src/stages/index.js';

const seed = Number(process.argv[2] ?? 1);
const base = createCityDoc({ name: 'r', seed, now: 'n', id: 'o', stages: STAGES });
const t0 = performance.now();
const doc = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES });
const ms = Math.round(performance.now() - t0);
// as text, so a value's type may change (a step from '5' to 5, an empty lot from 'yes' to true)
const text = (v: unknown) => (v === true ? 'yes' : v === false ? 'no' : String(v));
const sorted = (o: object) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, text(v)] as const).sort(([a], [b]) => (a < b ? -1 : 1)));
const hashes = { geometry: createHash('sha256'), attrs: createHash('sha256'), layouts: createHash('sha256'), rows: createHash('sha256'), buildings: createHash('sha256') };
let pieces = 0;
const typeOf = heldBy(doc.tree, 'district', 'district.type'); // once copied onto the pieces below
const declared = declaredIn({ ...base, tree: doc.tree }, STAGES), lotOf = new Map<string, RegionNode>();
walk(doc.tree, n => { if (n.kind === 'lot') for (const c of n.children) lotOf.set(c.id, n); });
walk(doc.tree, n => {
  pieces++;
  hashes.geometry.update(n.id + JSON.stringify(n.geometry));
  hashes.attrs.update(n.id + JSON.stringify(sorted({ ...n.attrs, ...(['subdistrict', 'block', 'collector', 'local'].includes(n.kind) ? { 'district.type': String(typeOf(n.id)) } : {}) })));
  if (n.data?.layout) hashes.layouts.update(n.id + JSON.stringify(sorted(n.data.layout)));
  if (n.data?.row) hashes.rows.update(n.id + JSON.stringify(sorted(n.data.row)));
  // a building's answers, wherever they're stored, that its derivation used
  const b = n.kind === 'building' ? describe(n, lotOf.get(n.id)!, declared) : null;
  if (b) {
    // on flat ground, so a few don't stand in the style they took on a slope
    let tree; try { tree = derive('building', { footprint: [], context: { sides: [], entrances: [] }, shape: b.shape, height: Number(n.attrs.height), plinth: 0, given: b.given, decisions: b.decisions, draw: false }).tree; } catch (e) { if (!(e instanceof Refusal)) throw e; }
    hashes.buildings.update(n.id + JSON.stringify([b.origin, b.shape, sorted(Object.fromEntries((tree ? [...nodes(tree)] : []).flatMap(x => x.decided.map(d => [d.name, d.value]))))]));
  }
});
console.log(JSON.stringify({ seed, ms, pieces, MB: +(JSON.stringify(doc).length / 1e6).toFixed(1), ...Object.fromEntries(Object.entries(hashes).map(([k, h]) => [k, h.digest('hex').slice(0, 12)])) }));
