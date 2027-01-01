// Where you are: the city, the stage shown, the piece selected and the camera. It's in the address, so a reload
// comes back to it and the browser's Back and Forward go through the places you've been
// (2027-01-01-working-through-stages-design.md). It's no part of the city: going somewhere is never undone.

import { ancestry, near } from '../doc/tree.js';
import type { Point2, RegionNode } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import type { ViewMode, ViewPoint } from '../scene/controls/point.js';
import { STAGES } from '../stages/index.js';

export interface Place {
  city: string;
  /** −1: the site */
  stage: number;
  /** the piece selected, and where: ids are positional, so after an edit one may name another piece */
  at?: { id: string; point: Point2; /** the piece inside it that's open */ part?: string };
  camera?: ViewPoint;
}

/** numbers each way of looking needs: fly x, y, z, yaw, pitch; map x, z, width; walk x, z, yaw, pitch */
const COUNT: Record<ViewMode, number> = { fly: 5, map: 3, walk: 4 };
const SITE = 'site';
const short = (v: number) => String(Math.round(v * 1000) / 1000);
const numbers = (s: string | undefined) => (s ? s.split(',').map(v => (v.trim() ? Number(v) : NaN)) : []);

/** `#city=…&stage=buildings&piece=site/…@120,-40&part=story:2/wall:front&fly=…` */
export function addressOf(p: Place): string {
  const parts = [['city', p.city], ['stage', p.stage < 0 ? SITE : STAGES[p.stage].id]];
  if (p.at) parts.push(['piece', `${p.at.id}@${p.at.point.map(short).join(',')}`]);
  if (p.at?.part) parts.push(['part', p.at.part]);
  if (p.camera) parts.push([p.camera.mode, p.camera.at.map(short).join(',')]);
  return `#${parts.map(([k, v]) => `${k}=${encodeURIComponent(v).replace(/%(2F|2C|3A|40)/g, decodeURIComponent)}`).join('&')}`;
}

/** The place an address names, less whatever in it makes no sense. */
export function placeIn(hash: string): Place | null {
  const q = new URLSearchParams(hash.replace(/^#/, '')), city = q.get('city'), name = q.get('stage');
  const stage = name === SITE ? -1 : STAGES.findIndex(s => s.id === name);
  if (!city || (stage < 0 && name !== SITE)) return null;
  const [id, where] = (q.get('piece') ?? '').split('@'), point = numbers(where);
  const mode = (Object.keys(COUNT) as ViewMode[]).find(m => q.has(m)), at = mode ? numbers(q.get(mode)!) : [];
  return {
    city, stage,
    ...(id && point.length === 2 && point.every(Number.isFinite) ? { at: { id, point: point as Point2, ...(q.get('part') ? { part: q.get('part')! } : {}) } } : {}),
    ...(mode && at.length === COUNT[mode] && at.every(Number.isFinite) ? { camera: { mode, at } } : {}),
  };
}

/** The piece a place has selected, in the city as it is now: the one by its id if it's still there, else the one as deep
 *  at that spot, else the nearest that held it. */
export function found(tree: RegionNode, { at }: Place): string | null {
  if (!at) return null;
  if (at.id === tree.id) return tree.id;
  const named = ancestry(tree, at.id).at(-1);
  // (a click on a building's wall may lie just outside it)
  if (named?.id === at.id && (containsPoint(named.geometry.footprint, at.point) || named.kind === 'building')) return at.id;
  const depth = at.id.split('/').length;
  let best: RegionNode | undefined;
  near(tree, at.point, n => {
    const d = n.id.split('/').length;
    if (n !== tree && d <= depth && (!best || d > best.id.split('/').length) && containsPoint(n.geometry.footprint, at.point)) best = n;
  });
  return best?.id ?? null;
}

/** Whether the camera has gone far enough to be somewhere else, rather than the same place seen a little otherwise.
 *  `span`: about how far off what it looks at is, m. */
export function elsewhere(a: ViewPoint | undefined, b: ViewPoint | undefined, span: number): boolean {
  if (!a || !b) return a !== b;
  if (a.mode !== b.mode) return true;
  const x = a.at, y = b.at, turn = (p: number, q: number) => Math.abs(Math.atan2(Math.sin(p - q), Math.cos(p - q)));
  switch (a.mode) {
    case 'map': return Math.hypot(x[0] - y[0], x[1] - y[1]) > y[2] / 4 || Math.abs(Math.log(x[2] / y[2])) > 0.4;
    case 'fly': return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) > span / 4 || turn(x[3], y[3]) > 0.5 || Math.abs(x[4] - y[4]) > 0.4;
    case 'walk': return Math.hypot(x[0] - y[0], x[1] - y[1]) > 40;
  }
}
