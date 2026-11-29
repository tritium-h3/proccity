// Name forms: what kind of thing a name belongs to shows in its form (Flats, Park, Street), and the
// stem says which place it belongs with. Each kind has several weighted forms, some with prefixes and
// a few with no stem at all, so forms don't repeat (the owner asked for wide variety).

import type { DistrictType } from '../stages/districts/rules.js';
import { DESCRIBING, LETTERS, ORDINALS } from './words.js';
import { pick, weighted, type Namer } from './namer.js';

type Form = [number, (s: string) => string];
const form = (n: Namer, forms: Form[], stem: string) => weighted(n.rng, forms)(stem);

const TOWN = ['ton', 'ville', 'field', 'burg', 'wood', 'port', 'dale', 'ford', 'mont', ' Springs', ' Falls', ' Crossing', ' City', ' Harbor'];

export function cityName(n: Namer): string {
  const stem = n.stem([], ['surname', 'landscape', 'tree', 'mineral'], []);
  return weighted<() => string>(n.rng, [
    [6, () => stem + pick(n.rng, TOWN)],
    [2, () => `Port ${stem}`],
    [2, () => `${stem} Falls`],
    [1, () => `Mount ${stem}`],
    [1, () => `${stem}bridge`],
    [1, () => `New ${stem}`],
    [1, () => `Fort ${stem}`],
  ])().replace(/\s+/g, ' ');
}

export type TerrainKind = 'flat' | 'slope' | 'hills' | 'pond' | 'river';
export interface TerrainCtx {
  kind: TerrainKind; related: string[]; areaHa: number;
  /** relative height 0..1 within the site, and the slope's facing (1 sunny .. -1 shady) */
  height: number; sun: number; nearWater: boolean;
}

// Flats were levelled for building, but the land had a character before (the owner: wood, field,
// barrens…), so the names recall it; Flats itself is only one choice among many. Land by water
// also draws on wetland forms.
const FLAT_FORMS: Form[] = [
  [2, x => `${x} Flats`], [2, x => `${x} Fields`], [2, x => `${x} Woods`], [2, x => `${x} Meadows`], [1, x => `${x} Plain`],
  [1, x => `${x} Barrens`], [1, x => `${x} Prairie`], [1, x => `${x} Levels`], [1, x => `${x} Grove`], [1, x => `${x} Heath`],
  [1, x => `${x} Pasture`], [1, x => `${x} Orchard`], [1, x => `${x} Thicket`], [1, x => `${x} Pines`], [1, x => `${x} Glade`],
  [1, x => `${x} Common`], [1, x => `${x} Green`], [1, x => `${x} Range`], [1, x => `${x} Timber`], [1, x => `${x} Scrub`],
  [1, x => `${x} Clearing`], [1, x => `${x} Downs`],
];
const WET_FLAT_FORMS: Form[] = [
  [2, x => `${x} Bottoms`], [1, x => `${x} Marsh`], [1, x => `${x} Fen`], [1, x => `${x} Swamp`], [1, x => `${x} Landing`], [1, x => `${x} Bog`],
];

export function terrainName(n: Namer, c: TerrainCtx): string {
  const describing = [
    ...(c.height > 0.7 ? DESCRIBING.high : c.height < 0.25 ? DESCRIBING.low : []),
    ...(c.kind === 'slope' && c.sun > 0.3 ? DESCRIBING.sunny : c.kind === 'slope' && c.sun < -0.3 ? DESCRIBING.shady : []),
    ...(c.nearWater ? DESCRIBING.water : []),
    ...(c.kind === 'flat' ? DESCRIBING.flat : []),
    ...DESCRIBING.colour,
  ];
  const make = () => {
    const s = n.stem(c.related, c.kind === 'river' || c.kind === 'pond' ? ['surname', 'bird', 'tree', 'landscape'] : ['surname', 'tree', 'landscape', 'bird', 'mineral', 'flower'], describing);
    switch (c.kind) {
      case 'river': return form(n, [[5, x => `${x} River`], [2, x => `${x} Creek`], [1, x => `River ${x}`], [1, x => `${x} Run`]], s);
      case 'pond': return c.areaHa > 120
        ? form(n, [[4, x => `${x} Lake`], [2, x => `Lake ${x}`], [1, x => `${x} Reservoir`]], s)
        : form(n, [[4, x => `${x} Pond`], [1, x => `${x} Lake`], [1, x => `${x} Mere`], [1, x => `${x} Pool`]], s);
      case 'flat': return form(n, c.nearWater ? [...FLAT_FORMS, ...WET_FLAT_FORMS] : FLAT_FORMS, s);
      case 'slope': return form(n, [[4, x => `${x} Slope`], [2, x => `${x} Hillside`], [2, x => `${x} Rise`], [1, x => `${x} Bank`], [1, x => `${x} Brae`], [1, x => `${x} Side`]], s);
      case 'hills': return form(n, [[3, x => `${x} Hill`], [2, x => `${x} Heights`], [2, x => `${x} Ridge`], [1, x => `${x} Peak`], [1, x => `Mount ${x}`], [1, x => `${x} Knob`], [1, x => `${x} Hills`]], s);
    }
  };
  return n.unique(make, s => make().replace(/^\S+/, s));
}

const DISTRICT_FORMS: Record<DistrictType, Form[]> = {
  undeveloped: [[3, x => `${x} Woods`], [2, x => `${x} Common`], [2, x => `${x} Reserve`], [2, x => `${x} Fields`], [1, x => `${x} Wilds`], [1, x => `${x} Preserve`]],
  rural: [[3, x => `${x} Corners`], [2, x => `${x} Farms`], [2, x => `${x} Hollow`], [2, x => `${x} Valley`], [1, x => `${x} Mills`], [1, x => `${x} Station`], [1, x => `${x} Crossroads`]],
  suburban: [[3, x => `${x} Park`], [2, x => `${x} Estates`], [2, x => `${x} Gardens`], [2, x => `${x} Woods`], [1, x => `${x} Acres`], [1, x => `${x} Glen`], [1, x => `${x} Terrace`], [1, x => `${x} Manor`]],
  'town-core': [[3, x => `Old ${x}`], [3, x => `${x} Village`], [2, x => `${x} Green`], [1, x => `${x} Town`], [1, x => `${x} Center`]],
  'town-business': [[3, x => `${x} Crossing`], [2, x => `${x} Junction`], [2, x => `${x} Market`], [1, x => `${x} Commons`], [1, x => `${x} Plaza`]],
  'low-urban': [[3, x => `${x} Hill`], [2, x => `${x} End`], [2, x => `${x} Row`], [1, x => `${x}town`], [1, x => `Little ${x}`], [1, x => `${x} Flats`]],
  urban: [[3, x => `${x} Square`], [2, x => `The ${x}`], [2, x => `${x} Side`], [1, x => `${x} Quarter`], [1, x => `${x} Point`]],
  financial: [[3, x => `the ${x} District`], [2, x => `${x} Center`], [1, x => `${x} Plaza`]],
};

export interface DistrictCtx { type: DistrictType; related: string[]; slope: boolean; compass?: string }

export function districtName(n: Namer, c: DistrictCtx): string {
  const make = () => {
    // Downtown, once: no stem at all.
    if (c.type === 'financial' && !n.has('Downtown') && n.rng() < 0.5) { n.lastStem = ''; return 'Downtown'; }
    const s = n.stem(c.related, c.type === 'suburban' ? ['tree', 'flower', 'bird', 'surname', 'landscape'] : ['surname', 'landscape', 'tree', 'bird'], DESCRIBING.colour);
    const forms = c.type === 'suburban' && c.slope ? [...DISTRICT_FORMS.suburban, [3, (x: string) => `${x} Heights`] as Form] : DISTRICT_FORMS[c.type];
    const name = form(n, forms, s);
    return c.compass ? `${c.compass} ${name.replace(/^the /, '')}` : name;
  };
  return n.unique(make, s => form(n, DISTRICT_FORMS[c.type], s));
}

export interface ArterialCtx {
  /** stems of where the route leads (its far end's district and region), nearest first */
  toward: string[];
  exit: boolean;
}

export function arterialName(n: Namer, c: ArterialCtx): string {
  const make = () => {
    if (c.exit && n.rng() < 0.4) {
      n.lastStem = '';
      return weighted<() => string>(n.rng, [
        [3, () => `Route ${1 + Math.floor(n.rng() * 99)}`],
        [2, () => `Highway ${1 + Math.floor(n.rng() * 99)}`],
        [1, () => `County Road ${1 + Math.floor(n.rng() * 40)}`],
      ])();
    }
    // Named for where it goes (the owner: Mitchell Highway goes to Mitchell Flats), with a
    // familiarity-scaled chance; else anything.
    let s: string;
    if (c.toward.length && n.rng() < 0.4 + 0.5 * n.familiarity) n.lastStem = s = c.toward[0];
    else s = n.stem(c.toward, ['surname', 'landscape', 'tree']);
    return form(n, [[4, x => `${x} Road`], [3, x => `${x} Avenue`], [2, x => `${x} Boulevard`], [2, x => `${x} Highway`], [1, x => `${x} Pike`], [1, x => `${x} Turnpike`], [1, x => `Old ${x} Road`], [1, x => `${x} Parkway`]], s);
  };
  return n.unique(make, s => `${s} Road`);
}

export type StreetStyle = 'suburban' | 'rural' | 'town' | 'dense';
export interface StreetCtx {
  category: 'C' | 'L'; style: StreetStyle; related: string[];
  curving: boolean; steep: boolean;
  /** a place in a numbered or lettered series of parallel streets, when there is one */
  series?: { kind: 'ordinal' | 'letter'; index: number };
}

const POOLS: Record<StreetStyle, Parameters<Namer['stem']>[1]> = {
  suburban: ['tree', 'flower', 'bird', 'surname'],
  rural: ['surname', 'landscape', 'tree'],
  town: ['surname', 'landscape', 'tree'],
  dense: ['surname', 'tree', 'landscape'],
};

export function streetName(n: Namer, c: StreetCtx): string {
  const suffixes = (): Form[] => {
    if (c.category === 'C') return [[4, x => `${x} Avenue`], [2, x => `${x} Boulevard`], [2, x => `${x} Street`], [1, x => `${x} Parkway`], [1, x => `${x} Way`]];
    if (c.curving) return [[3, x => `${x} Drive`], [2, x => `${x} Circle`], [1, x => `${x} Crescent`], [1, x => `${x} Loop`]];
    if (c.steep) return [[2, x => `${x} Terrace`], [1, x => `${x} Hill Road`], [1, x => `${x} Street`]];
    switch (c.style) {
      case 'suburban': return [[3, x => `${x} Drive`], [3, x => `${x} Lane`], [2, x => `${x} Court`], [2, x => `${x} Way`], [1, x => `${x} Place`], [1, x => `${x} Trail`]];
      case 'rural': return [[4, x => `${x} Road`], [3, x => `${x} Lane`], [1, x => `${x} Trail`], [1, x => `${x} Run`]];
      case 'town': return [[5, x => `${x} Street`], [2, x => `${x} Lane`], [1, x => `${x} Place`], [1, x => `${x} Row`], [1, x => `${x} Alley`]];
      case 'dense': return [[6, x => `${x} Street`], [1, x => `${x} Place`], [1, x => `${x} Way`]];
    }
  };
  const make = () => {
    if (c.series) {
      n.lastStem = '';
      const label = c.series.kind === 'ordinal' ? ORDINALS[c.series.index % ORDINALS.length] : LETTERS[c.series.index % LETTERS.length];
      return `${label} ${c.category === 'C' ? 'Avenue' : 'Street'}`;
    }
    return form(n, suffixes(), n.stem(c.related, POOLS[c.style]));
  };
  return n.unique(make, s => form(n, suffixes(), s));
}
