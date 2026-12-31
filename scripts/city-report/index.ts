// The city report: makes many cities, measures them, and writes docs/city-report/ (a page, its pictures, and the numbers).
// It's compared with the numbers on `main`, so on a branch it shows what the branch changes.
// Usage: npx tsx scripts/city-report/index.ts [how many seeds, default 20]        (about a minute)

import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism, freemem } from 'node:os';
import { TYPES } from '../../src/stages/districts/rules.js';
import { density, downtown, jumps, landUse, maps } from './draw.js';
import { CLIFF, FLOOR, LAND_USES, measure, type LandUse, type Measured } from './measure.js';

const DIR = 'docs/city-report';
const sum = (v: number[]) => v.reduce((a, b) => a + b, 0), mean = (v: number[]) => sum(v) / (v.length || 1);

/** One process a city, a few at a time: each takes a core and over a gigabyte. */
async function measureAll(seeds: number[]): Promise<Measured[]> {
  const out: Measured[] = [], left = [...seeds], at = Math.max(1, Math.min(seeds.length, Math.floor(availableParallelism() * 0.65), Math.floor(freemem() / 2e9)));
  const one = (seed: number) => new Promise<Measured>((ok, bad) => {
    const p = spawn(process.execPath, [...process.execArgv, process.argv[1], '--seed', String(seed)], { stdio: ['ignore', 'pipe', 'inherit'] }), text: Buffer[] = [];
    p.stdout.on('data', d => text.push(d));
    p.on('error', bad);
    p.on('close', code => (code ? bad(new Error(`seed ${seed} failed`)) : ok(JSON.parse(Buffer.concat(text).toString()) as Measured)));
  });
  await Promise.all(Array.from({ length: at }, async () => { for (let s = left.shift(); s !== undefined; s = left.shift()) { out.push(await one(s)); process.stderr.write(`${out.length}/${seeds.length} `); } }));
  process.stderr.write('\n');
  return out.sort((a, b) => a.seed - b.seed);
}

type Figure = { name: string; of: (m: Measured) => number; show: (v: number) => string; /** what it should come to */ want?: string };
const landFor = (m: Measured, u: LandUse) => sum(TYPES.map(t => m.uses[t][u]));
const residents = (m: Measured) => m.floor.homes / FLOOR.resident, jobs = (m: Measured) => m.floor.offices / FLOOR.office + m.floor.shops / FLOOR.shop;
const percent = (v: number) => `${(100 * v).toFixed(v > 0 && v < 0.0995 ? 1 : 0)}%`, count = (v: number) => (v >= 9.995e5 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e5 ? `${Math.round(v / 1000)}k` : v >= 100 ? Math.round(v).toLocaleString('en-US') : String(+v.toFixed(1)));
const meters = (v: number) => `${Math.round(v / 5) * 5} m`;
const share = (a: number, b: number) => (b ? a / b : 0);

const FIGURES: { group: string; figures: Figure[] }[] = [
  { group: 'Land', figures: [
    { name: 'Empty land', of: m => share(landFor(m, 'empty'), m.land), show: percent, want: 'none' },
    { name: 'Parks', of: m => share(landFor(m, 'parks'), m.land), show: percent, want: 'some, everywhere' },
    { name: 'Services (civic and utilities)', of: m => share(landFor(m, 'services'), m.land), show: percent, want: 'some, everywhere' },
    { name: 'Open space', of: m => share(landFor(m, 'open'), m.land), show: percent },
    { name: 'Farmland', of: m => share(landFor(m, 'farms'), m.land), show: percent },
    { name: 'Spare ground', of: m => share(landFor(m, 'spare'), m.land), show: percent },
    { name: 'Streets', of: m => share(landFor(m, 'streets'), m.land), show: percent },
    { name: 'Downtown (Financial)', of: m => share(sum(LAND_USES.map(u => m.uses.financial[u])), m.land), show: percent, want: 'under 3%' },
  ] },
  { group: 'Density', figures: [
    { name: 'Borders that are cliffs', of: m => share(sum(m.jumps.slice(CLIFF)), sum(m.jumps.slice(1))), show: percent, want: 'few' },
    { name: 'Downtown’s border on Countryside', of: m => share(m.downtown.countryside, sum(Object.values(m.downtown))), show: percent, want: 'none' },
  ] },
  { group: 'People', figures: [
    { name: 'Residents', of: residents, show: count },
    { name: 'Jobs', of: jobs, show: count },
    { name: 'Jobs a resident', of: m => share(jobs(m), residents(m)), show: v => v.toFixed(2), want: 'about 0.5' },
    { name: 'Buildings', of: m => m.buildings, show: count },
    { name: 'Over 30 m high', of: m => m.towers, show: count },
  ] },
  { group: 'Walks from home, in town', figures: [
    { name: 'To a park or shore', of: m => m.walk.park[0], show: meters, want: 'as short as can be' },
    { name: 'To a park or shore, nine in ten homes within', of: m => m.walk.park[1], show: meters },
    { name: 'To a school', of: m => m.walk.school[0], show: meters },
    { name: 'To a school, nine in ten homes within', of: m => m.walk.school[1], show: meters },
    { name: 'To a fire station', of: m => m.walk['fire-station'][0], show: meters },
    { name: 'To a fire station, nine in ten homes within', of: m => m.walk['fire-station'][1], show: meters },
    { name: 'To a hospital', of: m => m.walk.hospital[0], show: meters },
  ] },
  { group: 'What went wrong', figures: [
    { name: 'Pieces that gave up at a stage’s boundary', of: m => m.gaveUp, show: count, want: '0' },
    { name: 'Lots nothing fits on', of: m => share(m.refused, m.lots), show: percent, want: 'few' },
    { name: 'Blocks with no zone', of: m => m.unzoned, show: count, want: 'few' },
    { name: 'Arterial dead ends', of: m => m.deadEnds, show: count, want: 'few' },
    { name: 'Loops round one or two districts', of: m => m.localLoops, show: count, want: 'few' },
    { name: 'Districts with one way in', of: m => m.oneWayIn, show: count },
  ] },
  { group: 'Cost', figures: [
    { name: 'Size saved, gzipped', of: m => m.gzipMb, show: v => `${v.toFixed(1)} MB` },
    { name: 'Size in memory, as JSON', of: m => m.mb, show: v => `${Math.round(v)} MB` },
  ] },
];

type Saved = { seeds: number[]; figures: Record<string, number[]> };
const saved = (all: Measured[]): Saved => ({ seeds: all.map(m => m.seed), figures: Object.fromEntries(FIGURES.flatMap(g => g.figures.map(f => [f.name, all.map(m => +f.of(m).toPrecision(5))]))) });
/** The numbers on `main`, if it has any for the same seeds. */
function before(seeds: number[]): Saved | null {
  try {
    const s = JSON.parse(execFileSync('git', ['show', `main:${DIR}/numbers.json`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })) as Saved;
    return JSON.stringify(s.seeds) === JSON.stringify(seeds) ? s : null;
  } catch { return null; }
}

function page(all: Measured[], now: Saved, was: Saved | null): string {
  const changed = !!was && JSON.stringify(was.figures) !== JSON.stringify(now.figures);
  const row = (f: Figure) => {
    const v = now.figures[f.name], old = was?.figures[f.name];
    return `| ${f.name} | **${f.show(mean(v))}** |${changed ? ` ${old ? f.show(mean(old)) : '–'} |` : ''} ${f.show(Math.min(...v))} – ${f.show(Math.max(...v))} | ${f.want ?? ''} |`;
  };
  const table = ({ group, figures }: typeof FIGURES[number]) => `### ${group}\n\n| | average |${changed ? ' on main |' : ''} lowest – highest | want |\n|---|--:|${changed ? '--:|' : ''}--:|---|\n${figures.map(row).join('\n')}\n`;
  const each = [['Parks', 'parks'], ['Open space', 'open'], ['Farmland', 'farms'], ['Borders that are cliffs', 'cliffs'], ['Residents', 'residents'], ['Jobs', 'jobs'], ['Buildings', 'buildings'], ['Over 30 m high', 'over 30 m'], ['Lots nothing fits on', 'lots refused']] as const;
  const find = (name: string) => FIGURES.flatMap(g => g.figures).find(f => f.name === name)!;
  const v = (name: string) => { const f = find(name); return f.show(mean(now.figures[name])); };
  return `# City report

*${all.length} cities, seeds ${all[0].seed}–${all.at(-1)!.seed}, at the default settings. Made by \`npx tsx scripts/city-report/index.ts\`: don't edit it by hand.*

**On average ${v('Parks')} of the land is parks, ${v('Services (civic and utilities)')} schools, churches and other services, ${v('Open space')} open space and ${v('Farmland')} farmland; ${v('Empty land')} is empty. ${v('Borders that are cliffs')} of the borders between densities are cliffs.
There are ${v('Residents')} residents and ${v('Jobs')} jobs.**

![Every city, colored by density](maps.svg)

## Land

![What land is used for, in the whole city and in each type of district](land-use.svg)

"Spare" is ground inside blocks that no lot reaches (behind the houses, in rural land) and lots left vacant. "Empty" is land with
no zone, or nothing on it at all.

## Density

![Share of land at each density step](density.svg)

![How many steps density jumps across borders](jumps.svg)

![What stands beside downtown](downtown.svg)

## The numbers

${FIGURES.map(table).join('\n')}
<details>
<summary>City by city</summary>

| seed | ${each.map(e => e[1]).join(' | ')} |
|--:|${each.map(() => '--:|').join('')}
${all.map((m, i) => `| ${m.seed} | ${each.map(([name]) => find(name).show(now.figures[name][i])).join(' | ')} |`).join('\n')}

</details>

## How it's measured

- **Residents and jobs are rough**: ${FLOOR.resident} m² of floor a resident, ${FLOOR.office} m² an office job, ${FLOOR.shop} m² a shop job. They're for comparing one version with another.
- **A walk** is straight from the middle of a home's lot to the middle of the park's, half of all residents living nearer.
- **A border** is where land at two different densities meets, or two types of district for downtown's. The two sides of a road meet; the two banks of a river don't.
- **Density steps** run from 0 (countryside) and 1 (rural) to 9 (the middle of downtown), as in \`src/stages/subdistricts/rules.ts\`.
`;
}

if (process.argv[2] === '--seed') process.stdout.write(JSON.stringify(measure(Number(process.argv[3]))));
else {
  const seeds = Array.from({ length: Number(process.argv[2] ?? 20) }, (_, i) => i + 1), all = await measureAll(seeds), now = saved(all);
  mkdirSync(DIR, { recursive: true });
  const put = (name: string, s: string) => writeFileSync(`${DIR}/${name}`, s);
  put('maps.svg', maps(all)); put('land-use.svg', landUse(all)); put('density.svg', density(all)); put('jumps.svg', jumps(all)); put('downtown.svg', downtown(all));
  put('numbers.json', `${JSON.stringify(now, null, 1)}\n`);
  put('README.md', page(all, now, before(seeds)));
  console.log(`${DIR}/README.md: ${all.length} cities, ${Math.round(mean(all.map(m => m.seconds)))} s each`);
}
