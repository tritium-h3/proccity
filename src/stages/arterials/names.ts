// Arterial names: pieces are chained into routes (routes.ts), and each route is named after where it
// leads: the district (or terrain region) at its end farther from the main centre (the owner: the
// Mitchell Highway goes to Mitchell Flats, and keeps its name in Mitchell Flats). Routes leaving the
// site may be numbered. Longest routes are named first.

import type { Point2, RegionNode } from '../../doc/types.js';
import { centroid, containsPoint } from '../../grammar/polygon.js';
import { arterialName } from '../../naming/forms.js';
import { namerFor } from '../../naming/site.js';
import type { StageInput } from '../types.js';
import { chainRoutes } from '../../naming/routes.js';

export interface NamedRoute { route: string; name: string; points: Point2[] }

const length = (pts: Point2[]) => pts.reduce((m, p, i) => (i ? m + Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) : 0), 0);

/** Road id → its route (the first piece's id) and the route's name. */
export function nameArterials(roads: { id: string; points: Point2[]; exit: boolean }[], dists: RegionNode[], parentOf: (n: RegionNode) => RegionNode | undefined, naming: StageInput['naming']): Map<string, NamedRoute> {
  const namer = namerFor(naming);
  const main = dists.find(d => d.attrs.anchor === 'main');
  const centre: Point2 = main ? centroid(main.geometry.footprint) : [0, 0];
  const exitIds = new Set(roads.filter(r => r.exit).map(r => r.id));
  const routes = chainRoutes(roads, { maxTurn: 40, corners: true }).sort((a, b) => length(b.points) - length(a.points));
  const out = new Map<string, NamedRoute>();
  for (const route of routes) {
    const pts = route.points;
    const [a, b] = [pts[0], pts[pts.length - 1]];
    const farFirst = Math.hypot(a[0] - centre[0], a[1] - centre[1]) > Math.hypot(b[0] - centre[0], b[1] - centre[1]);
    // A point a little inside the far end (the end itself may sit on a border or the site edge).
    const seq = farFirst ? pts : [...pts].reverse();
    const probe = seq[Math.min(seq.length - 1, 1)];
    const far: Point2 = [seq[0][0] * 0.7 + probe[0] * 0.3, seq[0][1] * 0.7 + probe[1] * 0.3];
    const d = dists.find(x => containsPoint(x.geometry.footprint, far)) ?? dists.find(x => containsPoint(x.geometry.footprint, seq[0]));
    const toward = [d?.attrs.nameStem, d && parentOf(d)?.attrs.nameStem].filter((s): s is string => typeof s === 'string' && s.length > 0);
    const name = arterialName(namer.on(`${Math.round(seq[0][0])},${Math.round(seq[0][1])}`), { toward, exit: route.ids.some(id => exitIds.has(id)) });
    for (const id of route.ids) out.set(id, { route: route.ids[0], name, points: pts });
  }
  return out;
}
