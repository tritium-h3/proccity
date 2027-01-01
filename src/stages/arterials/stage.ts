// Arterials: stage 3. A sparse, connected network that links the districts and divides them. The ground is laid out as a grid of costs
// (`land.ts`); the links between districts are chosen and given gateways on their borders (`candidates.ts`, `gates.ts`); roads are laid
// inside each district from gateway to gateway (`lay.ts`); what that does wrong over the whole network is put right (`join.ts`, `open.ts`,
// `ends.ts`, `share.ts`); and the roads are cut out of the land (`cut.ts`).
// Design: docs/superpowers/specs/2026-11-23-arterial-gateways-design.md

import { settingsFrom, type Names } from '../settings.js';
import { NAME_FIELD } from '../../naming/fields.js';
import { nameArterials } from './names.js';
import { walk } from '../../doc/tree.js';
import { groundHeightAt } from '../../doc/ground.js';
import type { RegionNode } from '../../doc/types.js';
import type { SiteStage } from '../types.js';
import { joinStreets, streetScope } from '../streets/declared.js';
import { candidates } from './candidates.js';
import { cutRoads } from './cut.js';
import { extend, trim } from './ends.js';
import { placeGates } from './gates.js';
import { remarkRoads } from './grid.js';
import { connect, joinUp } from './join.js';
import { landOf, type ArterialSettings } from './land.js';
import { BORDER_ROADS, layRoads } from './lay.js';
import { networkOn } from './network.js';
import { localLoopsOf, openLoops } from './open.js';
import { shareRoads } from './share.js';
import { tightBends } from './smooth.js';

/** This stage's settings under the names they go by (`level.value`: the level that uses each). */
export const ARTERIALS_NAMES = {
  spacing: 'district.gateway-spacing',
  redundancy: 'site.redundancy',
  borderRoads: BORDER_ROADS,
  exits: 'site.exits',
  roadWidth: 'site.road-width',
  junctionAngle: 'district.junction-angle',
  curveRadius: 'district.curve-radius',
  maxGrade: 'district.max-grade',
  usableWidth: 'district.usable-width',
} satisfies Names;

export const arterials: SiteStage = {
  id: 'arterials',
  title: 'Arterials',
  settings: [
    { key: ARTERIALS_NAMES.spacing, label: 'Gateway spacing', type: 'number', min: 500, max: 5000, step: 100, default: 1500, unit: 'm', help: 'The closest two gateways (where arterials cross a district border) may be', setAt: 'site' },
    { key: ARTERIALS_NAMES.redundancy, label: 'Redundancy', type: 'number', min: 0, max: 1, step: 0.05, default: 0.3, help: 'Share of the remaining district links added as loops' },
    { key: ARTERIALS_NAMES.borderRoads, label: 'Border roads', type: 'number', min: 0, max: 1, step: 0.05, default: 0.3, help: 'Share of neighboring gateways joined along the district border rather than across it' },
    { key: ARTERIALS_NAMES.exits, label: 'Exits', type: 'number', min: 1, max: 8, step: 1, default: 3, help: 'Arterials leading off the site' },
    { key: ARTERIALS_NAMES.roadWidth, label: 'Road width', type: 'number', min: 15, max: 40, step: 1, default: 25, unit: 'm', help: 'Including verges' },
    { key: ARTERIALS_NAMES.junctionAngle, label: 'Junction angle', type: 'number', min: 30, max: 90, step: 5, default: 60, unit: '°', help: 'The sharpest angle two arterials may meet at', setAt: 'site' },
    { key: ARTERIALS_NAMES.curveRadius, label: 'Curve radius', type: 'number', min: 50, max: 500, step: 10, default: 150, unit: 'm', help: 'The tightest bend an arterial may take', setAt: 'site' },
    { key: ARTERIALS_NAMES.maxGrade, label: 'Max grade', type: 'number', min: 2, max: 20, step: 1, default: 8, unit: '%', help: 'Steepest grade an arterial should take (soft)', setAt: 'site' },
    { key: ARTERIALS_NAMES.usableWidth, label: 'Usable width', type: 'number', min: 100, max: 800, step: 50, default: 300, unit: 'm', help: 'Narrowest land left between roads, or a road and a district edge', setAt: 'site' },
  ],

  overridable: { arterial: [NAME_FIELD] },
  // A rename, or a street's own value, applies to the whole route, whichever strip it was made on.
  overrideScope(node, keys) {
    return streetScope(node, keys);
  },

  run({ tree, leaves, settings, rng, attr, naming }) {
    const t0 = performance.now();
    const s = settingsFrom(settings, ARTERIALS_NAMES) as ArterialSettings;
    const children = new Map<string, RegionNode[]>();
    const dists = leaves.filter(n => n.kind === 'district');
    if (!dists.length) return { children };
    const land = landOf(tree, dists, s), { g, n } = land;
    const { cands, exitOrder } = candidates(land);
    const placed = placeGates(land, cands, exitOrder), { gates, links, crowded } = placed;
    const net = networkOn(land, cands), { roads } = net;
    const { ownRoads, counts } = layRoads(land, net, placed, cands, attr, rng);

    // What each district did alone, put right over the whole network.
    const joins = joinUp(land, net, ownRoads);
    const { localLoops: left, opened } = openLoops(land, net);
    const connectors = connect(land, net);
    const trimmed = trim(land, net);
    // Opening loops and trimming removed road the grid still marks: a dead end once carried on to one of those and ended in open land.
    remarkRoads(g, roads.map(r => r.points));
    const extended = extend(land, net);
    const { shared, beside } = shareRoads(land, net);
    // (a dead end carried on closes one)
    const localLoops = connectors || trimmed || extended || shared ? localLoopsOf(land, net).length : left;
    // Expected 0.
    const deadEnds = roads.flatMap(r => [r.points[0], r.points[r.points.length - 1]].filter(p => net.deadAt(p, r, roads))).length;

    const cut = cutRoads(land, roads), { bridges } = cut;
    for (const [parent, kids] of cut.children) children.set(parent, kids);

    let overGrade = 0;
    for (const r of roads) for (let i = 0; i + 1 < r.points.length; i++) {
      const [a, b] = [r.points[i], r.points[i + 1]];
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d > 0 && Math.abs(groundHeightAt(tree, ...b) - groundHeightAt(tree, ...a)) / d > s.maxGrade / 100) overGrade += d;
    }
    // Names: routes of chained pieces, named after where they lead.
    const parentById = new Map<string, RegionNode>();
    walk(tree, n => { for (const k of n.children) parentById.set(k.id, n); });
    const named = nameArterials(roads, dists, d => parentById.get(d.id), naming);
    for (const kids of children.values()) for (const k of kids) {
      const nr = typeof k.attrs.road === 'string' ? named.get(k.attrs.road) : undefined;
      if (nr && (k.kind === 'arterial' || k.kind === 'bridge')) { k.attrs.roadName = nr.name; k.attrs.route = nr.route; }
    }
    for (const [parent, kids] of children) children.set(parent, joinStreets(parent, kids));
    return {
      children,
      data: new Map([[tree.id, {
        roads: roads.map(r => ({ id: r.id, points: r.points, exit: r.exit, how: r.how, route: named.get(r.id)?.route, name: named.get(r.id)?.name })),
        stats: {
          districts: n, links: links.chosen.length, tree: links.tree.size,
          loops: links.chosen.filter(i => !links.tree.has(i) && cands[i].kind !== 'exit').length,
          exits: links.chosen.filter(i => cands[i].kind === 'exit').length, bridges,
          gateways: new Set(gates.flat().map(x => `${x.at[0]},${x.at[1]}`)).size,
          throughRoads: counts.through, askew: counts.askew, merged: counts.merged, localLoops, loopsOpened: opened, trimmed, extended, shared, beside, borderRoads: counts.borderRoads, directs: counts.directs, tees: counts.tees, stars: counts.stars, joins, leaves: links.leaves.length, crowded, deadEnds,
          connectors, unreachable: counts.unreachable,
          tightCurves: roads.reduce((m, r) => m + tightBends(r.points, s.curveRadius), 0),
          slivers: cut.slivers, overGrade: Math.round(overGrade), ms: Math.round(performance.now() - t0),
        },
      }]]),
    };
  },
};
