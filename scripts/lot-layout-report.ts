// Lot layout against a real city: every LR lot as a lot's context (the bridge's conversion), laid out
// by the lot level with a stream per lot. Counts what ends empty and why, what was chosen, and time.
// Usage: npx tsx scripts/lot-layout-report.ts [seed ...]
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
    if (n.kind !== 'lot' || zoneOf.get(n.id) !== 'LR') return;
    bump(counts, 'LR lots');
    if (n.attrs.vacant) { bump(counts, 'vacant (mandated empty)'); return; }
    const input = lotFromCity(n.geometry.footprint[0][0] as [number, number][], String(n.attrs.edges ?? ''), n.attrs.front as string | undefined);
    if (!input) { bump(counts, 'no usable footprint'); return; }
    const bad = checkConvexFootprint(input.footprint);
    if (bad) { bump(counts, 'footprint refused'); bump(why, `footprint: ${bad.replace(/[\d.]+/g, '#')}`); return; }
    const t0 = performance.now();
    try {
      const r = derive('lot', { footprint: input.footprint, context: input.context, height: 12, plinth: 0, rng: stream(hash(n.id)), given: input.front !== undefined ? { 'lot.front': input.front } : {} });
      ms += performance.now() - t0;
      bump(counts, `form ${r.decisions['lot.form']}`);
      if (r.decisions['lot.form'] === 'empty') {
        // why: lay it out without the fallback, and keep the refusal
        try { derive('lot', { footprint: input.footprint, context: input.context, height: 12, plinth: 0, given: { 'lot.form': 'house', ...(input.front !== undefined ? { 'lot.front': input.front } : {}) } }); }
        catch (e) { if (e instanceof Refusal) bump(why, e.message.replace(/[\d.]+/g, '#')); else throw e; }
      }
      for (const k of ['lot.plan', 'lot.garage', 'lot.drive']) if (r.decisions[k] !== undefined) bump(picks, `${k} ${r.decisions[k]}`);
    } catch (e) {
      ms += performance.now() - t0;
      bump(counts, 'threw'); bump(why, `threw: ${(e as Error).message.slice(0, 120)}`);
    }
  });
  console.log(`seed ${seed}`, counts, `${(ms / Math.max(1, counts['form house'] ?? 1)).toFixed(2)} ms a lot`);
  console.log('why', why);
  console.log('picks', picks);
}
