// Dead ends: cut back, or carried on to another road.

import type { Point2 } from '../../doc/types.js';
import { footOn, lengthOf, slice } from '../../grammar/line.js';
import { simplifyLine } from '../../grammar/polygon.js';
import { centerOf } from './grid.js';
import { route } from './route.js';
import { junctions } from './loops.js';
import { selfCrossing, sharp } from './checks.js';
import type { Land } from './land.js';
import type { Network, Road } from './network.js';

/** Cuts each dead end back to its last junction (the owner, 2026-11-24: no dead ends). Rules that each did the right thing left ends
 *  hanging between them: a border road ending at a gateway whose neighbor's road was skipped as already covered, an impossible square
 *  approach. Never a bridge, never a cut that leaves a district with no road or splits the network. Extending a dead end instead adds
 *  road, and could bring back hairpins. */
export function trim({ s }: Land, { roads, deadAt, pieces, servedBy }: Network): number {
  let trimmed = 0;
  for (let guard = 0; guard < 40; guard++) {
    const before = pieces(roads), servedBefore = servedBy(roads);
    let done = false;
    for (const r of roads) {
      if (r.how === 'bridge') continue;
      for (const atStart of [true, false]) {
        const p = atStart ? r.points[0] : r.points[r.points.length - 1];
        if (!deadAt(p, r, roads)) continue;
        const js = junctions(r.points, roads.filter(o => o !== r).map(o => o.points), s.roadWidth);
        const L = lengthOf(r.points);
        // Back to the nearest junction; with none, the whole road goes (its other end then
        // shows up as a dead end on whatever it met, if anything).
        const kept = !js.length ? [] : [atStart ? slice(r.points, js[0], L) : slice(r.points, 0, js[js.length - 1])];
        const trial = [...roads.filter(o => o !== r), ...kept.map(points => ({ ...r, points }))];
        if (pieces(trial) > before) continue;
        // Never leave another road's end dangling: cutting a spoke whole stranded the tee that
        // met it, and that end then doubled back beside the tee.
        const ends = (rs: Road[]) => rs.filter(o => o !== r).flatMap(o => [o.points[0], o.points[o.points.length - 1]].map(e => ({ o, e })));
        if (ends(trial).some(({ o, e }) => deadAt(e, o, trial) && !deadAt(e, o, roads))) continue;
        const servedAfter = servedBy(trial);
        if ([...servedBefore].some(k => !servedAfter.has(k))) continue;
        roads.splice(roads.indexOf(r), 1, ...kept.map(points => ({ ...r, points })));
        trimmed++;
        done = true;
        break;
      }
      if (done) break;
    }
    if (!done) break;
  }
  return trimmed;
}

/** A dead end the trim had to leave (its district's only road: a Town core's lone spoke, a border road stopping partway) carries on to the
 *  nearest other road, leaving the way it was heading, so it doesn't double back. */
export function extend({ g, params, cellM, maxTurn }: Land, { roads, lay, meets, onRoad, joinTo, deadAt }: Network): number {
  let extended = 0;
  for (const r of [...roads]) {
    if (r.how === 'bridge') continue;
    for (const atStart of [true, false]) {
      const P = atStart ? [...r.points].reverse() : r.points;
      const p = P[P.length - 1], q = P[P.length - 2];
      if (!q || !deadAt(p, r, roads)) continue;
      const away = (c: number) => footOn(r.points, centerOf(g, c)).d > 2 * g.cell;
      const tail = slice(P, Math.max(0, lengthOf(P) - 2 * g.cell), lengthOf(P));
      // Carrying straight on first; then free to turn (a Town core's lone spoke points at its
      // center, every other road behind it: kept heading, the route circled right round). The
      // checks below still stop it doubling back along itself.
      let joined: Point2[] | null = null;
      for (const startHeading of [Math.atan2(p[1] - q[1], p[0] - q[0]), undefined]) {
        const path = route(g, p, { params, maxTurn, startHeading, goal: { touches: c => onRoad(c) && away(c) } });
        if (!path || path.length < 2) continue;
        const j = joinTo(path, roads.filter(o => o !== r));
        if (!roads.some(o => o !== r && meets(j[j.length - 1], o))) continue;
        const whole = [...tail, ...j.slice(1)];
        // No 270° limit here: reaching another road may mean turning right round (the owner,
        // 2026-11-25: rare small loops are fine, dead ends aren't). No crossing or hairpin, though.
        if (selfCrossing(whole) || sharp(whole) || sharp(simplifyLine(whole, 0.6 * cellM))) continue;
        joined = j;
        break;
      }
      if (!joined) continue;
      lay(joined, false, true, 'extension', true, 'start');
      extended++;
    }
  }
  return extended;
}
