// Lot layout: stage 7 (2026-12-06-structures-catalog-design.md). Every zoned lot is laid out by the
// grammar's `layout` level: its building footprints, yards and gardens, drives, paths, parking and
// fences become the lot's children. The block's decisions (a row's party walls, setback, depth and
// height) and anything else named `layout.value` above the lot reach it as decisions made above; a
// vacant lot mandates `lot.empty`. Each lot draws from its own stream, so a layout is local to its
// lot. Buildings are drawn as massing boxes until the buildings stage: a building's region is its
// footprint, open to the sky, with its box's height as an attribute (the column above belongs to it).

import { childId } from '../../doc/tree.js';
import type { GaveWay, MultiPolygon, RegionData, RegionNode, Settings } from '../../doc/types.js';
import { difference, intersect, offsetPolygons, remaining, union } from '../../grammar/clipper.js';
import { area } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { derive, nodes, Refusal, type DerivationNode } from '../../levels/derive.js';
import { effective, givingWay, pieceStream, withoutUsers } from '../../levels/decide.js';
import { checkConvexFootprint } from '../../levels/footprint.js';
import { lotFromCity } from '../../levels/fromCity.js';
import { houseStyles } from '../../levels/building.js';
import { plinthOf } from '../blocks/relief.js';
import { decisionEntry } from '../../levels/library.js';
import { depthToBuildOn, meanDepth, GROUND_LEVELS, layoutDecisions } from '../../levels/layout.js';
import { partsOf, startShape } from '../../levels/shape.js';
import { HEIGHT_PARTS } from '../../levels/stories.js';
import { LINKED } from '../../levels/links.js';
import type { Declaration, Decisions, Given, P2, Shape } from '../../levels/types.js';
import { barrierDecisions } from '../../levels/barrier.js';
import { sharedFences, stored } from './fences.js';
import { groundsOf } from './grounds.js';
import { hasBuilding, USE, type LotUse } from '../lots/uses.js';
import { blockRow, blockStream, rowLook } from './rows.js';
import { LEFT_OUT, NO_ROW } from '../declared.js';
import { settingsAt, settingsFrom, type Names } from '../settings.js';
import type { BlockKit, BlockMade, CityKernel, Stage } from '../types.js';

/** the volume a layout may fill: above any building's height range */
const VOLUME = 200;
/** pieces narrower than this (m²) are folded into the yard */
const CRUMB = 0.05;

/** What a layout made, in the city's coordinates: building footprints, and the rest by kind. */
export interface Laid {
  /** each with its shape as the layout made it, in the lot's own frame (`origin` is its zero): what it
   *  faces and how far, and its doors, for the buildings stage */
  buildings: { footprint: MultiPolygon; height: number; role: string; shape: Shape }[];
  origin: P2;
  /** its fences' strips, in the lot's own frame */
  barriers: Shape[];
  ground: Record<string, MultiPolygon>;
  decisions: Decisions;
  tree: DerivationNode;
}

/** A level's pieces as city polygons: footprint order runs the other way, so rings are reversed. */
const toCity = (polys: P2[][], origin: P2): MultiPolygon => polys.map(p => [p.map(([x, z]) => [x + origin[0], z + origin[1]] as [number, number]).reverse()]);

/** Lays out one lot under what it's given, drawing from its own stream, or rebuilding from its stored
 *  decisions, or keeping to what it drew before (`keep`): null if the lot gives the grammar nothing to work with. */
export function layLot(lot: RegionNode, given: Given, seed: number, stored?: Decisions, keep?: Decisions): Laid | null {
  const ring = lot.geometry.footprint[0]?.[0];
  if (!ring) return null;
  const input = lotFromCity(ring as P2[], String(lot.attrs.edges ?? ''), lot.attrs.front as string | undefined);
  if (!input || checkConvexFootprint(input.footprint)) return null;
  const r = derive('lot', { footprint: input.footprint, context: input.context, height: VOLUME, plinth: 0, draw: false, given: { ...given, 'lot.area': area(lot.geometry.footprint), ...(input.front !== undefined ? { 'layout.front': input.front } : {}) }, ...(stored ? { decisions: stored } : { rng: blockStream(seed, lot.id) }), ...(keep ? { keep: { decisions: keep, stream: name => pieceStream(seed, lot.id, name) } } : {}) });
  const out: Laid = { buildings: [], barriers: [], ground: {}, decisions: r.decisions, origin: input.origin, tree: r.tree };
  const ground: Record<string, P2[][]> = {};
  const visit = (n: DerivationNode) => {
    if (n.rule === 'massing') {
      out.buildings.push({ footprint: toCity(partsOf(n.shape).map(p => p.poly), input.origin), height: n.shape.high, role: String(n.attrs['layout.role'] ?? 'main'), shape: n.shape });
      return;
    }
    if (n.rule === 'barrier') { out.barriers.push(n.shape); return; }
    if ((GROUND_LEVELS as readonly string[]).includes(n.rule)) { (ground[n.rule] ??= []).push(...partsOf(n.shape).map(p => p.poly)); return; }
    for (const c of n.children) visit(c);
  };
  for (const n of r.tree.children) visit(n);
  for (const [k, v] of Object.entries(ground)) out.ground[k] = toCity(v, input.origin);
  return out;
}

/** What a layout decides: what users declare of anything else moves nothing on a lot. */
export const LAYOUT_DECISIONS: ReadonlySet<string> = new Set([...[...layoutDecisions, ...barrierDecisions].map(e => e.key), ...HEIGHT_PARTS, 'roof.parapet']);

/** What a finished lot is given: everything declared on the way down to it, less what gave way on it (a
 *  row that gave way there gives none of its answers). */
export function givenOn(declared: (node: RegionNode, row?: Decisions) => Given, lot: RegionNode, gone: GaveWay[] = lot.data?.gaveWay ?? []): Given {
  return without(declared(lot, gone.some(g => g.name === 'layout.party-wall') ? NO_ROW : undefined), gone);
}
/** What a lot was given when it drew without the users' values (`data.drawn`). */
export const drawnUnder = (declared: (node: RegionNode, row?: Decisions) => Given, lot: RegionNode): Given => givenOn(declared, lot, (lot.data?.gaveWay ?? []).filter(g => g.id !== RULED));
/** What's given, less the declarations that gave way (by their edit's id). */
export function without(given: Given, gone: GaveWay[]): Given {
  if (!gone.length) return given;
  const out: Given = { ...given };
  for (const { name, id } of gone) {
    const ds = out[name];
    if (!Array.isArray(ds)) continue;
    const kept = ds.filter(d => (id === RULED ? d.by !== 'rule' : d.id !== id));
    if (kept.length) out[name] = kept; else delete out[name];
  }
  return out;
}

/** Noted in place of an edit's id: what rules declared above of a decision gave way to a user's on one linked to it. */
export const RULED = 'rule';
/** What gave way on a piece, as it's stored there: only these can't be worked out again. */
export const noted = (gone: { name: string; declaration: Declaration }[]): GaveWay[] => gone.map(g => ({ name: g.name, id: g.declaration.id ?? RULED, value: g.declaration.value }));

/** Tells the kernel how each user's declaration fared on a structure: held where a decision kept to it;
 *  missed where it gave way, there or to a rule's answer above. */
export function fare(kernel: CityKernel, piece: { id: string; kind: string }, given: Given, tree: DerivationNode | null, gone: { name: string; declaration: Declaration }[], why = ''): void {
  for (const g of gone) kernel.count(piece, g.name, g.declaration, false, why);
  if (!tree) return;
  // on pieces inside it
  for (const [name, ds] of Object.entries(given)) if (Array.isArray(ds)) for (const d of ds) if (d.piece && !gone.some(g => g.declaration === d)) kernel.count(piece, name, d, true);
  for (const n of nodes(tree)) for (const d of n.decided) {
    const ds = given[d.name];
    if (!Array.isArray(ds) || gone.some(g => g.name === d.name)) continue;
    const user = ds.findLast(x => x.by === 'user' && !x.piece);
    if (user) kernel.count(piece, d.name, user, effective(ds).includes(user), '');
  }
}

/** The lot's children: each piece clipped to the lot and to what came before it, so they partition
 *  it exactly; the yard takes what's left (a concave lot's other parts, straightened corners). */
export function piecesOf(lot: RegionNode, laid: Laid | null, /** its fences, less those its neighbors' stand for */ fences: Shape[] = laid?.barriers ?? []): RegionNode[] {
  const fp = lot.geometry.footprint;
  let left: MultiPolygon = fp;
  const out: RegionNode[] = [];
  const add = (name: string, kind: string, piece: MultiPolygon, attrs: Settings = {}, data?: RegionData) => {
    // slivers left by clipping (a piece's edge against its neighbor's) stay with the yard
    const own = intersect(union(piece, []), left).filter(p => area([p]) >= CRUMB);
    if (!own.length) return;
    left = remaining(left, own);
    out.push({ id: childId(lot.id, name), name, kind, stage: 'layout', geometry: makeSlab(own), attrs, ...(data ? { data, dataStage: Object.fromEntries(Object.keys(data).map(k => [k, 'layout'])) } : {}), children: [] });
  };
  if (laid) {
    laid.buildings.forEach((b, i) => add(`building:${i}`, 'building', b.footprint, { height: b.height, role: b.role }));
    if (fences.length) add('barrier', 'barrier', toCity(fences.map(s => s.poly), laid.origin), {}, { barrier: { strips: fences.map(s => stored(s, laid.origin)) } });
    for (const kind of ['parking', 'drive', 'path', 'garden', 'plaza'] as const) if (laid.ground[kind]) add(kind, kind, laid.ground[kind]);
  }
  // Slivers of what's left, narrower than 0.9 m (the layout straightens a lot's corners under 3°, so its
  // edge can run a little inside a gently bending street), join the ground piece beside them: parking
  // and drives meet the street. Only where there are any (the offsets cost time).
  if (out.some(o => o.kind === 'parking' || o.kind === 'drive')) {
    const thin = difference(left, offsetPolygons(offsetPolygons(left, -0.45), 0.45));
    for (const poly of thin) {
      const size = area([poly]);
      if (size < CRUMB) continue;
      const grown = offsetPolygons([poly], 0.05);
      let best: RegionNode | null = null, most = 1e-4;
      for (const o of out) if (o.kind !== 'building' && o.kind !== 'barrier') { const a = area(intersect(grown, o.geometry.footprint)); if (a > most) { best = o; most = a; } }
      if (!best) continue;
      // Clipping a sliver that touches a hole can lose the hole: keep the merge only if the areas add up.
      const rest = difference(left, [poly]), joined = union(best.geometry.footprint, [poly]);
      // (millimeter rounding along a long sliver's edges is allowed for; a lost hole is a whole piece)
      const tol = Math.max(0.05, 0.005 * size);
      if (Math.abs(area(left) - size - area(rest)) > tol || Math.abs(area(best.geometry.footprint) + size - area(joined)) > tol) continue;
      best.geometry = makeSlab(joined); left = rest;
    }
  }
  // What a bent lot's layout didn't reach is paved where all its own grounds are.
  const paved = laid?.ground.plaza && !laid.ground.yard ? out.find(o => o.kind === 'plaza') : undefined;
  if (paved && area(left) >= CRUMB) paved.geometry = makeSlab(union(paved.geometry.footprint, left));
  else if (area(left) >= CRUMB || !out.length) out.push({ id: childId(lot.id, 'yard'), name: 'yard', kind: 'yard', stage: 'layout', geometry: makeSlab(left), attrs: {}, children: [] });
  else if (area(left) > 0) {
    // A crumb too small to be a yard joins the biggest piece, so nothing is left uncovered.
    const big = out.reduce((a, b) => (area(b.geometry.footprint) > area(a.geometry.footprint) ? b : a));
    big.geometry = makeSlab(union(big.geometry.footprint, left));
  }
  return out;
}

/** This stage's settings under the names they go by. */
export const LAYOUT_NAMES = { rowStorefront: 'block.row-shops', rowOther: 'block.row-other' } satisfies Names;

export const layout: Stage = {
  id: 'layout',
  title: 'Lot layout',
  settings: [
    { key: LAYOUT_NAMES.rowStorefront, label: 'Row blocks: shops', type: 'number', min: 0, max: 1, step: 0.05, default: 0.85, help: 'Share of HC, HCR and HCO blocks built as rows (party walls, one setback)', group: 'Rows' },
    { key: LAYOUT_NAMES.rowOther, label: 'Row blocks: houses, offices', type: 'number', min: 0, max: 1, step: 0.05, default: 0.3, help: 'Share of HR and HO blocks built as rows', group: 'Rows' },
  ],
  // A row: a block's lots built side line to side line. A user may say no rows (or rows) for a block or
  // anything above it; rows only in H zones.
  // Anything else a layout decides may be declared too, what a row decides for its buildings, and a flat roof's parapet,
  // which leaves its stories less of the height.
  decisions: [...layoutDecisions.filter(e => e.key !== 'lot.empty' && e.key !== 'layout.front'), ...barrierDecisions, ...HEIGHT_PARTS.map(decisionEntry), ...['roof.parapet', 'building.row', 'building.style', 'wall.color', 'roof.color'].map(decisionEntry)],

  // a row holds its whole block together
  block: { reads: ['district.type', 'subdistrict.step'], make: laidOut },
};

/** What's declared for each lot to hold, not the row. */
const DEPENDS = new Set(['layout.coverage', 'layout.floor-area-ratio', 'layout.parking-spaces', 'layout.back-yard']);

/** How deep a lot is behind its front, if its zone's building fits on it: at most, and on average across it. */
function depthOf(lot: RegionNode, zone: string): [number, number] | null {
  const ring = lot.geometry.footprint[0]?.[0], input = ring && lotFromCity(ring as P2[], String(lot.attrs.edges ?? ''), lot.attrs.front as string | undefined);
  if (!input || checkConvexFootprint(input.footprint)) return null;
  const s = startShape(input.footprint, input.context, 0, 1), deep = depthToBuildOn(s, zone, input.front);
  return deep === null ? null : [deep, Math.min(deep, meanDepth(s, area(lot.geometry.footprint), input.front))];
}

function laidOut(block: RegionNode, { kernel, attr, settings, rng }: BlockKit): BlockMade {
  const zone = block.attrs['block.zone'], all = block.children.filter(n => n.kind === 'lot').sort((a, b) => a.id.localeCompare(b.id));
  if (typeof zone !== 'string' || !all.length) return {};
  const seed = Math.floor(rng() * 2 ** 32), children = new Map<string, RegionNode[]>(), data = new Map<string, RegionData>();
  const stats: Record<string, number> = { lots: 0, leftOut: 0, built: 0, empty: 0, vacant: 0, unusable: 0, buildings: 0, threw: 0, rowBlocks: 0, rowsDropped: 0 }, gaveUp: NonNullable<BlockMade['gaveUp']> = [];
  // Those that are all grounds, then the rest by the grammar.
  const isGrounds = (l: RegionNode) => l.attrs[USE] !== undefined && !hasBuilding(l.attrs[USE]), lots = all.filter(l => !isGrounds(l));
  for (const l of all) if (isGrounds(l)) children.set(l.id, groundsOf(l, l.attrs[USE] as LotUse, pieceStream(seed, l.id, 'grounds')));
  stats.grounds = all.length - lots.length;
  if (!lots.length) return { children, counts: stats };
  const hasUser = (g: Given) => Object.values(g).some(ds => Array.isArray(ds) && effective(ds).some(d => d.by === 'user'));
  type Tried = { laid: Laid | null | 'threw'; given: Given; gone: { name: string; declaration: Declaration }[]; /** what it drew without the users' */ drawn?: Decisions };
  const plain = (lot: RegionNode, given: Given, keep?: Decisions): Laid | null | 'threw' => {
    try { return layLot(lot, given, seed, undefined, keep); }
    catch (e) { if (!(e instanceof Refusal) && !(e instanceof Error && /derivation|gave up/.test(e.message))) throw e; return 'threw'; }
  };
  const lay = (lot: RegionNode, row: Decisions | undefined): Tried => {
    const given = kernel.declaredOn(lot, row);
    if (!hasUser(given)) return { laid: plain(lot, given), given, gone: [] };
    // What the lot is without them: only what they make impossible is drawn again.
    const free = withoutUsers(given, LAYOUT_DECISIONS), was = free && plain(lot, free);
    const drawn = was && was !== 'threw' && was.decisions['lot.empty'] !== true ? was.decisions : undefined, more = drawn ? { drawn } : {};
    // With users' declarations, ending empty when nobody asked for it is a refusal: they give way.
    try {
      const r = givingWay(given, g => {
        const l = plain(lot, g, drawn);
        if (l === 'threw' || l?.decisions['lot.empty'] === true) throw new Refusal('lot', 'left empty');
        return l;
      }, LINKED);
      return { laid: r.built, given, gone: r.gaveWay, ...more };
    } catch (e) {
      if (!(e instanceof Refusal)) throw e;
      return { laid: plain(lot, given, drawn), given, gone: [], ...more }; // it refuses whatever they declare
    }
  };
  const emptied = (t: Tried) => t.laid === 'threw' || t.laid?.decisions['lot.empty'] === true;
  // A lot its row left empty: one that the row made refuse (laid without the row, it builds).
  const refused = (lot: RegionNode, t: Tried) =>
    lot.attrs['lot.empty'] !== true && emptied(t) && (() => { const free = lay(lot, NO_ROW).laid; return free !== 'threw' && free?.decisions['lot.empty'] === false; })();

  // What's declared above the row of how much is built, or how deep it is, it may only narrow: a lot that could hold it but for the row.
  const missed = (lot: RegionNode, t: Tried) => {
    const names = t.gone.filter(g => DEPENDS.has(g.name) && g.declaration.by === 'user').map(g => g.name);
    return names.length > 0 && (() => { const free = lay(lot, NO_ROW); return !emptied(free) && names.some(n => !free.gone.some(g => g.name === n)); })();
  };

  // The block's level first: its row, fitted to its lots.
  const own = settingsAt(attr, LAYOUT_NAMES, settingsFrom(settings, LAYOUT_NAMES));
  const piece = { id: block.id, kind: 'block', footprint: block.geometry.footprint };
  const depths = zone[0] !== 'H' ? [] : lots.filter(l => l.attrs['lot.empty'] !== true).flatMap(l => { const d = depthOf(l, zone); return d ? [d] : []; });
  const { row: drawn, mandated: declared } = blockRow(zone, piece, kernel, { storefront: Number(own.rowStorefront), other: Number(own.rowOther) }, depths);
  let row = drawn, laid = lots.map(lot => lay(lot, row));
  const leftOut = new Set<number>();
  if (row['layout.party-wall'] === 'both') {
    // The lots that can't take the row are built without it; one nobody declared goes where too few are left in it.
    lots.forEach((lot, i) => { if (refused(lot, laid[i]) || (!declared && missed(lot, laid[i]))) leftOut.add(i); });
    const built = lots.filter(l => l.attrs['lot.empty'] !== true).length, left = built - leftOut.size;
    if (!declared && leftOut.size && (left < 2 || left * 2 < built)) { row = NO_ROW; laid = lots.map(lot => lay(lot, row)); leftOut.clear(); stats.rowsDropped++; }
    for (const i of leftOut) {
      const user = laid[i].given['layout.party-wall'], by = Array.isArray(user) ? user.findLast(d => d.by === 'user') : undefined, free = lay(lots[i], NO_ROW);
      laid[i] = by ? { ...free, gone: [...free.gone.filter(g => g.name !== 'layout.party-wall'), { name: 'layout.party-wall', declaration: by }] } : free;
      if (by) leftOut.delete(i); // (it's noted as the user's)
    }
  }
  if (row['building.row'] !== undefined) {
    const stories = kernel.declared(piece, 'body.stories');
    const takes = zone !== 'HR' ? [] : laid.flatMap((t, i) => (leftOut.has(i) || t.laid === 'threw' ? [] : t.laid?.buildings ?? [])).map(b => houseStyles(b.shape, plinthOf(b.footprint, block.data?.relief), false, stories));
    row = { ...row, ...rowLook(zone, piece, kernel, row, takes.reduce((a, x) => a.filter(n => x.includes(n)), takes[0] ?? [])) };
  }
  if (Object.keys(row).length) data.set(block.id, { row });
  if (row['layout.party-wall'] === 'both') stats.rowBlocks++;
  const fences = sharedFences(laid.map(t => (t.laid === 'threw' ? null : t.laid)));
  lots.forEach((lot, i) => {
    stats.lots++;
    const t = laid[i], l = t.laid === 'threw' ? null : t.laid;
    if (t.laid === 'threw') { stats.threw++; gaveUp.push({ piece: lot.id, what: `${zone} lot`, why: 'its layout broke down', handed: { row } }); }
    fare(kernel, { id: lot.id, kind: 'lot' }, t.given, l?.tree ?? null, t.gone);
    if (!l) stats.unusable++;
    else {
      const gone = [...noted(t.gone), ...(leftOut.has(i) ? [{ name: 'layout.party-wall', id: LEFT_OUT, value: 'both' }] : [])];
      if (leftOut.has(i)) stats.leftOut++;
      data.set(lot.id, { layout: l.decisions, ...(t.drawn && JSON.stringify(t.drawn) !== JSON.stringify(l.decisions) ? { drawn: t.drawn } : {}), ...(gone.length ? { gaveWay: gone } : {}) });
      if (lot.attrs['lot.empty'] === true) stats.vacant++;
      else if (l.decisions['lot.empty'] === true) { stats.empty++; stats[`empty:${zone}`] = (stats[`empty:${zone}`] ?? 0) + 1; }
      else stats.built++;
      stats.buildings += l.buildings.length;
    }
    children.set(lot.id, piecesOf(lot, l, fences[i]));
  });
  return { children, data, counts: stats, gaveUp };
}
