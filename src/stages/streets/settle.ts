// Settling a stretch's cross-section: each decision in turn, then, where the parts don't fit the width,
// less of what matters least: parking on one side, none, no lawn strip, no median, narrower lanes, fewer.
// Sidewalks are never given up (the owner: a basic matter of human dignity). What's declared is held
// throughout; if that can't be built, a user's gives way (`givingWay`).

import { choose, givingWay, isSeveral, narrow, none, pieceStream, Refusal } from '../../levels/decide.js';
import type { Declaration, Decision, Decisions, Given } from '../../levels/types.js';
import { LEAST, section, streetCandidates, type Beside } from './section.js';

const LESS: [string, Decision][] = [
  ['street.parking', 'one'], ['street.parking', 'none'], ['street.planting', 'none'], ['street.median', 'none'],
  ['street.lane-width', LEAST.lane], ['street.lanes', 2],
];
/** the lanes are the whole route's, so they're drawn from its stream */
const ROUTE = new Set(['street.lanes', 'street.lane-width']);

export interface Settled { decisions: Decisions; gaveWay: { name: string; declaration: Declaration }[] }

/** `route`, `stretch`: what the draws are keyed by. */
export function settle(b: Beside, given: Given, seed: number, route: string, stretch: string): Settled {
  const build = (g: Given): Decisions => {
    const d: Decisions = {}, declared = (name: string) => { const x = g[name]; return Array.isArray(x) ? x : undefined; };
    const decide = (name: string) => {
      const mine = declared(name);
      d[name] = choose('street', name, streetCandidates(b, name), { declared: mine, rng: pieceStream(seed, ROUTE.has(name) ? route : stretch, name) }).value;
    };
    for (const name of ['street.lanes', 'street.lane-width', 'street.sidewalk', 'street.median', 'street.parking']) decide(name);
    // only a street with sidewalks has lawn strips, and only beside one is the sidewalk's width a choice
    if (d['street.sidewalk'] !== 'none') decide('street.planting');
    if (d['street.planting'] === 'strip') decide('street.sidewalk-width');
    /** whether what's declared leaves room for a lesser value */
    const free = (name: string, v: Decision) => {
      let c = streetCandidates(b, name);
      for (const x of declared(name) ?? []) { if (!isSeveral(x.value) && x.value !== v) return false; c = narrow(c, x.value); }
      return !none(narrow(c, v));
    };
    const fits = () => { try { section(b.category, b.width, d); return null; } catch (e) { if (e instanceof Refusal) return e; throw e; } };
    let refusal = fits();
    if (refusal && d['street.planting'] === 'strip' && free('street.sidewalk-width', LEAST.sidewalk)) { d['street.sidewalk-width'] = LEAST.sidewalk; refusal = fits(); }
    for (const [name, v] of LESS) {
      if (!refusal) break;
      const now = d[name];
      if (now === undefined || now === v || (typeof now === 'number' && now <= Number(v)) || (name === 'street.parking' && now === 'none') || !free(name, v)) continue;
      d[name] = v;
      if (name === 'street.planting') delete d['street.sidewalk-width'];
      refusal = fits();
    }
    if (refusal) throw refusal;
    return d;
  };
  const { built, gaveWay } = givingWay(given, build);
  return { decisions: built, gaveWay };
}
