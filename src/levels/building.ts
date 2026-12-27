// building: every building the layout makes, the start of the buildings stage
// (docs/superpowers/specs/2026-12-12-buildings-stage-design.md). It decides a style from what the
// building is (its zone, so its density and uses, and its role: the lot's main building or a garage),
// its volume and what's mandated; the style narrows everything below. House styles divide through
// `house`; the others through `stack`: a base where the ground falls, then stories in bands by use
// (shops, offices, apartments, from the ground up), then a flat roof. A compound footprint stacks
// each part alike: its walls where parts meet are inside the building.

import { checkFootprint } from './footprint.js';
import { ZONE_CODES } from './layout.js';
import { choices, HOUSE_STYLES, margins, range, ROOFS, standsIn, STYLES, WALLS, type Weights } from './house.js';
import { GLASS } from './palette.js';
import { partsOf, setback, splitHeight } from './shape.js';
import { choice, number } from './entries.js';
import type { Candidates, Decisions, Entry, Level, RuleKit, Shape, Start } from './types.js';

export const ROLES = ['main', 'garage'] as const;
type Use = 'shop' | 'office' | 'home';

/** Story heights by use, m: [least, most, fallback]. */
const STORY: Record<Use, [number, number, number]> = { shop: [4, 5, 4.5], office: [3.5, 4, 3.7], home: [2.8, 3.2, 3] };
/** the least a flat roof needs over the top story: its deck and a low parapet */
const ROOF_MIN = 0.6;

/** A zone's uses from the ground up: C shops (all stories), R apartments, O offices; CR and CO shops
 *  on the ground floor then the other; COR shops, then offices, then apartments. */
export function usesOf(zone: string): Use[] {
  const u = zone.slice(1);
  return [...(u.includes('C') ? ['shop' as const] : []), ...(u.includes('O') ? ['office' as const] : []), ...(u.includes('R') ? ['home' as const] : [])];
}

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

/** The styles a row block of this zone chooses among, by weight: house styles for houses, else the
 *  others by density and use. */
export const rowStyles = (zone: string): Candidates =>
  withUnusual(zone === 'LR' || zone === 'HR' ? Object.fromEntries(HOUSE_STYLES.map(n => [n, STYLES[n].weight])) : stackWeights(zone));

/** The usual styles, and any other that stands anywhere (stories under a flat roof): unusual here, but a
 *  user may declare it. */
const withUnusual = (usual: Weights): Candidates => ({ values: [
  ...Object.entries(usual).map(([value, weight]) => ({ value, weight })),
  ...Object.keys(STYLES).filter(n => STYLES[n].flat && !(n in usual)).map(value => ({ value, unusual: true })),
] });

export const buildingStart: Start = {
  level: 'building',
  title: 'Building',
  category: 'building',
  sample: { width: 12, depth: 9, height: 10 },
  ranges: { width: [4.2, 60], depth: [4.2, 60], height: [3, 99] },
};

export const buildingDecisions: Entry[] = [
  choice('building.role', 'Role', ROLES, { labels: { main: 'Main building' } }),
  choice('building.style', 'Style', Object.keys(STYLES)),
  choice('building.row', 'Row alike', ['uniform', 'one-style', 'eclectic'], { setAt: 'block', help: 'How alike a row\u2019s buildings are: one style and its colors, one style, or each its own' }),
  number('stack.shop-height', 'Shop story height', [STORY.shop[0], STORY.shop[1]], 0.1, 'm'),
  number('stack.office-height', 'Office story height', [STORY.office[0], STORY.office[1]], 0.1, 'm'),
  number('stack.home-height', 'Apartment story height', [STORY.home[0], STORY.home[1]], 0.1, 'm'),
  number('stack.shop-stories', 'Shop stories', [1, 2], 1),
  number('stack.office-stories', 'Office stories', [1, 50], 1),
];

export const buildingLevels: Record<string, Level> = {
  // What the building is (given by the city: its zone and role; never retried), then its style: a house style where
  // houses stand (a main building or its garage in a residential zone of low or high density, on one
  // part) and one fits the volume, else one of the others.
  building(s, k) {
    const zone = String(k.decide('block.zone', { values: ZONE_CODES.map(value => ({ value, weight: value === 'LR' ? 1 : 0 })), fixed: true }));
    const garage = k.decide('building.role', { values: ROLES.map(value => ({ value, weight: value === 'main' ? 1 : 0 })), fixed: true }) === 'garage';
    // house styles need four corners near square (`checkFootprint`): their roofs assume it
    const houses = (zone === 'LR' || zone === 'HR') && !s.parts && !checkFootprint(s.poly);
    let fit: Weights = {};
    if (houses) for (const name of HOUSE_STYLES) if (standsIn(STYLES[name], s.sides, s.poly, s.high, k.plinth, garage)) fit[name] = STYLES[name].weight;
    if (!Object.keys(fit).length) {
      if (zone === 'LR' || zone === 'HR') {
        if (s.parts) k.refuse('a house on several parts waits for wings');
        fit = { stucco: 2, brick: 1 };
      } else fit = stackWeights(zone);
    }
    if (!Object.keys(fit).length) k.refuse(`no style fits in ${s.high.toFixed(1)} m on this footprint`);
    const style = String(k.decide('building.style', withUnusual(fit)));
    k.add(STYLES[style]?.flat ? 'stack' : 'house', s);
  },
  // Stories in bands by use, from the ground up, then the roof's space; a base where the ground falls,
  // with steps up to the doors (a compound has a plain foundation under each part).
  stack(s, k) {
    const uses = usesOf(zoneOf(k)), style = STYLES[String(k.attr('building.style'))];
    const ms = s.parts ? [] : margins(s.sides, 0, k.plinth);
    const pieces = splitHeight(s, k.plinth > 0 ? [k.plinth, '1r'] : ['1r']);
    if (k.plinth > 0) {
      const base = pieces.shift()!;
      if (s.parts) partsOf(base).forEach(p => k.add('foundation', p));
      else k.add('base', base, { 'house.setback': ms });
    }
    const b = pieces[0], room = b.high - b.low - ROOF_MIN;
    const height = (u: Use) => Number(k.decide(`stack.${u}-height`, range(STORY[u][0], STORY[u][1], 0.1, STORY[u][2])));
    const hs = Object.fromEntries(uses.map(u => [u, height(u)])) as Record<Use, number>;
    // How many stories each use takes: shops one (sometimes two) under the rest, or every story; then
    // offices under apartments, as many as the volume holds.
    const stories: Use[] = [];
    let left = room;
    const take = (u: Use, n: number) => { for (let j = 0; j < n; j++) { stories.push(u); left -= hs[u]; } };
    const upper = uses.filter(u => u !== 'shop');
    if (uses[0] === 'shop') {
      if (!upper.length) take('shop', Math.floor(left / hs.shop + 1e-9));
      else {
        const most = Math.min(2, Math.floor(left / hs.shop + 1e-9));
        if (most < 1) k.refuse(`no room for a shop story in ${(b.high - b.low).toFixed(1)} m`);
        take('shop', Number(k.decide('stack.shop-stories', { values: [1, 2].filter(n => n <= most).map(value => ({ value, weight: value === 1 ? 4 : 1 })) })));
      }
    }
    if (upper.length === 2) {
      // offices under apartments: at least one apartment story above them where there's room
      const most = Math.floor(left / hs.office + 1e-9), fits = (n: number) => left - n * hs.office >= hs.home - 1e-9;
      const values = Array.from({ length: most + 1 }, (_, n) => n).filter(n => n >= 1 && fits(n));
      take('office', values.length ? Number(k.decide('stack.office-stories', { values: values.map(value => ({ value, weight: 1 })) })) : most);
      take('home', Math.floor(left / hs.home + 1e-9));
    } else if (upper.length === 1) take(upper[0], Math.floor(left / hs[upper[0]] + 1e-9));
    if (!stories.length) k.refuse(`no room for a story in ${(b.high - b.low).toFixed(1)} m`);
    // what every wall shares
    k.decide('wall.color', choices(style.walls));
    k.decide('wall.window-style', choices(style.windows));
    const total = stories.reduce((t, u) => t + hs[u], 0);
    const [walls, space] = splitHeight(b, [total, '1r']);
    let core: Shape = walls;
    if (!s.parts) { const r = setback(walls, ms); r.ring.forEach(x => k.add('void', x)); core = r.core; }
    splitHeight(core, stories.map(u => hs[u])).forEach((st, j) => k.add('story', st, { 'stack.use': stories[j] }));
    k.add('roof', space);
  },
};

/** How a building looks from afar, from its decisions (those it made, else those given it): its walls'
 *  and roof's colors, and a storefront's band along the ground floor (m; 0: none). Colors are sRGB. */
export function appearance(d: Decisions): { wall: number; roof: number; glass: number; shop: number } {
  const style = STYLES[String(d['building.style'])];
  const wall = WALLS[String(d['wall.color'])] ?? (style ? WALLS[Object.keys(style.walls)[0]] : WALLS.white);
  const roof = ROOFS[String(d['roof.color'])] ?? ROOFS.charcoal;
  const shop = style?.flat && usesOf(String(d['block.zone'] ?? 'LR'))[0] === 'shop' ? Number(d['stack.shop-height'] ?? 4.5) : 0;
  return { wall, roof, glass: GLASS, shop };
}
