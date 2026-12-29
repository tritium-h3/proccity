// What a junction gets (docs/superpowers/specs/2026-12-27-streetscape-design.md; the rules are the owner's),
// by the roads that meet: lights where collectors or arterials meet each other, stop signs where local
// roads do, nothing where a local road meets a larger one. And its shape: the corners' curbs, and how far up
// each arm the crosswalk, the stop line and the lane lines start.

import { choose, givingWay, pieceStream } from '../../levels/decide.js';
import type { Candidates, Declaration, Decisions, Entry, Given } from '../../levels/types.js';
import type { Point2 } from '../../doc/types.js';
import type { Arm, Junction } from './network.js';

export const JUNCTION_DECISIONS: Entry[] = [
  { key: 'junction.control', label: 'Control', type: 'choice', options: [{ value: 'signals', label: 'Traffic lights' }, { value: 'stop', label: 'Stop signs' }, { value: 'none', label: 'None' }], help: 'What tells drivers to stop' },
  { key: 'junction.crosswalks', label: 'Crosswalks', type: 'boolean', help: 'Only ever where there’s a sidewalk on each side, and across an arterial only at a light' },
  { key: 'junction.collector-crosswalks', label: 'Crosswalks over collectors without a light', type: 'boolean', help: 'Whether side streets\u2019 junctions mark a crosswalk over a collector where it has no light' },
  { key: 'junction.corner-radius', label: 'Corner radius', type: 'number', min: 1, max: 12, step: 0.5, unit: 'm', help: 'How widely the curb rounds each corner' },
];

export type Meeting = 'big' | 'mixed' | 'local';
/** How large the roads that meet are. A collector carrying on past a side street meets nothing big. */
export function meetingOf(j: Pick<Junction, 'arms'>): Meeting {
  const big = j.arms.filter(a => a.road.category !== 'L').length;
  return big >= 3 ? 'big' : big ? 'mixed' : 'local';
}

export function junctionCandidates(m: Meeting, name: string): Candidates {
  const only = (all: (string | boolean)[], usual: string | boolean): Candidates => ({ values: all.map(value => (value === usual ? { value } : { value, weight: 0, unusual: true })) });
  switch (name) {
    case 'junction.control': return only(['signals', 'stop', 'none'], m === 'big' ? 'signals' : m === 'local' ? 'stop' : 'none');
    case 'junction.crosswalks': return only([true, false], m !== 'local');
    case 'junction.collector-crosswalks': return only([true, false], true);
    case 'junction.corner-radius': return { min: 1, max: 12, step: 0.5, usual: m === 'local' ? [3, 4] : [4, 5.5] };
    default: throw new Error(`no junction decision ${name}`);
  }
}

export function settleJunction(j: Junction, given: Given, seed: number): { decisions: Decisions; gaveWay: { name: string; declaration: Declaration }[] } {
  const m = meetingOf(j);
  const { built, gaveWay } = givingWay(given, (g: Given) => {
    const d: Decisions = {};
    const decide = (name: string) => { const x = g[name]; d[name] = choose('junction', name, junctionCandidates(m, name), { declared: Array.isArray(x) ? x : undefined, rng: pieceStream(seed, j.id, name) }).value; };
    decide('junction.control'); decide('junction.crosswalks'); decide('junction.corner-radius');
    if (d['junction.crosswalks'] === true && d['junction.control'] !== 'signals' && j.arms.some(a => a.road.category === 'C')) decide('junction.collector-crosswalks');
    return d;
  });
  return { decisions: built, gaveWay };
}

/** Whether an arm is crossed: it needs a sidewalk on each side, and an arterial a light. */
export function crossed(a: Arm, d: Decisions): boolean {
  if (d['junction.crosswalks'] !== true || a.road.s.decisions['street.sidewalk'] !== 'both') return false;
  if (d['junction.control'] === 'signals' || a.road.category === 'L') return true;
  return a.road.category === 'C' && d['junction.collector-crosswalks'] === true;
}

/** A rounded corner of the curb, between one arm's edge and the next's. */
export interface Corner { /** where the edges would meet */ tip: Point2; center: Point2; radius: number; /** where the curve leaves each edge */ ends: [Point2, Point2] }
/** An arm's own numbers, in meters up it from where it leaves. */
export interface Mouth { arm: Arm; /** where the corners end */ corner: number; /** and on the road's left and right (0: it runs straight past there) */ sides: [number, number]; walk?: [number, number]; stop?: [number, number]; /** where lines, parking and planting may start */ clear: number }
export interface Shape { corners: Corner[]; mouths: Mouth[] }

const WALK = 3, STOP = 0.4, GAP = 0.4, BACK = 1.2; // m: a crosswalk's width, a stop line's, off the corner, back from the crosswalk
/** an angle this wide or wider is one road carrying on */
const STRAIGHT = (150 * Math.PI) / 180;

/** How far the roadway reaches from an arm's line on its left (counterclockwise) or right, and the land beyond. */
export function reachOf(a: Arm, left: boolean): { road: number; land: number } {
  const { x, width } = a.road, road = left === (a.way === 1) ? -x.left : x.right;
  return { road, land: width / 2 - road };
}

export function shapeOf(j: Junction, d: Decisions): Shape {
  const corners: Corner[] = [], corner = j.arms.map(() => 0), n = j.arms.length;
  /** an arm's corners on its own left and right; null where there's no telling them apart */
  const own = j.arms.map((): [number | null, number | null] => [null, null]);
  j.arms.forEach((a, i) => {
    const k = (i + 1) % n, b = j.arms[k];
    let angle = Math.atan2(b.dir[1], b.dir[0]) - Math.atan2(a.dir[1], a.dir[0]);
    if (angle <= 0) angle += 2 * Math.PI;
    if (angle >= STRAIGHT) { own[i][0] = 0; own[k][1] = 0; }
    if (angle >= STRAIGHT || angle < 0.15) return;
    const ra = reachOf(a, true), rb = reachOf(b, false), na: Point2 = [-a.dir[1], a.dir[0]], nb: Point2 = [-b.dir[1], b.dir[0]];
    // a.from + s·a.dir + ra·na = b.from + t·b.dir − rb·nb
    const p: Point2 = [a.from[0] + na[0] * ra.road, a.from[1] + na[1] * ra.road], q: Point2 = [b.from[0] - nb[0] * rb.road, b.from[1] - nb[1] * rb.road];
    const s = ((q[0] - p[0]) * b.dir[1] - (q[1] - p[1]) * b.dir[0]) / Math.sin(angle);
    const tip: Point2 = [p[0] + a.dir[0] * s, p[1] + a.dir[1] * s], half = angle / 2;
    // the curve leaves at least two fifths of the way from the tip to the lot's corner
    const radius = Math.max(0.3, Math.min(Number(d['junction.corner-radius']), (0.6 * Math.min(ra.land, rb.land)) / Math.max(1e-3, 1 - Math.sin(half))));
    const run = radius / Math.tan(half), mid = radius / Math.sin(half);
    const bis: Point2 = [a.dir[0] + b.dir[0], a.dir[1] + b.dir[1]], L = Math.hypot(...bis) || 1;
    const ends: [Point2, Point2] = [[tip[0] + a.dir[0] * run, tip[1] + a.dir[1] * run], [tip[0] + b.dir[0] * run, tip[1] + b.dir[1] * run]];
    corners.push({ tip, center: [tip[0] + (bis[0] / L) * mid, tip[1] + (bis[1] / L) * mid], radius, ends });
    const up = (x: Arm, e: Point2) => (e[0] - x.from[0]) * x.dir[0] + (e[1] - x.from[1]) * x.dir[1];
    own[i][0] = Math.max(0, up(a, ends[0]));
    own[k][1] = Math.max(0, up(b, ends[1]));
    corner[i] = Math.max(corner[i], own[i][0]!);
    corner[k] = Math.max(corner[k], own[k][1]!);
  });
  const mouths = j.arms.map((arm, i): Mouth => {
    let at = corner[i];
    const [l, r] = own[i].map(x => x ?? at);
    const m: Mouth = { arm, corner: at, sides: arm.way === 1 ? [l, r] : [r, l], clear: at };
    if (crossed(arm, d)) { m.walk = [at + GAP, at + GAP + WALK]; at = m.walk[1]; m.clear = at + GAP; }
    if (d['junction.control'] !== 'none') { const s = at + (m.walk ? BACK : GAP); m.stop = [s, s + STOP]; m.clear = m.stop[1]; }
    return m;
  });
  return { corners, mouths };
}
