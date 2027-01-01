// Roads that would run beside another share it instead (2026-12-29-roads-beside-design.md; the geometry is in `beside.ts`).

import type { Point2 } from '../../doc/types.js';
import { footOn, lengthOf, slice } from '../../grammar/line.js';
import { cellOf } from './grid.js';
import { junctions } from './loops.js';
import { stretchesBeside, without } from './beside.js';
import { samples, selfCrossing, sharp } from './checks.js';
import type { Land } from './land.js';
import { type Network, type Road, LAID_ORDER } from './network.js';

/** The lesser of two gives up the stretch, joining the other where they come together. Whatever ended on that stretch carries on to what's
 *  left. Never a bridge's, never the way off the site, and never where that leaves a dead end, splits the network, leaves a district with
 *  no road or lays a road on water. `beside` counts what's left. */
export function shareRoads({ s, g, edgeDist, usable, wetAt }: Land, { roads, newId, NEAR, LEAST, deadAt, pieces, servedBy }: Network): { shared: number; beside: number } {
  const turn = { angle: (s.junctionAngle * Math.PI) / 180, radius: s.curveRadius };
  let shared = 0, beside = 0;
  const others = (r: Road, rs: Road[]) => rs.filter(o => o !== r).map(o => o.points);
  const endsOf = (r: Road) => [r.points[0], r.points[r.points.length - 1]];
  const dead = (rs: Road[]) => rs.flatMap(r => endsOf(r).filter(p => deadAt(p, r, rs))).length;
  const found = new Map<Road, [number, number][]>();
  const stretches = (r: Road) => { let x = found.get(r); if (!x) found.set(r, x = stretchesBeside(r.points, others(r, roads), NEAR, LEAST)); return x; };
  const dry = (line: Point2[]) => samples(line, g.cell / 4).every(p => usable(cellOf(g, p[0], p[1])));
  const share = (r: Road, stretch: [number, number], apart: number, short: boolean): Road[] | null => {
    const [from, to] = stretch, L = lengthOf(r.points);
    if ((from < 1 && edgeDist(r.points[0]) < 1) || (to > L - 1 && edgeDist(r.points[r.points.length - 1]) < 1)) return null;
    const rest = roads.filter(o => o !== r), parts = without(r.points, stretch, rest.map(o => o.points), apart, turn, short);
    if (!parts || parts.some(l => sharp(l) || selfCrossing(l))) return null;
    // Only where it moved: it may have crossed the river already.
    if (parts.some(l => !samples(l, g.cell / 4).every(p => (usable(cellOf(g, p[0], p[1])) && !wetAt(p)) || footOn(r.points, p).d < 1))) return null;
    // (of an exit, only the part at the site's edge still is one)
    const made = parts.map(points => ({ ...r, points, exit: r.exit && [points[0], points[points.length - 1]].some(p => edgeDist(p) < 1) })), starts = (p: Point2) => parts.some(l => [l[0], l[l.length - 1]].some(q => q[0] === p[0] && q[1] === p[1]));
    const [p0, p1] = endsOf(r), gone = slice(r.points, starts(p0) ? from : 0, starts(p1) ? to : L);
    let trial = [...rest, ...made];
    trial = trial.map(o => {
      if (o.how === 'bridge' || made.includes(o)) return o;
      let points = o.points;
      for (const start of [true, false]) {
        const p = start ? points[0] : points[points.length - 1];
        if (!deadAt(p, o, trial) || footOn(gone, p).d > s.roadWidth) continue;
        const on = trial.filter(x => x !== o).map(x => ({ x, ...footOn(x.points, p) })).reduce((a, b) => (b.d < a.d ? b : a));
        const foot = on.on, next = start ? [foot, ...points] : [...points, foot];
        if (on.d < 2 * NEAR && !sharp(next) && dry([p, foot])) points = next;
      }
      return points === o.points ? o : { ...o, points };
    });
    // Two that ran together to an end nothing else reaches: the one that stays is cut back to where they now meet.
    for (const o of [...trial]) for (const start of [true, false]) {
      if (o.how === 'bridge' || !trial.includes(o)) continue;
      const p = start ? o.points[0] : o.points[o.points.length - 1];
      if (!deadAt(p, o, trial) || footOn(gone, p).d > NEAR) continue;
      const js = junctions(o.points, others(o, trial), s.roadWidth);
      trial.splice(trial.indexOf(o), 1, ...(js.length ? [{ ...o, points: start ? slice(o.points, js[0], lengthOf(o.points)) : slice(o.points, 0, js[js.length - 1]) }] : []));
    }
    const before = servedBy(roads), after = servedBy(trial);
    if (dead(trial) > dead(roads) || pieces(trial) > pieces(roads) || [...before].some(k => !after.has(k))) return null;
    const still = made.reduce((t, m) => t + stretchesBeside(m.points, others(m, trial), NEAR, LEAST).reduce((x, [a, b]) => x + b - a, 0), 0);
    if (still > stretches(r).reduce((x, [a, b]) => x + b - a, 0) / 2) return null; // (no headway)
    return trial.map(x => (made.length > 1 && x.points === made[1].points ? { ...x, id: newId() } : x));
  };
  for (let guard = 0; guard < 30; guard++) {
    const todo = roads.filter(r => r.how !== 'bridge').flatMap(r => stretches(r).map(at => ({ r, at })))
      .sort((x, y) => LAID_ORDER.indexOf(x.r.how) - LAID_ORDER.indexOf(y.r.how) || lengthOf(x.r.points) - lengthOf(y.r.points));
    beside = todo.length;
    let next: Road[] | null = null;
    for (const { r, at } of todo) { for (const [apart, short] of [[s.curveRadius, false], [NEAR, false], [NEAR, true]] as const) if ((next = share(r, at, apart, short))) break; if (next) break; }
    if (!next) break;
    roads.splice(0, roads.length, ...next);
    found.clear();
    shared++;
  }
  return { shared, beside };
}
