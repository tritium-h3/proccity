// What a city's stages were handed and couldn't make (src/pipeline/gaveUp.ts): how many of each kind, and with a word of
// one (a zone, a reason), those pieces in full. Usage: npx tsx scripts/gave-up.ts [seed] [word]
import { createCityDoc } from '../src/doc/create.js';
import { inFull, kindsOf } from '../src/pipeline/gaveUp.js';
import { generate } from '../src/pipeline/generate.js';
import { STAGES } from '../src/stages/index.js';

const seed = Number(process.argv[2] ?? 1), word = process.argv[3];
const doc = { ...createCityDoc({ name: 'g', seed, now: 'n', id: 'o', stages: STAGES }), generatedThrough: STAGES.length - 1 };
const { gaveUp } = generate({ doc, fromStage: 0, stages: STAGES });
console.log(`seed ${seed}: ${gaveUp.length} gave up`);
for (const k of kindsOf(gaveUp)) console.log(`${String(k.count).padStart(6)}  ${k.kind}\n        ${k.pieces.join('\n        ')}`);
if (word) for (const g of gaveUp) { const line = inFull(g); if (line.includes(word)) console.log(line); }
