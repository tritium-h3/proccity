// Lot layout against a real city: every zoned lot as a layout's context (the bridge's conversion), laid
// out by the layout level with a stream per lot. Counts by zone what ends empty and why, what was
// chosen, and time. Usage: npx tsx scripts/layout-report.ts [seed ...]
import { createCityDoc } from '../src/doc/create.js';
import { walk } from '../src/doc/tree.js';
import { generate } from '../src/pipeline/generate.js';
import { STAGES } from '../src/stages/index.js';
import { defaultsFor } from '../src/stages/settings.js';
import { derive, Refusal } from '../src/levels/derive.js';
import { checkConvexFootprint } from '../src/levels/footprint.js';
import { lotFromCity } from '../src/levels/fromCity.js';

const seeds = process.argv.slice(2).map(Number);
if (!seeds.length) seeds.push(1);
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const stream = (seed: number) => () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32);

for (const seed of seeds) {
  const base = createCityDoc({ name: 'r', seed, now: 'n', id: 'o', stages: STAGES.map(st => ({ id: st.id, defaults: defaultsFor(st.settings) })) });
  const tree = generate({ doc: { ...base, generatedThrough: STAGES.length - 1 }, fromStage: 0, stages: STAGES }).tree;
  const counts: Record<string, number> = {}, why: Record<string, number> = {}, picks: Record<string, number> = {};
  const bump = (o: Record<string, number>, k: string) => { o[k] = (o[k] ?? 0) + 1; };
  let ms = 0;
  const zoneOf = new Map<string, string>();
  walk(tree, n => { if (n.kind === 'block' && typeof n.attrs.zone === 'string') for (const c of n.children) zoneOf.set(c.id, n.attrs.zone); });
  walk(tree, n => {
    const zone = zoneOf.get(n.id);
    if (n.kind !== 'lot' || !zone) return;
    bump(counts, 'lots');
    if (n.attrs.vacant) { bump(counts, 'vacant (mandated empty)'); return; }
    const input = lotFromCity(n.geometry.footprint[0][0] as [number, number][], String(n.attrs.edges ?? ''), n.attrs.front as string | undefined);
    if (!input) { bump(counts, 'no usable footprint'); return; }
    const bad = checkConvexFootprint(input.footprint);
    if (bad) { bump(counts, 'footprint refused'); bump(why, `footprint: ${bad.replace(/[\d.]+/g, '#')}`); return; }
    const t0 = performance.now();
    try {
      const given = { 'layout.zone': zone, ...(input.front !== undefined ? { 'layout.front': input.front } : {}) };
      const r = derive('layout', { footprint: input.footprint, context: input.context, height: 150, plinth: 0, rng: stream(hash(n.id)), given });
      ms += performance.now() - t0;
      const empty = r.decisions['layout.empty'] === 'yes';
      bump(counts, empty ? 'empty' : 'built'); if (empty) bump(counts, `empty ${zone}`);
      if (empty) {
        // why: lay it out without the fallback, and keep the refusal
        try { derive('layout', { footprint: input.footprint, context: input.context, height: 150, plinth: 0, given: { ...given, 'layout.empty': 'no' } }); }
        catch (e) { if (e instanceof Refusal) bump(why, `${zone}: ${e.message.replace(/[\d.]+/g, '#')}`); else throw e; }
      }
      for (const k of ['layout.plan', 'layout.garage', 'layout.parking']) if (r.decisions[k] !== undefined) bump(picks, `${k} ${r.decisions[k]}`);
    } catch (e) {
      ms += performance.now() - t0;
      bump(counts, 'threw'); bump(why, `threw: ${(e as Error).message.slice(0, 120)}`);
    }
  });
  console.log(`seed ${seed}`, counts, `${(ms / Math.max(1, counts.built ?? 1)).toFixed(2)} ms a lot`);
  console.log('why', why);
  console.log('picks', picks);
}
