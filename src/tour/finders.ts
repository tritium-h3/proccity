// What's worth showing of a city: each finder looks for one kind of view, and says what of, why, and the ways to see it
// (2027-01-01-working-through-stages-design.md, "The tour"). Pure: whether a way is clear is tried when it's wanted (`director.ts`).

import type { Point2, RegionNode } from '../doc/types.js';
import { area, centroid, containsPoint } from '../grammar/polygon.js';
import { distanceFor, subjectOf, type Lens, type Subject } from '../scene/controls/frame.js';
import type { Vec3 } from '../scene/controls/maths.js';
import type { Arm, Road } from '../stages/streets/network.js';
import { count, nameOf, NTH, typeOf, type City, type Place, type Standing } from './facts.js';
import { dolly, headings, orbit, strollFrom, type Way } from './moves.js';

/** What a view is of: a piece, and where on it, or one inside it. */
export interface On { id: string; picked?: Point2; part?: string }
export interface View {
  kind: string; on: On; title: string; line: string;
  /** how much it's worth seeing, 0 to 1, among its kind */
  score: number;
  subject: Subject;
  /** the pieces it's made of, which don't stand in its own way; else the one it's on */
  own?: string[];
  /** how much of the subject must be seen all along */
  need?: number;
  ways(lens: Lens, random: () => number): Way[];
}
type Finder = (c: City) => View[];

const on = (c: City, [x, z]: Point2, up = 0): Vec3 => [x, c.ground(x, z) + up, z];
const ringOf = (n: RegionNode): Point2[] => n.geometry.footprint.flatMap(p => p[0] ?? []);
const standing = (c: City, b: Standing): Subject => { const ring = ringOf(b.node), floor = Math.max(...ring.map(([x, z]) => c.ground(x, z))); return subjectOf(ring.flatMap(([x, z]): Vec3[] => [[x, floor, z], [x, floor + b.high, z]])); };
const grounds = (c: City, n: RegionNode, more: Subject[] = []): Subject => subjectOf([...ringOf(n).map(p => on(c, p)), ...more.flatMap(s => s.points)]);
/** Round the subject from each heading, at each of some tilts. */
const round = (s: Subject, lens: Lens, random: () => number, { fill, tilts, sweep }: { fill: number; tilts: number[]; sweep: number }): Way[] => {
  const way = random() < 0.5 ? -1 : 1;
  return tilts.flatMap(tilt => headings(random).map(yaw => orbit(s.center, distanceFor(s, lens, yaw, tilt, fill), tilt, yaw, way * sweep)));
};
const inPlace = (c: City, x: { district?: RegionNode }) => (x.district ? ` in ${nameOf(c, x.district)}` : '');

const skyline: Finder = c => {
  const top = c.buildings[0];
  if (!top || top.high < 35) return [];
  const tall = c.buildings.filter(b => b.high >= 0.5 * top.high && Math.hypot(b.at[0] - top.at[0], b.at[1] - top.at[1]) < 900);
  const at: Point2 = [0, 1].map(k => tall.reduce((t, b) => t + b.at[k], 0) / tall.length) as Point2, far = Math.max(150, ...tall.map(b => Math.hypot(b.at[0] - at[0], b.at[1] - at[1])));
  const s = subjectOf(tall.slice(0, 40).map(b => on(c, b.at, b.high))), center = on(c, at, 0.35 * top.high);
  const wet = (p: Vec3) => c.waters.some(w => containsPoint(w.geometry.footprint, [p[0], p[2]]));
  return [{
    kind: 'skyline', on: { id: (top.district ?? top.node).id, picked: top.at }, title: `The skyline of ${top.district ? nameOf(c, top.district) : nameOf(c, c.tree)}`,
    line: `The city has ${count(c.buildings.filter(b => b.high >= 0.5 * top.high).length, 'building')} over ${Math.floor(top.high / 2)} m, the tallest ${Math.round(top.high)} m`, score: 1, subject: s, own: tall.map(b => b.node.id), need: 0.5,
    ways: (_, random) => {
      const some = headings(random, 12).flatMap(yaw => [2.2, 3].map(k => {
        const d = Math.max(650, k * far), p: Vec3 = [center[0] + Math.sin(yaw) * d, 0, center[2] + Math.cos(yaw) * d], low = c.ground(p[0], p[2]);
        const from = (high: number) => ({ at: [p[0], low + high, p[2]] as Vec3, yaw, pitch: Math.atan2(center[1] - low - high, d) });
        return { way: dolly(from(30), from(110)), wet: wet(p) };
      }));
      return [...some.filter(x => x.wet), ...some.filter(x => !x.wet)].map(x => x.way); // over water first
    },
  }];
};

export const towers: Finder = c => c.buildings.slice(0, 15).filter(b => b.high >= 30).map((b, i) => {
  const s = standing(c, b);
  return {
    kind: 'tower', on: { id: b.node.id }, title: nameOf(c, b.lot),
    line: `${b.stories ? `${count(b.stories, 'story', 'stories')}, ` : ''}${Math.round(b.high)} m${i < NTH.length ? `: the ${NTH[i]}tallest building in the city` : `,${inPlace(c, b)}`}`,
    score: 1 - i / 20, subject: s, ways: (lens, random) => round(s, lens, random, { fill: 0.75, tilts: [-0.15, -0.35, -0.55], sweep: 0.5 }),
  };
});

const CIVIC: Record<string, [one: string, many: string]> = {
  hospital: ['hospital', 'hospitals'], school: ['school', 'schools'], library: ['library', 'libraries'], worship: ['place of worship', 'places of worship'], 'fire-station': ['fire station', 'fire stations'],
};
const civic: Finder = c => c.places.filter(p => CIVIC[p.use] && p.name).flatMap((p): View[] => {
  const on = c.buildings.filter(b => b.lot === p.node), all = c.places.filter(x => x.use === p.use).length, [one, many] = CIVIC[p.use];
  if (!on.length) return [];
  const s = subjectOf(on.flatMap(b => standing(c, b).points));
  return [{
    kind: 'civic', on: { id: p.node.id }, title: p.name!, line: `${all > 1 ? `One of the city’s ${all} ${many}` : `The city’s only ${one}`}${p.district ? `,${inPlace(c, p)}` : ''}`,
    score: p.use === 'hospital' ? 1 : p.use === 'worship' ? 0.7 : 0.5, subject: s, ways: (lens, random) => round(s, lens, random, { fill: 0.5, tilts: [-0.2, -0.35, -0.5], sweep: 0.5 }),
  }];
});

const PARKS: Record<string, string> = { park: 'park', plaza: 'plaza', square: 'square', playground: 'playground', 'sports-field': 'sports field', cemetery: 'cemetery', garden: 'garden' };
const green = (p: Place) => !!PARKS[p.use] && !!p.name && p.ha >= 0.15;
const parks: Finder = c => {
  const all = c.places.filter(green).sort((a, b) => b.ha - a.ha);
  return all.map((p, i) => {
    const s = grounds(c, p.node), what = PARKS[p.use], size = p.ha >= 1 ? `${p.ha.toFixed(1)} ha` : `${(Math.round(p.ha * 100) * 100).toLocaleString('en-US')} m²`;
    const step = Number(p.subdistrict?.attrs['subdistrict.step'] ?? 0);
    return { kind: 'park', on: { id: p.node.id }, title: p.name!, line: `A ${what} of ${size}${inPlace(c, p)}`, score: Math.min(1, 0.3 + (i < 5 ? 0.3 : 0) + step / 16), subject: s, need: 0.85, ways: (lens, random) => round(s, lens, random, { fill: 1, tilts: [-0.28, -0.45, -0.7], sweep: 0.4 }) };
  });
};

const shores: Finder = c => c.places.filter(p => p.use === 'shore' && p.name).flatMap((p): View[] => {
  const s = grounds(c, p.node), edge = ringOf(p.node), near = c.waters.map(w => ({ w, d: Math.min(...edge.map(q => Math.min(...ringOf(w).map(r => Math.hypot(r[0] - q[0], r[1] - q[1]))))) })).sort((a, b) => a.d - b.d)[0];
  if (!near || near.d > 250) return [];
  const water = near.w.kind === 'sea' ? 'the sea' : nameOf(c, near.w);
  return [{ kind: 'shore', on: { id: p.node.id }, title: p.name!, line: `Open shore along ${water}${inPlace(c, p)}`, score: Math.min(1, 0.4 + p.ha / 5), subject: s, ways: (lens, random) => round(s, lens, random, { fill: 1.1, tilts: [-0.25, -0.45], sweep: 0.35 }) }];
});

/** The longest straight stretch of a road. */
function straight(r: Road): { from: Point2; to: Point2; long: number } | null {
  let best: { from: Point2; to: Point2; long: number } | null = null;
  for (let i = 0; i + 1 < r.ext.length; i++) for (let j = i + 1; j < r.ext.length; j++) {
    const a = r.ext[i], b = r.ext[j], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 1 || r.ext.slice(i + 1, j).some(p => Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / L > 1)) break;
    if (!best || L > best.long) best = { from: a, to: b, long: L };
  }
  return best;
}
const CATEGORY = { A: 'An arterial', C: 'A collector', L: 'A local street' };
const streets: Finder = c => {
  // whose lots face which street, by its name as it's in their addresses
  const facing = new Map<string, Standing[]>();
  for (const b of c.buildings) { const m = /^\d+ (.+)$/.exec(String(b.lot.attrs.address ?? '')); if (m) facing.set(m[1], [...(facing.get(m[1]) ?? []), b]); }
  return [...c.streets.net.roads.values()].flatMap((r): View[] => {
    const run = straight(r), name = r.home.attrs.roadName;
    if (!run || run.long < 130 || typeof name !== 'string') return [];
    // (looking away from the sun, so the fronts are lit)
    if ((run.to[1] - run.from[1]) * 1 - (run.to[0] - run.from[0]) * 0.9 > 0) [run.from, run.to] = [run.to, run.from];
    const d: Point2 = [(run.to[0] - run.from[0]) / run.long, (run.to[1] - run.from[1]) / run.long];
    const beside = (facing.get(name) ?? []).filter(b => { const x = b.at[0] - run.from[0], z = b.at[1] - run.from[1], t = x * d[0] + z * d[1], off = Math.abs(x * d[1] - z * d[0]); return t > 20 && t < run.long && off < r.width / 2 + 45; });
    if (beside.length < 6) return [];
    const at = beside[0], district = at.district, type = String(district?.attrs['district.type']), homes = ['suburban', 'rural'].includes(type), high = beside.reduce((t, b) => t + b.high, 0) / beside.length;
    if (homes !== (r.category === 'L')) return [];
    const go = Math.min(45, run.long - 90), ahead = (t: number): Point2 => [run.from[0] + d[0] * t, run.from[1] + d[1] * t], s = subjectOf([60, 85, 110].map(t => on(c, ahead(t), 1)));
    return [{
      kind: homes ? 'homes' : 'street', on: { id: r.home.id, picked: ahead(60) }, title: nameOf(c, r.home),
      line: homes ? `Homes${inPlace(c, at)}, ${typeOf(c, district!)}` : `${CATEGORY[r.category]}${inPlace(c, at)}, ${r.width} m wide`,
      score: Math.min(1, 0.3 + (homes ? beside.length / 40 : high / 60)), subject: s, need: 0.9,
      // (to the right of the middle, clear of a median's trees)
      ways: () => { const off = ([x, z]: Point2): Point2 => [x - (d[1] * r.width) / 8, z + (d[0] * r.width) / 8]; return [strollFrom(off(ahead(8)), off(run.to), go, homes ? 2.2 : 3, 0.03, c.ground)]; },
    }];
  });
};

export const bridges: Finder = c => {
  return c.bridges.flatMap((b): View[] => {
    const name = b.attrs.roadName;
    if (typeof name !== 'string') return [];
    const ring = ringOf(b), s = subjectOf(ring.map(p => on(c, p))), long = Math.max(...ring.flatMap(p => ring.map(q => Math.hypot(p[0] - q[0], p[1] - q[1]))));
    const over = c.waters.find(w => b.id.startsWith(`${w.id}/`)) ?? c.waters.find(w => containsPoint(w.geometry.footprint, centroid(b.geometry.footprint)));
    if (!over || long < 30) return [];
    return [{ kind: 'bridge', on: { id: b.id }, title: nameOf(c, b), line: `Crosses ${over.kind === 'sea' ? 'the sea' : nameOf(c, over)} on a bridge ${Math.round(long / 5) * 5} m long`, score: Math.min(1, 0.4 + long / 300), subject: s, ways: (lens, random) => round(s, lens, random, { fill: 0.9, tilts: [-0.2, -0.35, -0.55], sweep: 0.5 }) }];
  });
};

const words = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const WAYS = ['', '', '', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
/** Where many roads meet, or meet at a sharp angle. */
export const junctions: Finder = c => c.streets.net.junctions.flatMap((j): View[] => {
  // (arms leaving from places apart, at a staggered crossing, don't meet at an angle: they may even be parallel)
  const between = (a: Arm, b: Arm) => (Math.hypot(a.from[0] - b.from[0], a.from[1] - b.from[1]) > 5 ? Infinity : Math.acos(Math.max(-1, Math.min(1, a.dir[0] * b.dir[0] + a.dir[1] * b.dir[1]))));
  const sharp = (Math.min(...j.arms.flatMap((a, i) => j.arms.slice(i + 1).map(b => between(a, b)))) * 180) / Math.PI, piece = c.streets.junctions.get(j.id), names = [...new Set(j.arms.map(a => c.names.of(a.road.home.id)))];
  if (!piece || j.arms.length < 4 || !j.arms.some(a => a.road.category !== 'L') || (j.arms.length < 5 && sharp > 32)) return [];
  const reach = 30 + Math.max(...j.arms.map(a => a.road.width)) / 2, s = subjectOf(Array.from({ length: 8 }, (_, k) => on(c, [j.at[0] + reach * Math.cos((k * Math.PI) / 4), j.at[1] + reach * Math.sin((k * Math.PI) / 4)])));
  return [{
    kind: 'junction', on: { id: piece.road.home.id, part: piece.path, picked: j.at }, title: words(names), line: `${WAYS[j.arms.length] ?? j.arms.length} ways meet here${sharp <= 40 ? `, two of them only ${Math.round(sharp)}° apart` : ''}`,
    score: Math.min(1, (j.arms.length - 3) / 5 + Math.max(0, 40 - sharp) / 80), subject: s, ways: (lens, random) => round(s, lens, random, { fill: 0.8, tilts: [-0.8, -1.1], sweep: 0.6 }),
  }];
});

const districts: Finder = c => c.districts.flatMap((d): View[] => {
  const s = grounds(c, d), homes = c.buildings.filter(b => b.district === d).length, ha = area(d.geometry.footprint) / 1e4, type = typeOf(c, d);
  if (homes < 20) return [];
  return [{ kind: 'district', on: { id: d.id }, title: nameOf(c, d), line: `${type[0].toUpperCase()}${type.slice(1)}: ${count(homes, 'building')} on ${Math.round(ha)} ha`, score: 0.4 + 0.6 * Math.min(1, homes / 2000), subject: s, ways: (lens, random) => round(s, lens, random, { fill: 1.15, tilts: [-0.4, -0.6], sweep: 0.3 }) }];
});

const farms: Finder = c => c.places.filter(p => p.use === 'farmhouse').flatMap((p): View[] => {
  const on = c.buildings.filter(b => b.lot === p.node);
  if (!on.length) return [];
  const s = grounds(c, p.node, on.map(b => standing(c, b)));
  return [{ kind: 'farm', on: { id: p.node.id }, title: nameOf(c, p.node), line: `A farmhouse${inPlace(c, p)}, ${p.district ? typeOf(c, p.district) : 'out of town'}`, score: 0.5, subject: s, ways: (lens, random) => round(s, lens, random, { fill: 0.6, tilts: [-0.2, -0.35], sweep: 0.4 }) }];
});

export const FINDERS: Finder[] = [skyline, towers, civic, parks, shores, streets, bridges, junctions, districts, farms];
export const viewsOf = (c: City): View[] => FINDERS.flatMap(f => f(c));
