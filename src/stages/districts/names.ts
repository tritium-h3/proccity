// District names. The type picks the form (Suburban X Park, Rural X Corners, Financial Downtown);
// the stem is borrowed from the terrain region the district lies in or a named neighbour, else the
// city's stems, else something unrelated. Main and minor centres are named first, so the land
// around them can borrow. Neighbours that end up sharing a stem get compass prefixes (North X).

import type { Point2, RegionNode } from '../../doc/types.js';
import { districtName } from '../../naming/forms.js';
import { namerFor } from '../../naming/site.js';
import type { StageInput } from '../types.js';
import type { DistrictType } from './rules.js';

export interface DistrictToName { node: RegionNode; parent: RegionNode; centroid: Point2; neighbours: number[] }

const compass = (from: Point2, to: Point2) => {
  const dx = to[0] - from[0], dz = to[1] - from[1];
  // The map's north is −z.
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 'East' : 'West') : (dz > 0 ? 'South' : 'North');
};

export function nameDistricts(ds: DistrictToName[], naming: StageInput['naming']): void {
  const namer = namerFor(naming);
  const order = ds.map((_, i) => i).sort((a, b) => Number(!ds[a].node.attrs.anchor) - Number(!ds[b].node.attrs.anchor));
  for (const i of order) {
    const { node, parent, centroid, neighbours } = ds[i];
    const named = neighbours.filter(j => typeof ds[j].node.attrs.nameStem === 'string');
    const related = [parent.attrs.nameStem, ...named.map(j => ds[j].node.attrs.nameStem)].filter((s): s is string => typeof s === 'string' && s.length > 0);
    let name = districtName(namer.on(node.id), { type: node.attrs['district.type'] as DistrictType, related, slope: node.attrs.terrain === 'slope' });
    const stem = namer.lastStem;
    const twin = stem ? named.find(j => ds[j].node.attrs.nameStem === stem) : undefined;
    if (twin !== undefined && !/^(Downtown|the |Old |North |South |East |West )/.test(name)) {
      const prefixed = `${compass(ds[twin].centroid, centroid)} ${name}`;
      if (!namer.has(prefixed)) { namer.take(prefixed); name = prefixed; }
    }
    node.attrs.districtName = name;
    node.attrs.nameStem = stem;
  }
}
