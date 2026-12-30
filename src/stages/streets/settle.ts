// Settling a street's cross-section (docs/superpowers/specs/2026-12-30-street-width-design.md): one sum across the road's
// width. Lanes, a median, lawn strips, parking and sidewalks go together in so many ways (a table); each decision is offered
// only where the rest can still add up with all that's declared, and the widths are then settled as any sum's. So what's settled
// last has the least room: parking goes first, then lawn strips, then the median. Sidewalks are never given up (the
// owner: a basic matter of human dignity). The lanes are the whole street's, so its stretches are settled together.

import { choose, declaredAs, givingWay, isSeveral, narrow, none, pieceStream, Refusal } from '../../levels/decide.js';
import { leftOf, goesWith, type Span } from '../../levels/stories.js';
import { heldTo, settle as settleSum, type Part } from '../../levels/sum.js';
import type { Candidates, Declaration, Declared, Decision, Decisions, Given } from '../../levels/types.js';
import { LEAST, section, SHOULDER, streetCandidates, type Beside } from './section.js';

export interface Settled { decisions: Decisions; gaveWay: { name: string; declaration: Declaration }[] }
/** One stretch of a street. `key`: what its draws are keyed by. */
export interface Along { beside: Beside; given: Given; key: string }

const LANES = ['street.lanes', 'street.lane-width'], CHOICES = ['street.sidewalk', 'street.median', 'street.planting', 'street.parking'];
type Sees = (name: string) => Declared | undefined;
/** One way the parts go together. */
type Way = Decisions;

/** Every way for a stretch that's among what's declared. `usual`: only those that are ever drawn, and lawn strips anywhere, which
 *  take what a declared width leaves over. Which sides have sidewalks never follows from anything but itself. */
function waysOf(b: Beside, says: Sees, usual: boolean): Way[] {
  let out: Way[] = [{}];
  for (const name of CHOICES) {
    const c = streetCandidates(b, name) as Extract<Candidates, { values: unknown }>;
    const values = c.values.filter(v => goesWith([v.value], says(name)) && ((!usual && name !== 'street.sidewalk') || !v.unusual || name === 'street.planting' || says(name) !== undefined)).map(v => v.value);
    // (only a street with sidewalks has lawn strips)
    out = out.flatMap(w => (name === 'street.planting' && w['street.sidewalk'] === 'none' ? [w] : values.map(v => ({ ...w, [name]: v }))));
  }
  return out;
}

/** The widths across a stretch but its lanes', in the order they're settled: what's left is the last nobody declared. */
function widthsOf(b: Beside, w: Way): Part[] {
  const usual = (name: string): Span => { const c = streetCandidates(b, name) as Extract<Candidates, { min: number }>; return c.usual ?? [c.min, c.max]; };
  const part = (name: string, times: number, possible: Span, u: Span = usual(name)): Part => ({ name, times, possible, usual: u, step: 0.1 });
  const parked = w['street.parking'] === 'both' ? 2 : w['street.parking'] === 'one' ? 1 : 0, walks = w['street.sidewalk'] !== 'none', strip = w['street.planting'] === 'strip';
  return [
    ...(w['street.median'] === 'planted' ? [part('street.median-width', 1, [1, 8])] : []),
    ...(parked ? [part('street.parking-width', parked, [1.8, 3])] : []),
    // (both sides of a street are as wide, whatever is on them)
    ...(strip ? [part('street.sidewalk-width', 2, [LEAST.sidewalk, 8]), part('street.planting-width', 2, [LEAST.planting, b.width], [LEAST.planting, b.width])]
      : [part(walks ? 'street.sidewalk-width' : 'street.verge', 2, [walks ? LEAST.sidewalk : 0, b.width], [walks ? LEAST.sidewalk : 0, b.width])]),
  ];
}
/** What its lanes and shoulders leave the rest. */
const roomFor = (b: Beside, w: Way, lanes: number, lane: number) => b.width - lanes * lane - (w['street.sidewalk'] === 'none' ? 2 * SHOULDER[b.category] : 0);

const EPS = 1e-6;
/** Whether the widths can add up: as they usually are (a sidewalk pinched to its least, sooner than a way given up), or at all. */
function addsUp(b: Beside, w: Way, lanes: number, lane: number, says: Sees, usual: boolean): boolean {
  const spans = widthsOf(b, w).map((p): Span => {
    const h = heldTo(p, says(p.name));
    if (!usual || says(p.name) !== undefined) return [h[0] * p.times!, h[1] * p.times!];
    const low = p.name === 'street.sidewalk-width' ? LEAST.sidewalk : p.usual[0];
    return [low * p.times!, p.usual[1] * p.times!];
  });
  if (spans.some(s => !(s[0] <= s[1] + EPS))) return false;
  const room = roomFor(b, w, lanes, lane), [lo, hi] = leftOf([room, room], spans);
  return lo <= EPS && hi >= -EPS;
}
/** The ways a stretch can go with these lanes: usual parts at usual widths, else any parts at usual widths, else anything that
 *  can be built. */
const TIERS = [[true, true], [false, true], [false, false]] as const;
const waysAt = (b: Beside, says: Sees, lanes: number, lane: number, tier: number) => waysOf(b, says, TIERS[tier][0]).filter(w => addsUp(b, w, lanes, lane, says, TIERS[tier][1]));

/** Candidates among those still possible. What a value that isn't weighed goes to the next lesser one: a street asks for as much as fits. */
function among(c: Candidates, ok: (v: Decision) => boolean): Candidates {
  if (!('values' in c)) return c;
  const out: (typeof c.values)[number][] = [];
  let over = 0;
  for (const v of c.values) {
    if (!ok(v.value)) { over += v.unusual ? 0 : v.weight ?? 1; continue; }
    out.push(over && !v.unusual ? { ...v, weight: (v.weight ?? 1) + over } : v);
    if (!v.unusual) over = 0;
  }
  return { ...c, values: out };
}

/** The lane widths to try, on steps, or the one declared. */
function laneWidths(b: Beside, says: Sees, usual: boolean): number[] {
  const told = says('street.lane-width'), c = streetCandidates(b, 'street.lane-width') as Extract<Candidates, { min: number }>;
  if (typeof told === 'number') return told >= c.min - EPS && told <= c.max + EPS ? [told] : [];
  const all = (lo: number, hi: number) => Array.from({ length: Math.round((hi - lo) / c.step) + 1 }, (_, i) => Number((lo + i * c.step).toFixed(6))).filter(v => goesWith([v], isSeveral(told) && !Array.isArray(told) ? { min: told.min - EPS, max: told.max + EPS } : told));
  const some = usual ? all(...c.usual!) : [];
  return some.length ? some : all(c.min, c.max);
}
const lanesOf = (b: Beside, says: Sees): number[] => (streetCandidates(b, 'street.lanes') as Extract<Candidates, { values: unknown }>).values.map(v => Number(v.value)).filter(n => goesWith([n], says('street.lanes')));
const usualLanes = (b: Beside) => (streetCandidates(b, 'street.lanes') as Extract<Candidates, { values: { value: Decision; unusual?: boolean }[] }>).values.find(v => !v.unusual)?.value;

const chainOf = (g: Given, name: string): Declaration[] => { const x = g[name]; return Array.isArray(x) ? x : []; };
const TIGHT = 'the road isn’t wide enough';

/** A street of one category, its stretches together: the lanes hold along all of them. `route`: what the lanes' draws are keyed by. */
export function settleStreet(all: Along[], seed: number, route: string): Settled[] {
  // What's declared of the lanes is the same on them all (`streetGiven`); the rest is each one's own, told apart by its place.
  const together: Given = {}, own = (i: number, name: string) => `${i}|${name}`;
  for (const name of LANES) if (chainOf(all[0].given, name).length) together[name] = chainOf(all[0].given, name);
  all.forEach(({ given }, i) => { for (const [name, ds] of Object.entries(given)) if (!LANES.includes(name) && Array.isArray(ds)) together[own(i, name)] = ds; });

  const build = (g: Given): { lanes: Decisions; rest: Decisions[] } => {
    const says = (i: number): Sees => { const known = new Map<string, Declared | undefined>(); return name => { if (!known.has(name)) known.set(name, declaredAs(chainOf(g, LANES.includes(name) ? name : own(i, name)))); return known.get(name); }; };
    const sees = all.map((_, i) => says(i)), first = all[0].beside;
    const decide = (name: string, c: Candidates, key: string, i = 0) => choose('street', name, c, { declared: chainOf(g, LANES.includes(name) ? name : own(i, name)), rng: pieceStream(seed, key, name) }).value;

    // The lanes: as many, and as wide, as every stretch can go with.
    const lanes: Decisions = {}, goes = (n: number, w: number, tier: number) => all.every((a, i) => TIERS.slice(0, tier + 1).some((_, t) => waysAt(a.beside, sees[i], n, w, t).length));
    const told = sees[0]('street.lanes') !== undefined;
    let tier = -1, counts: number[] = [], wide: number[] = [];
    for (let t = 0; t < TIERS.length && !counts.length; t++) {
      tier = t;
      const widths = laneWidths(first, sees[0], t < 2), tried = lanesOf(first, sees[0]).filter(n => t === 2 || told || n === usualLanes(first));
      counts = tried.filter(n => widths.some(w => goes(n, w, t)));
      // (narrower lanes than usual, sooner than parts that aren't)
      if (!counts.length && t < 2) { const any = laneWidths(first, sees[0], false); counts = tried.filter(n => any.some(w => goes(n, w, t))); wide = any; } else wide = widths;
    }
    if (!counts.length) throw new Refusal('street', TIGHT);
    const n = Number(lanes['street.lanes'] = decide('street.lanes', among(streetCandidates(first, 'street.lanes'), v => counts.includes(Number(v))), route));
    const fit = wide.filter(w => goes(n, w, tier)), usual = (streetCandidates(first, 'street.lane-width') as Extract<Candidates, { min: number }>).usual!;
    // nearest the usual, where it can't be that
    const off = (w: number) => Math.max(0, usual[0] - w, w - usual[1]), least = Math.min(...fit.map(off));
    const lane = Number(lanes['street.lane-width'] = decide('street.lane-width', { values: fit.map(value => (off(value) <= least + EPS ? { value } : { value, unusual: true })) }, route));

    const rest = all.map(({ beside: b, key }, i): Decisions => {
      let ways: Way[] = [];
      for (let t = 0; t < TIERS.length && !ways.length; t++) ways = waysAt(b, sees[i], n, lane, t);
      const d: Decisions = {};
      for (const name of CHOICES) {
        if (ways.every(w => w[name] === undefined)) continue;
        d[name] = decide(name, among(streetCandidates(b, name), v => ways.some(w => w[name] === v)), key, i);
        ways = ways.filter(w => w[name] === d[name]);
      }
      settleSum({
        declared: sees[i],
        decide: (name, c) => (d[name] = decide(name, c, key, i)),
        // (worked out from the rest, `section`, unless it's held to something declared)
        left: (name, v) => { if (sees[i](name) !== undefined) d[name] = Number(v.toFixed(3)); },
        refuse: why => { throw new Refusal('street', why); },
      }, roomFor(b, d, n, lane), widthsOf(b, d), TIGHT);
      section(b.category, b.width, { ...lanes, ...d });
      return d;
    });
    return { lanes, rest };
  };
  const { built, gaveWay } = givingWay(together, build);
  return all.map((_, i) => ({
    decisions: { ...built.lanes, ...built.rest[i] },
    gaveWay: gaveWay.flatMap(({ name, declaration }) => (LANES.includes(name) ? [{ name, declaration }] : name.startsWith(`${i}|`) ? [{ name: name.slice(name.indexOf('|') + 1), declaration }] : [])),
  }));
}
export const settle = (b: Beside, given: Given, seed: number, route: string, stretch: string): Settled => settleStreet([{ beside: b, given, key: stretch }], seed, route)[0];

/** What the rest leave on a stretch, which isn't stored: its lawn strips' width, or its sidewalks'. */
export function leftOn(b: Beside, d: Decisions): { name: string; value: number } | null {
  if (d['street.sidewalk'] === 'none' || d['street.sidewalk'] === undefined) return null;
  const name = d['street.planting'] === 'strip' && d['street.sidewalk-width'] !== undefined ? 'street.planting-width' : 'street.sidewalk-width';
  if (d[name] !== undefined) return null;
  const p = section(b.category, b.width, d).parts.filter(x => x.kind === (name === 'street.planting-width' ? 'planting' : 'sidewalk')).at(-1);
  return p ? { name, value: p.to - p.from } : null;
}

/** What one of a stretch's decisions could be, with what's declared of the others and the parts it has: for the inspector. */
export function streetOptions(b: Beside, d: Decisions, says: Sees, name: string): Candidates {
  const all = streetCandidates(b, name), others: Sees = x => (x === name ? undefined : says(x));
  if (LANES.includes(name) || CHOICES.includes(name)) {
    const can = (n: number, w: number, v?: Decision) => waysOf(b, others, false).some(x => (v === undefined || x[name] === v) && addsUp(b, x, n, w, others, false));
    const counts = lanesOf(b, others), widths = laneWidths(b, others, false);
    if (name === 'street.lane-width') { const fit = widths.filter(w => counts.some(n => can(n, w))); return fit.length ? narrow(all, { min: fit[0], max: fit.at(-1)! }) : all; }
    const out = among(all, v => (name === 'street.lanes' ? widths.some(w => can(Number(v), w)) : counts.some(n => widths.some(w => can(n, w, v)))));
    return none(out) ? all : out;
  }
  // a width, beside the parts there are now
  const parts = widthsOf(b, d), mine = parts.find(p => p.name === name);
  if (!mine) return all;
  const lanes = Number(d['street.lanes']), told = says('street.lane-width'), lane = typeof told === 'number' ? told : LEAST.lane, room = roomFor(b, d, lanes, lane);
  const most = leftOf([room, room], parts.filter(p => p !== mine).map((p): Span => { const h = heldTo(p, others(p.name)); return [h[0] * p.times!, h[1] * p.times!]; }))[1] / mine.times!;
  const out = narrow(all, { min: 0, max: Math.floor(most * 10 + 1e-6) / 10 });
  return none(out) ? all : out;
}
