// building: every building the layout makes, the start of the buildings stage
// (docs/superpowers/specs/2026-12-12-buildings-stage-design.md). It decides a style from what the
// building is (its zone, so its density and uses, and its role: the lot's main building or a garage),
// its volume and what's mandated; the style narrows everything below. House styles divide through
// `house`; the others through `stack`: a base where the ground falls, then stories in bands by use
// (shops, offices, apartments, from the ground up), then a flat roof. A compound footprint stacks
// each part alike: its walls where parts meet are inside the building.

import { checkFootprint } from './footprint.js';
import { ZONE_CODES } from './layout.js';
import { choices, HOUSE_STYLES, margins, ROOFS, standsIn, STYLES, suits, WALLS, type Weights } from './house.js';
import { GLASS } from './palette.js';
import { partsOf, setback, splitHeight } from './shape.js';
import { choice, number } from './entries.js';
import { none } from './decide.js';
import { countCandidates, countName, DECK, followsHeight, heightCandidates, heightName, partsFor, roofFor, STORY, usesOf } from './stories.js';
import type { Candidates, Decisions, Declared, Entry, Level, RuleKit, Shape, Start } from './types.js';

export const ROLES = ['main', 'garage'] as const;
/** The styles that aren't houses, weighted by density and use (settings to tune, not fixed). */
function stackWeights(zone: string): Weights {
  const d = zone[0], offices = zone.includes('O') && !zone.includes('R');
  if (d === 'L') return { stucco: 3, brick: 1, concrete: 1 };
  if (d === 'H') return { brick: 3, stucco: 2, concrete: 0.5 };
  if (d === 'M') return { brick: 2, stucco: 1, concrete: 2, ...(offices ? { glass: 1 } : {}) };
  return offices ? { glass: 3, concrete: 2 } : { concrete: 3, glass: 1, brick: 1 };
}

const zoneOf = (k: RuleKit) => String(k.attr('block.zone'));

/** What a lot's buildings share (2026-12-12: a garage looks like its house, a campus like one
 *  development): its first main building decides them, and the rest are given them. */
export const LOT_DECISIONS = ['building.style', 'wall.color', 'roof.color'] as const;

/** The house styles that can stand on a building's footprint, in its height: they need one part of four corners near
 *  square (`checkFootprint`), as their roofs assume. */
export const houseStyles = (s: Shape, plinth: number, garage: boolean, stories: Declared | undefined): string[] =>
  (s.parts || checkFootprint(s.poly) ? [] : HOUSE_STYLES.filter(name => standsIn(STYLES[name], s.sides, s.poly, s.high, plinth, garage, stories)));

/** The styles a row block of this zone chooses among, by weight: for houses, the house styles all of them can take
 *  (`houses`); without any, or for the rest, the others by density and use. */
export const rowStyles = (zone: string, houses: readonly string[] = HOUSE_STYLES): Candidates => {
  const home = zone === 'LR' || zone === 'HR';
  const usual = home && houses.length ? Object.fromEntries(houses.map(n => [n, STYLES[n].weight])) : stackWeights(zone);
  // (another house style may still be declared: it holds on those that can take it)
  return withUnusual(usual, home ? HOUSE_STYLES : []);
};

/** The usual styles, and any other that stands anywhere (stories under a flat roof): unusual here, but a
 *  user may declare it. */
const withUnusual = (usual: Weights, more: readonly string[] = []): Candidates => ({ values: [
  ...Object.entries(usual).map(([value, weight]) => ({ value, weight })),
  ...Object.keys(STYLES).filter(n => (STYLES[n].flat || more.includes(n)) && !(n in usual)).map(value => ({ value, unusual: true })),
] });

export const buildingStart: Start = {
  level: 'building',
  title: 'Building',
  category: 'building',
  sample: { width: 12, depth: 9, height: 10 },
  ranges: { width: [4.2, 60], depth: [4.2, 60], height: [3, 99] },
};

const ON_LOT = { setAt: 'layout' };
export const buildingDecisions: Entry[] = [
  choice('building.role', 'Role', ROLES, { labels: { main: 'Main building' } }),
  choice('building.style', 'Style', Object.keys(STYLES)),
  choice('building.row', 'Row alike', ['uniform', 'one-style', 'eclectic'], { setAt: 'block', help: 'How alike a row\u2019s buildings are: one style and its colors, one style, or each its own' }),
  number('stack.shop-height', 'Shop story height', [STORY.shop[0], STORY.shop[1]], 0.1, 'm', ON_LOT),
  number('stack.office-height', 'Office story height', [STORY.office[0], STORY.office[1]], 0.1, 'm', ON_LOT),
  number('stack.home-height', 'Apartment story height', [STORY.home[0], STORY.home[1]], 0.1, 'm', ON_LOT),
  // (the layout needs these for the height: they're held on the lot)
  number('stack.shop-stories', 'Shop stories', [0, 30], 1, undefined, ON_LOT),
  number('stack.office-stories', 'Office stories', [0, 42], 1, undefined, ON_LOT),
  number('stack.home-stories', 'Apartment stories', [0, 53], 1, undefined, ON_LOT),
];

export const buildingLevels: Record<string, Level> = {
  // What the building is (given by the city: its zone and role; never retried), then its style: a house style where
  // houses stand (a main building or its garage in a residential zone of low or high density, on one
  // part) and one fits the volume, else one of the others.
  building(s, k) {
    const zone = String(k.decide('block.zone', { values: ZONE_CODES.map(value => ({ value, weight: value === 'LR' ? 1 : 0 })), fixed: true }));
    const garage = k.decide('building.role', { values: ROLES.map(value => ({ value, weight: value === 'main' ? 1 : 0 })), fixed: true }) === 'garage';
    const houses = zone === 'LR' || zone === 'HR' ? houseStyles(s, k.plinth, garage, k.declared('body.stories')) : [];
    let fit: Weights = Object.fromEntries(houses.map(name => [name, STYLES[name].weight]));
    if (!Object.keys(fit).length) {
      if (zone === 'LR' || zone === 'HR') {
        if (s.parts) k.refuse('a house on several parts waits for wings');
        fit = { stucco: 2, brick: 1 };
      } else fit = stackWeights(zone);
    }
    if (!Object.keys(fit).length) k.refuse(`no style fits in ${s.high.toFixed(1)} m on this footprint`);
    // those that go with what's declared of what a style restricts: three stories, a color
    const suited = Object.fromEntries(Object.entries(fit).filter(([name]) => suits(STYLES[name], k.declared, garage)));
    const style = String(k.decide('building.style', withUnusual(Object.keys(suited).length ? suited : fit)));
    k.add(STYLES[style]?.flat ? 'stack' : 'house', s);
  },
  // Stories in bands by use, from the ground up, then the roof's space; a base where the ground falls,
  // with steps up to the doors (a compound has a plain foundation under each part).
  stack(s, k) {
    const style = STYLES[String(k.attr('building.style'))];
    const ms = s.parts ? [] : margins(s.sides, 0, k.plinth);
    const pieces = splitHeight(s, k.plinth > 0 ? [k.plinth, '1r'] : ['1r']);
    if (k.plinth > 0) {
      const base = pieces.shift()!;
      if (s.parts) partsOf(base).forEach(p => k.add('foundation', p));
      else k.add('base', base, { 'house.setback': ms });
    }
    const b = pieces[0], room = b.high - b.low, roof = roofFor(k.declared), parts = partsFor(zoneOf(k), k.declared);
    // How many stories each use takes, from the ground up: enough to fill the height, where they may.
    const counts: number[] = [], follows = followsHeight(k.declared);
    let settled = { n: 0, span: [0, 0] as [number, number] };
    parts.forEach((p, i) => {
      const c = countCandidates(p, room, roof, settled, parts.slice(i + 1));
      if (none(c)) k.refuse(`no room for a story in ${room.toFixed(1)} m`);
      const n = Number(k.decide(countName(p.use), { ...c, follows }));
      counts.push(n);
      settled = { n: settled.n + n, span: [settled.span[0] + n * p.h[0], settled.span[1] + n * p.h[1]] };
    });
    // Then how high they are, stretched to meet the roof.
    const walls: [number, number] = [room - roof[1], room - roof[0]], hs: number[] = [];
    const rest = parts.map((p, i): [number, number] => [counts[i] * p.h[0], counts[i] * p.h[1]]);
    parts.forEach((p, i) => {
      if (!counts[i]) { hs.push(0); return; }
      const h = Number(k.decide(heightName(p.use), { ...heightCandidates(p.use, p.h, counts[i], walls, rest.filter((_, j) => j !== i)), follows }));
      hs.push(h);
      rest[i] = [counts[i] * h, counts[i] * h];
    });
    const stories = parts.flatMap((p, i) => Array.from({ length: counts[i] }, () => ({ use: p.use, h: hs[i] })));
    // what every wall shares
    k.decide('wall.color', choices(style.walls));
    k.decide('wall.window-style', choices(style.windows));
    const total = stories.reduce((t, x) => t + x.h, 0), over = Math.min(room - total, roof[1]);
    const [lower, space, air] = room - total - over > 0.01 ? splitHeight(b, [total, over, '1r']) : splitHeight(b, [total, '1r']);
    let core: Shape = lower;
    if (!s.parts) { const r = setback(lower, ms); r.ring.forEach(x => k.add('void', x)); core = r.core; }
    splitHeight(core, stories.map(x => x.h)).forEach((st, j) => k.add('story', st, { 'stack.use': stories[j].use }));
    k.add('roof', space);
    if (air) k.add('airspace', air);
  },
  /** Above a roof, what of the building's height its stories don't fill: counted in it, and empty. */
  airspace: () => {},
};

/** How a building looks from afar, from its decisions (those it made, else those given it): its walls'
 *  and roof's colors, and a storefront's band along the ground floor (m; 0: none). Colors are sRGB. */
export function appearance(d: Decisions): { wall: number; roof: number; glass: number; shop: number; /** how high it's built, m, where that's short of its height */ top?: number } {
  const style = STYLES[String(d['building.style'])];
  const wall = WALLS[String(d['wall.color'])] ?? (style ? WALLS[Object.keys(style.walls)[0]] : WALLS.white);
  const roof = ROOFS[String(d['roof.color'])] ?? ROOFS.charcoal;
  const shop = style?.flat && d['stack.shop-stories'] !== 0 && usesOf(String(d['block.zone'] ?? 'LR'))[0] === 'shop' ? Number(d['stack.shop-height'] ?? 4.5) : 0;
  // known only with every count and height there: a building stored without one is as high as it's planned
  const parts = usesOf(String(d['block.zone'] ?? 'LR')).map(u => (d[countName(u)] === 0 ? 0 : Number(d[countName(u)]) * Number(d[heightName(u)])));
  const built = parts.reduce((t, x) => t + x, Number(d['roof.parapet']) + DECK), top = style?.flat && Number.isFinite(built) ? built : undefined;
  return { wall, roof, glass: GLASS, shop, ...(top !== undefined ? { top } : {}) };
}
