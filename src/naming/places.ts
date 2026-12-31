// Names for places: parks, schools, churches, woods … (2026-12-31-places-design.md, section 3). A name is a stem and a form. The city
// hands each block set aside for one a stem no other place of its kind has (`placeStems`); its lot makes the name, by what
// it's for (`placeName`). So a lot given another use keeps its stem and changes its form, and no other's name moves.

import { pieceStream } from '../levels/decide.js';
import { inventStem, pick, weighted, type Namer, type Rng } from './namer.js';
import { FAITH, WORDS, type Pool } from './words.js';

/** What a place is called after. */
export interface PlaceStem { text: string; from: 'person' | 'district' | 'street' | 'word' | 'saint' | 'virtue'; /** a fire station's */ number?: number }
type From = PlaceStem['from'];

/** A place to be named: what tells it from others, what must not share its stem, and what's near to call it after. */
export interface ToName { key: string; kind: string; use?: string; /** a large park, called after more than a street */ large?: boolean; district?: string; streets: string[] }

const WORD_POOLS: Pool[] = ['tree', 'tree', 'bird', 'flower', 'landscape', 'mineral'];
const AFTER: Record<string, [number, From][]> = {
  PK: [[4, 'person'], [3, 'word'], [2, 'street'], [1, 'district']],
  school: [[5, 'person'], [2, 'district'], [2, 'street'], [2, 'word']],
  library: [[3, 'district'], [2, 'person'], [2, 'street']],
  'fire-station': [[1, 'district']],
  hospital: [[3, 'district'], [2, 'saint'], [2, 'person'], [2, 'word']],
  worship: [[4, 'saint'], [4, 'virtue'], [3, 'district'], [2, 'street']],
  cemetery: [[4, 'word'], [2, 'person'], [1, 'district']],
  UT: [[3, 'street'], [2, 'district'], [1, 'word']],
  OS: [[3, 'word'], [2, 'person'], [1, 'district']],
};
const LARGE: [number, From][] = [[3, 'person'], [2, 'word'], [2, 'district']];
/** fire stations are numbered up to this, and on from there only where a city has more */
const STATIONS = 40;

/** A stem for each place, none shared within a kind, nor a park's with a district (Reed Park). Each draws from a stream of its own, so one more or less seldom renames another. */
export function placeStems(places: ToName[], n: Namer, districts: string[] = []): Map<string, PlaceStem> {
  const taken = new Set(districts.map(d => `PK  ${d.split(' ').slice(0, -1).join(' ')}`.toLowerCase())), numbers = new Set<number>(), out = new Map<string, PlaceStem>();
  for (const p of places) {
    const { rng } = n.on(`place ${p.key}`), after = p.large ? LARGE : AFTER[p.use && AFTER[p.use] ? p.use : p.kind] ?? AFTER.PK;
    const draw = (): PlaceStem => {
      const from = weighted(rng, after);
      if (from === 'district' && p.district) return { from, text: p.district.replace(/^the /i, '') };
      if (from === 'street' && p.streets.length) return { from, text: pick(rng, p.streets) };
      if (from === 'saint') return { from, text: pick(rng, FAITH.saints) };
      if (from === 'virtue') return { from, text: pick(rng, FAITH.virtues) };
      if (from === 'word') { const c = n.choose([], WORD_POOLS); return { from, text: c.stem }; }
      return { from: 'person', text: pick(rng, WORDS.surname) };
    };
    const free = (s: PlaceStem) => !taken.has(`${p.kind} ${p.use ?? ''} ${s.text}`.toLowerCase());
    let stem = draw();
    for (let i = 0; i < 12 && !free(stem); i++) stem = draw();
    // (its kind's usual stems are used up: a surname, or a made-up word)
    for (let i = 0; !free(stem); i++) stem = i < 24 ? { from: 'person', text: pick(rng, WORDS.surname) } : { from: 'word', text: inventStem(rng) };
    taken.add(`${p.kind} ${p.use ?? ''} ${stem.text}`.toLowerCase());
    if (p.use === 'fire-station') {
      let k = 1 + Math.floor(rng() * STATIONS);
      for (let i = 0; i < STATIONS && numbers.has(k); i++) k = (k % STATIONS) + 1;
      while (numbers.has(k)) k++;
      numbers.add(k); stem.number = k;
    }
    out.set(p.key, stem);
  }
  return out;
}

type Form = [number, (s: string) => string, From?];
const FORMS: Record<string, Form[]> = {
  park: [[6, x => `${x} Park`], [1, x => `${x} Commons`], [1, x => `${x} Green`], [1, x => `${x} Gardens`], [3, x => `${x} Memorial Park`, 'person']],
  plaza: [[5, x => `${x} Plaza`], [1, x => `${x} Court`], [2, x => (WORDS.tree.includes(x) && !/[shxy]$/.test(x) ? `Plaza of the ${x}s` : `${x} Plaza`), 'word']],
  square: [[1, x => `${x} Square`]],
  playground: [[4, x => `${x} Playground`], [1, x => `${x} Play Park`]],
  'sports-field': [[3, x => `${x} Field`], [2, x => `${x} Fields`], [1, x => `${x} Athletic Field`], [1, x => `${x} Ballpark`]],
  school: [[5, x => `${x} Elementary School`], [2, x => `${x} Middle School`], [2, x => `${x} High School`], [1, x => `${x} Academy`]],
  library: [[3, x => `${x} Library`], [2, x => `${x} Branch Library`]],
  hospital: [[3, x => `${x} General Hospital`], [2, x => `${x} Medical Center`], [2, x => `${x} Hospital`], [3, x => `${x} Memorial Hospital`, 'person']],
  worship: [
    [4, x => `${x} Church`, 'saint'], [2, x => `${x} Catholic Church`, 'saint'], [1, x => (x.startsWith('St.') ? `${x} Orthodox Church` : `${x} Catholic Church`), 'saint'], [1, x => (x.startsWith('St.') ? `${x} Episcopal Church` : `${x} Church`), 'saint'],
    [2, x => `${x} Baptist Church`, 'virtue'], [1, x => `${x} AME Church`, 'virtue'], [1, x => `${x} Lutheran Church`, 'virtue'], [1, x => `${x} Methodist Church`, 'virtue'], [1, x => `${x} Community Church`, 'virtue'],
    ...(['district', 'street'] as const).flatMap((f): Form[] => [[2, x => `${x} Mosque`, f], [2, x => `Islamic Center of ${x}`, f], [2, x => `${x} Synagogue`, f], [2, x => `${x} Hebrew Congregation`, f], [2, x => `${x} Hindu Temple`, f],
      [2, x => `${x} Buddhist Temple`, f], [2, x => `${x} Gurdwara`, f], [1, x => `${x} Presbyterian Church`, f], [1, x => `${x} Friends Meeting House`, f]]),
    [1, x => `${x} Chapel`],
  ],
  cemetery: [[4, x => `${x} Cemetery`], [2, x => `${x} Memorial Gardens`, 'person'], [1, x => `${x} Hill Cemetery`, 'word'], [1, x => `${x} Burying Ground`]],
  substation: [[1, x => `${x} Substation`]],
  'water-works': [[2, x => `${x} Water Works`], [1, x => `${x} Pumping Station`]],
  depot: [[3, x => `${x} Depot`], [1, x => `${x} Service Yard`]],
  woods: [[3, x => `${x} Woods`], [1, x => `${x} Forest`], [1, x => `${x} Preserve`]],
  meadow: [[3, x => `${x} Meadow`], [1, x => `${x} Common`]],
  shore: [[3, x => `${x} Shore`], [1, x => `${x} Waterfront`], [1, x => `${x} Reach`]],
};

/** A place's name, by what it's for: none for farmland. The same stem and use always make the same name (a wood in several blocks is one wood). */
export function placeName(use: string, stem: PlaceStem): string | undefined {
  if (use === 'fire-station') return stem.number === undefined ? `${stem.text} Fire Station` : `Fire Station ${stem.number}`;
  const all = FORMS[use];
  if (!all) return undefined;
  const mine = all.filter(([, , from]) => from === stem.from), fit = mine.length && use === 'worship' ? mine : all.filter(([, , from]) => !from || from === stem.from);
  // (no Reed Park Park, nor Oak Hill Hill Cemetery)
  const words = stem.text.toLowerCase().split(' ').map(w => w.replace(/s$/, '')), twice = (name: string) => words.some(w => name.toLowerCase().split(' ').filter(x => x.replace(/s$/, '') === w).length > words.filter(x => x === w).length);
  const good = fit.filter(([, f]) => !twice(f(stem.text))), rng: Rng = pieceStream(0, `${use} ${stem.text}`);
  return weighted(rng, (good.length ? good : fit).map(([w, f]): [number, (s: string) => string] => [w, f]))(stem.text);
}
