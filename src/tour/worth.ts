// Worth a look: a few places of the stage shown, for the whole city's inspector: what gave up, the extremes, and the odd ones.

import type { Point2, RegionNode } from '../doc/types.js';
import { area, centroid } from '../grammar/polygon.js';
import type { GaveUp } from '../stages/types.js';
import { count, nameOf, type City } from './facts.js';
import { bridges, junctions, towers, type On, type View } from './finders.js';

export interface Spot { why: string; name: string; on: On }

/** What a stage makes, to find the extremes among. */
const MAKES: Record<string, string[]> = { terrain: ['flat', 'slope', 'river', 'pond'], districts: ['district'], arterials: ['superblock'], subdistricts: ['subdistrict'], blocks: ['block'], lots: ['lot'], layout: ['lot'], buildings: ['building'] };
const MOST = 3;

const size = (m2: number) => (m2 >= 1e4 ? `${(m2 / 1e4).toFixed(m2 >= 1e5 ? 0 : 1)} ha` : `${Math.round(m2).toLocaleString('en-US')} m²`);
/** How far across a piece is at its narrowest, at most: its area over the longest distance in it. */
const narrow = (n: RegionNode) => {
  const ring: Point2[] = n.geometry.footprint.flatMap(p => p[0]), long = Math.max(...ring.flatMap(a => ring.map(b => Math.hypot(a[0] - b[0], a[1] - b[1]))));
  return long ? area(n.geometry.footprint) / long ** 2 : 1;
};

export function worthALook(c: City, stage: string, gaveUp: GaveUp[]): Spot[] {
  const out: Spot[] = [], kinds = new Set(MAKES[stage] ?? []), pieces: RegionNode[] = [];
  const at = (n: RegionNode): On => ({ id: n.id, picked: centroid(n.geometry.footprint) }), all = new Map<string, RegionNode>();
  const visit = (n: RegionNode) => { all.set(n.id, n); if (kinds.has(n.kind)) pieces.push(n); n.children.forEach(visit); };
  visit(c.tree);
  const add = (why: string, n: RegionNode | undefined) => { if (n && !out.some(s => s.on.id === n.id)) out.push({ why, name: nameOf(c, n), on: at(n) }); };
  const best = (list: RegionNode[], of: (n: RegionNode) => number) => list.reduce<RegionNode | undefined>((b, n) => (!b || of(n) > of(b) ? n : b), undefined);
  const views = (why: (v: View, i: number) => string, list: View[]) => [...list].sort((a, b) => b.score - a.score).slice(0, MOST).forEach((v, i) => out.push({ why: why(v, i), name: v.title, on: v.on }));

  for (const g of gaveUp.filter(g => g.stage === stage && all.has(g.piece)).slice(0, MOST)) out.push({ why: `Gave up: ${g.what}, ${g.why}`, name: nameOf(c, all.get(g.piece)!), on: at(all.get(g.piece)!) });
  const m2 = new Map(pieces.map(n => [n, area(n.geometry.footprint)])), of = (n: RegionNode) => m2.get(n)!;
  if (stage === 'terrain') {
    const steep = best(pieces.filter(n => typeof n.attrs.meanSteepness === 'number'), n => Number(n.attrs.meanSteepness)), high = best(pieces.filter(n => typeof n.attrs.maxElevation === 'number'), n => Number(n.attrs.maxElevation));
    if (high) add(`Highest: ${Math.round(Number(high.attrs.maxElevation))} m`, high);
    if (steep) add('Steepest', steep);
  }
  if (stage === 'buildings') views((_, i) => ['Tallest', 'Second-tallest', 'Third-tallest'][i], towers(c));
  else if (stage === 'streets' || stage === 'furniture') views(v => v.line, junctions(c));
  if (pieces.length > 1 && stage !== 'buildings') {
    const large = best(pieces, of)!, small = best(pieces, n => -of(n))!, thin = best(pieces.filter(n => n.kind !== 'river'), n => -narrow(n));
    add(`Largest: ${size(of(large))}`, large);
    add(`Smallest: ${size(of(small))}`, small);
    add('Narrowest for its length', thin);
  }
  if (stage === 'arterials' || stage === 'streets') views(v => v.line, bridges(c));
  if (stage === 'lots' || stage === 'layout') {
    const park = c.places.filter(p => p.use === 'park').sort((a, b) => b.ha - a.ha)[0];
    if (park) add('Largest park', park.node);
  }
  if (stage === 'districts') {
    const near = c.districts.filter(d => d.attrs['district.type'] === 'financial');
    if (near.length) add(near.length > 1 ? `One of ${count(near.length, 'financial district')}` : 'The financial district', near[0]);
  }
  return out;
}
