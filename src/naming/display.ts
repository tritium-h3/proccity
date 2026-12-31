// Names as shown: a rename where there is one, else the generated name. Renames are display-only
// overrides (fields.ts), so the tree holds generated names and anything shown to the user (map
// labels, the walking address) reads them through here. Mirrors the Inspector's `renameFor`: a
// road rename names its whole route, the newest winning.

import { walk } from '../doc/tree.js';
import type { CityDoc, RegionNode } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';

/** Road strips a rename may sit on (as `renameFor`). */
const RENAMEABLE_ROADS = new Set(['arterial', 'collector', 'local']);

export interface DisplayNames {
  city: string;
  /** a district's (or any region's) name as shown */
  region(node: RegionNode): string | undefined;
  /** a road route's name as shown, by route id */
  route(routeId: string): string | undefined;
  /** an address with its road's rename applied: "12 Elm Street" → "12 Union Avenue" */
  address(address: string): string;
}

export function displayNames(doc: CityDoc): DisplayNames {
  const generated = new Map<string, string>();
  for (const r of doc.tree.data?.roads ?? []) if (r.name) generated.set(r.route ?? r.id, r.name);
  for (const s of doc.tree.data?.streets ?? []) if (s.name) generated.set(s.route ?? s.id, s.name);

  const renames = doc.overrides.filter(o => typeof o.settings.name === 'string' && o.settings.name);
  // Oldest first, so the newest rename of a route is the one left standing.
  const roadRenames = renames.filter(o => RENAMEABLE_ROADS.has(o.kind)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const renamedRoute = new Map<string, string>();
  if (roadRenames.length) {
    const strips: RegionNode[] = [];
    walk(doc.tree, n => { if (RENAMEABLE_ROADS.has(n.kind) && typeof n.attrs.route === 'string') strips.push(n); });
    for (const o of roadRenames) {
      const s = strips.find(n => n.kind === o.kind && n.stage === o.stage && containsPoint(n.geometry.footprint, o.anchor));
      if (s) renamedRoute.set(s.attrs.route as string, o.settings.name as string);
    }
  }
  // Generated full names are unique (namer.ts), so an address's road name finds its route.
  const routeByName = new Map<string, string>();
  for (const [id, name] of generated) if (!routeByName.has(name)) routeByName.set(name, id);

  const route = (id: string) => renamedRoute.get(id) ?? generated.get(id);
  return {
    city: doc.name,
    region(node) {
      const own = node.attrs.districtName ?? node.attrs.regionName ?? node.attrs.roadName ?? node.attrs.placeName;
      const o = renames.find(r => r.stage === node.stage && r.kind === node.kind && containsPoint(node.geometry.footprint, r.anchor));
      return (o?.settings.name as string | undefined) ?? (typeof own === 'string' ? own : undefined);
    },
    route,
    address(address) {
      const m = /^(\d+) (.+)$/.exec(address);
      const id = m && routeByName.get(m[2]);
      return m && id ? `${m[1]} ${route(id) ?? m[2]}` : address;
    },
  };
}
