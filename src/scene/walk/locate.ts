// Where the walker is, as an address: the road underfoot, the nearest lot that fronts it (its
// address, so the number counts up as you walk), the district and the city. Pure, and indexed once
// per city view: a query is a few grid cells and point-in-polygon tests.

import { walk } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode } from '../../doc/types.js';
import { bounds, containsPoint } from '../../grammar/polygon.js';
import type { DisplayNames } from '../../naming/display.js';

export interface WalkPlace {
  /** "123 Maple Street", else the road's name where no lot fronts it nearby */
  street?: string;
  district?: string;
  city: string;
}

const ROAD_KINDS = new Set(['arterial', 'collector', 'local', 'bridge']);
const CELL = 100; // m
/** A lot whose edge is further than this from the walker doesn't give its number (measured to the
 *  edge: a block-sized lot's center can be a hundred meters from the street it fronts). */
const REACH = 120; // m
const NUDGES: Point2[] = [[3, 0], [-3, 0], [0, 3], [0, -3], [8, 8], [-8, -8], [8, -8], [-8, 8]];

interface Indexed { fp: MultiPolygon; box: ReturnType<typeof bounds>; node: RegionNode }
interface Lot { ring: Point2[]; box: ReturnType<typeof bounds>; address: string; road: string }

/** How far a point is from a ring's edge (0 inside it). */
function distanceTo(ring: Point2[], p: Point2): number {
  if (containsPoint([[ring]], p)) return 0;
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
    best = Math.min(best, Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]));
  }
  return best;
}
/** How far a point is from a box (0 inside it). */
const boxDistance = (b: ReturnType<typeof bounds>, p: Point2) =>
  Math.hypot(Math.max(b.minX - p[0], 0, p[0] - b.maxX), Math.max(b.minZ - p[1], 0, p[1] - b.maxZ));

const key = (x: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

export function locator(tree: RegionNode, names: DisplayNames | undefined): (p: Point2) => WalkPlace {
  const strips = new Map<string, Indexed[]>(), districts: Indexed[] = [], lots = new Map<string, Lot[]>();
  walk(tree, n => {
    if (ROAD_KINDS.has(n.kind) && typeof n.attrs.route === 'string') {
      const box = bounds(n.geometry.footprint), item = { fp: n.geometry.footprint, box, node: n };
      for (let x = Math.floor(box.minX / CELL); x <= Math.floor(box.maxX / CELL); x++)
        for (let z = Math.floor(box.minZ / CELL); z <= Math.floor(box.maxZ / CELL); z++) {
          const k = `${x},${z}`, l = strips.get(k);
          if (l) l.push(item); else strips.set(k, [item]);
        }
    } else if (n.kind === 'district') {
      districts.push({ fp: n.geometry.footprint, box: bounds(n.geometry.footprint), node: n });
    } else if (n.kind === 'lot' && typeof n.attrs.address === 'string') {
      const m = /^\d+ (.+)$/.exec(n.attrs.address), ring = n.geometry.footprint[0]?.[0];
      if (!m || !ring) return;
      const box = bounds(n.geometry.footprint), lot = { ring, box, address: n.attrs.address, road: m[1] };
      // in every cell its box covers
      for (let x = Math.floor(box.minX / CELL); x <= Math.floor(box.maxX / CELL); x++)
        for (let z = Math.floor(box.minZ / CELL); z <= Math.floor(box.maxZ / CELL); z++) {
          const k = `${x},${z}`, l = lots.get(k);
          if (l) l.push(lot); else lots.set(k, [lot]);
        }
    }
  });
  const inside = (it: Indexed, p: Point2) =>
    p[0] >= it.box.minX && p[0] <= it.box.maxX && p[1] >= it.box.minZ && p[1] <= it.box.maxZ && containsPoint(it.fp, p);

  return p => {
    const city = names?.city ?? '';
    const strip = strips.get(key(p[0], p[1]))?.find(it => inside(it, p))?.node;
    // A street on a district border runs along its edge, where neither side may contain the
    // centreline exactly: then a step to either side decides.
    const district = (districts.find(it => inside(it, p))
      ?? NUDGES.map(([dx, dz]): Point2 => [p[0] + dx, p[1] + dz]).map(q => districts.find(it => inside(it, q))).find(Boolean))?.node;
    let street: string | undefined;
    if (strip) {
      const route = strip.attrs.route as string, generated = strip.attrs.roadName as string | undefined;
      // The nearest lot on this road (by its generated name, which is what addresses hold).
      let best: Lot | undefined, bestD = REACH;
      if (generated) {
        const cx = Math.floor(p[0] / CELL), cz = Math.floor(p[1] / CELL), r = Math.ceil(REACH / CELL);
        for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++)
          for (const lot of lots.get(`${x},${z}`) ?? []) {
            if (lot.road !== generated || boxDistance(lot.box, p) >= bestD) continue;
            const d = distanceTo(lot.ring, p);
            if (d < bestD) { bestD = d; best = lot; }
          }
      }
      street = best ? (names ? names.address(best.address) : best.address) : (names?.route(route) ?? generated);
    }
    const districtName = district ? (names ? names.region(district) : district.attrs.districtName as string | undefined) : undefined;
    return { street, district: districtName, city };
  };
}

/** The place as one line, like a postal address: "123 Maple Street, Riverside, Ashford". */
export function placeLine(p: WalkPlace): string {
  return [p.street, p.district, p.city].filter(Boolean).join(', ');
}
