// Lots: stage 6. Every zoned block is cut into lots sized by its zone and density step, with open
// ground in the middle of very deep blocks; each lot records what lies along each of its sides.
// Design: docs/superpowers/specs/2026-11-27-lots-design.md

import { settingsAt, settingsFrom, type Names } from '../settings.js';
import { childId } from '../../doc/tree.js';
import type { MultiPolygon, Point2, RegionNode, Settings } from '../../doc/types.js';
import { area, bounds, centroid, containsPoint } from '../../grammar/polygon.js';
import { placeName } from '../../naming/places.js';
import { NAME_FIELD } from '../../naming/fields.js';
import { addressed } from './address.js';
import { difference } from '../../grammar/clipper.js';
import { makeSlab } from '../../grammar/slab.js';
import { FACES, isSpecial, type Zone } from '../blocks/rules.js';
import { obb } from '../blocks/geometry.js';
import { pieceStream } from '../../levels/decide.js';
import { farmhouse, fields } from './farm.js';
import { givenBy, USE, useCandidates, useDecision, type LotUse } from './uses.js';
import type { Stage } from '../types.js';
import { middle, type DistrictType } from '../districts/rules.js';
import { decisionEntry } from '../../levels/library.js';
import { edgesOf, frontOf } from './faces.js';
import { sideAt } from '../blocks/sides.js';
import { cutTo, fared } from './fit.js';
import { LOT_COUNT, LOT_DEPTH, LOT_FRONTAGE, LOT_SIZE, lotSettings } from './settings.js';
import { askedLot, lotTarget, openReach } from './rules.js';

/** This stage's settings under the names they go by (`level.value`: the level that uses each). */
export const LOTS_NAMES = {
  lotSize: LOT_SIZE,
  ruralVacancy: 'block.vacancy-rural',
  suburbanVacancy: 'block.vacancy-suburban',
} satisfies Names;

type Own = { lotSize: number; ruralVacancy: number; suburbanVacancy: number };
/** Empty lots within a block (the owner): each lot's chance, by its district's type. */
/** How likely a lot is left vacant: by its type, and in the suburbs less the denser it is (as set in the middle of their range). */
const vacancy = (s: Own, t: DistrictType | undefined, step: number) => (t === 'rural' ? s.ruralVacancy : t === 'suburban' ? s.suburbanVacancy * Math.max(0, 1 + 0.5 * (middle(t) - step)) : 0);

/** the share of blocks of farmland with a farmhouse */
const FARMHOUSES = 0.75;

export const lots: Stage = {
  id: 'lots',
  title: 'Lots',
  settings: [
    { key: LOTS_NAMES.ruralVacancy, label: 'Rural vacancy', type: 'number', min: 0, max: 0.9, step: 0.05, default: 0.4, help: 'Share of rural lots left empty' },
    { key: LOTS_NAMES.suburbanVacancy, label: 'Suburban vacancy', type: 'number', min: 0, max: 0.5, step: 0.01, default: 0.08, help: 'Share of suburban lots left empty' },
  ],
  uses: lotSettings,
  // A lot's name sits alongside its address, never replacing it (The Berkowitz Building, 123 Main St).
  overridable: { lot: [{ ...NAME_FIELD, help: 'Shown with the address, never instead of it' }] },
  // An empty lot (`lot.empty`), by its district type's vacancy: the user may set it on a lot, or on a
  // block or anything above it for every lot there. In a special zone, what the lot is for (`uses.ts`).
  decisions: [decisionEntry('lot.empty'), useDecision],

  block: {
    reads: ['district.type', 'subdistrict.step', LOT_SIZE, LOT_FRONTAGE, LOT_DEPTH, LOT_COUNT],
    make(block, { attr, kernel, settings, rng }) {
      const node = (name: string, kind: string, fp: MultiPolygon, attrs: Settings): RegionNode =>
        ({ id: childId(block.id, name), name, kind, stage: 'lots', geometry: makeSlab(fp), attrs, children: [] });
      // A block with no zone has no lots: it's all open ground.
      if (typeof block.attrs['block.zone'] !== 'string') return { children: new Map([[block.id, [node('open:0', 'open', block.geometry.footprint, {})]]]), counts: { openGround: 1, openHa: area(block.geometry.footprint) / 1e4 } };
      const zone = block.attrs['block.zone'] as Zone, step = Number(attr('subdistrict.step') ?? 9);
      const type = attr('district.type') as DistrictType | undefined;
      // This block's settings: set on it or above it, else the site's.
      const own = settingsAt(attr, LOTS_NAMES, settingsFrom(settings, LOTS_NAMES)) as unknown as Own, scale = own.lotSize;
      const allowedCats = FACES[zone];
      const on = sideAt(block.data?.sides ?? []);
      const piece = { id: block.id, kind: 'block', footprint: block.geometry.footprint };
      // A special zone's block is one lot, but for farmland: a farmhouse's, and fields.
      const special = isSpecial(zone) ? zone : null, seed = Math.floor(rng() * 2 ** 32), chance = (id: string, what: string) => pieceStream(seed, id, what);
      const home = zone === 'AG' && chance(block.id, 'farmhouse')() < FARMHOUSES ? farmhouse(block.geometry.footprint, block.data?.sides ?? []) : null;
      const { out, target } = special ? { target: { frontage: 0, depth: 0 }, out: { open: null, refused: 0, lots: zone !== 'AG' ? [block.geometry.footprint]
        : [...(home ? [home] : []), ...fields(home ? difference(block.geometry.footprint, home) : block.geometry.footprint, chance(block.id, 'fields'))] } } : cutTo(block.geometry.footprint, askedLot(lotTarget(zone, step, scale, type), name => kernel.declared(piece, name)), {
        allowed: p => { const s = on(p); return !!s && s.facing !== 'open' && allowedCats.includes(s.facing); },
        rank: p => on(p)?.rank ?? 0,
        reach: openReach(type),
      }, kernel.declaredOn(block), lot => frontOf(lot, on, allowedCats)?.run ?? 0);
      const minRun = 0.5 * target.frontage;
      const stats: Record<string, number> = { blocks: 1, lots: out.lots.length, [`lots:${zone}`]: out.lots.length, openGround: 0, openHa: 0, refused: out.refused };

      // What's beyond a lot's side: another lot of this block, its open ground, or neither.
      const boxes = out.lots.map(l => ({ l, b: bounds(l) }));
      const inBlock = (p: Point2): 'lot' | 'open' | null => {
        if (out.open && containsPoint(out.open, p)) return 'open';
        return boxes.some(({ l, b }) => p[0] >= b.minX && p[0] <= b.maxX && p[1] >= b.minZ && p[1] <= b.maxZ && containsPoint(l, p)) ? 'lot' : null;
      };
      const kids: RegionNode[] = [], roads: (string | undefined)[] = [], runs: number[] = [];
      out.lots.forEach((fp, i) => {
        const edges = edgesOf(fp, on, inBlock);
        const front = frontOf(fp, on, allowedCats, minRun);
        const attrs: Settings = { edges };
        if (front) { attrs.front = front.category; stats[`front:${front.category}`] = (stats[`front:${front.category}`] ?? 0) + 1; } else stats.unfronted = (stats.unfronted ?? 0) + 1;
        roads.push(front?.road);
        runs.push(front?.run ?? 0);
        // Each lot from its own stream, so one lot's value never moves another's. Only an empty lot
        // carries it: a lot not empty leaves its layout free to fall back to empty.
        const p = vacancy(own, type, step), lot = { id: childId(block.id, `lot:${i}`), kind: 'lot', parent: block, footprint: fp };
        if (special) {
          const { short } = obb(fp), c = home && i === 0 ? { values: [{ value: 'farmhouse' }] } : useCandidates(special, { ha: area(fp) / 1e4, short, step, water: (block.data?.sides ?? []).some(s => s.water) }, block.data?.aside?.use);
          const use = kernel.decide(lot, USE, c) as LotUse;
          attrs[USE] = use;
          // (a stem is the only one of its kind, not of another)
          const aside = block.data?.aside, called = aside?.stem && aside.zone === zone ? placeName(use, aside.stem) : undefined;
          if (called) attrs.placeName = called;
          const given = givenBy(use, short, chance(lot.id, 'given'));
          stats[`use:${use}`] = (stats[`use:${use}`] ?? 0) + 1;
          kids.push({ ...node(`lot:${i}`, 'lot', fp, attrs), ...(Object.keys(given).length ? { data: { given }, dataStage: { given: 'lots' } } : {}) });
          return;
        }
        const empty = kernel.decide(lot, 'lot.empty', { values: [{ value: true, weight: p }, { value: false, weight: 1 - p }] });
        if (empty === true) { attrs['lot.empty'] = true; stats.vacant = (stats.vacant ?? 0) + 1; }
        kids.push(node(`lot:${i}`, 'lot', fp, attrs));
      });
      for (const f of fared(kernel.declaredOn(block), out.lots, runs)) kernel.count({ id: block.id, kind: 'block' }, f.name, f.declaration, f.held, f.why);
      addressed(block.data?.sides ?? [], out.lots.map((fp, i) => ({ at: centroid(fp), road: roads[i] }))).forEach((a, i) => { if (a) kids[i].attrs.address = a; else stats.unaddressed = (stats.unaddressed ?? 0) + 1; });
      if (out.open) {
        kids.push(node('open:0', 'open', out.open, {}));
        stats.openGround++;
        stats.openHa += area(out.open) / 1e4;
      }
      return { children: new Map([[block.id, kids]]), counts: stats };
    },
  },
};
