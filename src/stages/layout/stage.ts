// Lot layout: stage 7 (2026-12-06-structures-catalog-design.md). Every zoned lot is laid out by the
// grammar's `layout` level: its building footprints, yards and gardens, drives, paths, parking and
// fences become the lot's children. The block's decisions (a row's party walls, setback, depth and
// height) and anything else named `layout.value` above the lot reach it as decisions made above; a
// vacant lot mandates `lot.empty`. Each lot draws from its own stream, so a layout is local to its
// lot. Buildings are drawn as massing boxes until the buildings stage: a building's region is its
// footprint, open to the sky, with its box's height as an attribute (the column above belongs to it).

import { childId, walk } from '../../doc/tree.js';
import type { GaveWay, MultiPolygon, RegionData, RegionNode, Settings } from '../../doc/types.js';
import { difference, intersect, offsetPolygons, remaining, union } from '../../grammar/clipper.js';
import { area } from '../../grammar/polygon.js';
import { makeSlab } from '../../grammar/slab.js';
import { derive, nodes, Refusal, type DerivationNode } from '../../levels/derive.js';
import { effective, givingWay, pieceStream, withoutUsers } from '../../levels/decide.js';
import { checkConvexFootprint } from '../../levels/footprint.js';
import { lotFromCity } from '../../levels/fromCity.js';
import { decisionEntry } from '../../levels/library.js';
import { GROUND_LEVELS, layoutDecisions } from '../../levels/layout.js';
import { partsOf } from '../../levels/shape.js';
import { HEIGHT_PARTS, LINKED } from '../../levels/stories.js';
import type { Declaration, Decisions, Given, P2, Shape } from '../../levels/types.js';
import { blockRow, blockStream, ROW_TRIES } from './rows.js';
import { kernelOf } from '../kernel.js';
import { settingsAt, settingsFrom, type Names } from '../settings.js';
import type { CityKernel, Stage } from '../types.js';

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
  barriers: MultiPolygon;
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
  const r = derive('lot', { footprint: input.footprint, context: input.context, height: VOLUME, plinth: 0, draw: false, given: input.front !== undefined ? { ...given, 'layout.front': input.front } : given, ...(stored ? { decisions: stored } : { rng: blockStream(seed, lot.id) }), ...(keep ? { keep: { decisions: keep, stream: name => pieceStream(seed, lot.id, name) } } : {}) });
  const out: Laid = { buildings: [], barriers: [], ground: {}, decisions: r.decisions, origin: input.origin, tree: r.tree };
  const barriers: P2[][] = [], ground: Record<string, P2[][]> = {};
  const visit = (n: DerivationNode) => {
    if (n.rule === 'massing') {
      out.buildings.push({ footprint: toCity(partsOf(n.shape).map(p => p.poly), input.origin), height: n.shape.high, role: String(n.attrs['layout.role'] ?? 'main'), shape: n.shape });
      return;
    }
    if (n.rule === 'barrier') { barriers.push(...partsOf(n.shape).map(p => p.poly)); return; }
    if ((GROUND_LEVELS as readonly string[]).includes(n.rule)) { (ground[n.rule] ??= []).push(...partsOf(n.shape).map(p => p.poly)); return; }
    for (const c of n.children) visit(c);
  };
  for (const n of r.tree.children) visit(n);
  out.barriers = toCity(barriers, input.origin);
  for (const [k, v] of Object.entries(ground)) out.ground[k] = toCity(v, input.origin);
  return out;
}

/** What a layout decides: what users declare of anything else moves nothing on a lot. */
export const LAYOUT_DECISIONS: ReadonlySet<string> = new Set([...layoutDecisions.map(e => e.key), ...HEIGHT_PARTS]);

const NO_ROW: Decisions = { 'layout.party-wall': 'none' };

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
export function piecesOf(lot: RegionNode, laid: Laid | null): RegionNode[] {
  const fp = lot.geometry.footprint;
  let left: MultiPolygon = fp;
  const out: RegionNode[] = [];
  const add = (name: string, kind: string, piece: MultiPolygon, attrs: Settings = {}) => {
    // slivers left by clipping (a piece's edge against its neighbor's) stay with the yard
    const own = intersect(union(piece, []), left).filter(p => area([p]) >= CRUMB);
    if (!own.length) return;
    left = remaining(left, own);
    out.push({ id: childId(lot.id, name), name, kind, stage: 'layout', geometry: makeSlab(own), attrs, children: [] });
  };
  if (laid) {
    laid.buildings.forEach((b, i) => add(`building:${i}`, 'building', b.footprint, { height: b.height, role: b.role }));
    add('barrier', 'barrier', laid.barriers, { height: 2.2 });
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
  if (area(left) >= CRUMB || !out.length) out.push({ id: childId(lot.id, 'yard'), name: 'yard', kind: 'yard', stage: 'layout', geometry: makeSlab(left), attrs: {}, children: [] });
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
  // a row holds its whole block together
  local: 'block',
  title: 'Lot layout',
  settings: [
    { key: LAYOUT_NAMES.rowStorefront, label: 'Row blocks: shops', type: 'number', min: 0, max: 1, step: 0.05, default: 0.85, help: 'Share of HC, HCR and HCO blocks built as rows (party walls, one setback)', group: 'Rows' },
    { key: LAYOUT_NAMES.rowOther, label: 'Row blocks: houses, offices', type: 'number', min: 0, max: 1, step: 0.05, default: 0.3, help: 'Share of HR and HO blocks built as rows', group: 'Rows' },
  ],
  // A row: a block's lots built side line to side line. A user may say no rows (or rows) for a block or
  // anything above it; rows only in H zones.
  // Anything else a layout decides may be declared too, and what a row decides for its buildings.
  decisions: [...layoutDecisions.filter(e => e.key !== 'lot.empty' && e.key !== 'layout.front'), ...HEIGHT_PARTS.map(decisionEntry), ...['building.row', 'building.style', 'wall.color', 'roof.color'].map(decisionEntry)],

  run(input) {
    const { tree, leaves, rng, settings, attr } = input, kernel = kernelOf(input);
    const t0 = performance.now();
    const seed = Math.floor(rng() * 2 ** 32);
    const site = settingsFrom(settings, LAYOUT_NAMES);
    const parent = new Map<string, RegionNode>();
    walk(tree, n => { for (const c of n.children) parent.set(c.id, n); });
    const children = new Map<string, RegionNode[]>(), data = new Map<string, RegionData>();
    const stats: Record<string, number> = { lots: 0, built: 0, empty: 0, vacant: 0, unusable: 0, buildings: 0, threw: 0, rowBlocks: 0, rowRetries: 0, rowsDropped: 0 };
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

    const byBlock = new Map<RegionNode, RegionNode[]>();
    for (const lot of leaves.filter(n => n.kind === 'lot').sort((a, b) => a.id.localeCompare(b.id))) {
      const block = parent.get(lot.id);
      if (block && typeof block.attrs['block.zone'] === 'string') byBlock.set(block, [...(byBlock.get(block) ?? []), lot]);
    }
    for (const [block, lots] of byBlock) {
      const zone = String(block.attrs['block.zone']);
      // The block's level first: its row, retried while its lots refuse it.
      const own = settingsAt(k => attr(block, k), LAYOUT_NAMES, site);
      const piece = { id: block.id, kind: 'block', parent: parent.get(block.id)!, footprint: block.geometry.footprint };
      let row: Decisions = {}, laid: Tried[] = [], declared = false;
      for (let k = 0; k < ROW_TRIES; k++) {
        const tried = blockRow(zone, piece, kernel, { storefront: Number(own.rowStorefront), other: Number(own.rowOther) }, k);
        row = tried.row; declared = tried.mandated;
        laid = lots.map(lot => lay(lot, row));
        // a declared row is never given up for the whole block
        if (row['layout.party-wall'] !== 'both' || (declared && k === ROW_TRIES - 2) || !lots.some((lot, i) => refused(lot, laid[i]))) break;
        stats.rowRetries++;
        if (k === ROW_TRIES - 2) stats.rowsDropped++;
      }
      // Only the lots that can't take a declared row are laid without it.
      if (declared && row['layout.party-wall'] === 'both') lots.forEach((lot, i) => {
        const user = laid[i].given['layout.party-wall'], by = Array.isArray(user) ? user.findLast(d => d.by === 'user') : undefined;
        if (!by || !refused(lot, laid[i])) return;
        const free = lay(lot, NO_ROW);
        laid[i] = { ...free, gone: [...free.gone.filter(g => g.name !== 'layout.party-wall'), { name: 'layout.party-wall', declaration: by }] };
      });
      if (Object.keys(row).length) data.set(block.id, { row });
      if (row['layout.party-wall'] === 'both') stats.rowBlocks++;
      lots.forEach((lot, i) => {
        stats.lots++;
        const t = laid[i], l = t.laid === 'threw' ? null : t.laid;
        if (t.laid === 'threw') stats.threw++;
        fare(kernel, { id: lot.id, kind: 'lot' }, t.given, l?.tree ?? null, t.gone);
        if (!l) stats.unusable++;
        else {
          data.set(lot.id, { layout: l.decisions, ...(t.drawn && JSON.stringify(t.drawn) !== JSON.stringify(l.decisions) ? { drawn: t.drawn } : {}), ...(t.gone.length ? { gaveWay: noted(t.gone) } : {}) });
          if (lot.attrs['lot.empty'] === true) stats.vacant++;
          else if (l.decisions['lot.empty'] === true) { stats.empty++; stats[`empty:${zone}`] = (stats[`empty:${zone}`] ?? 0) + 1; }
          else stats.built++;
          stats.buildings += l.buildings.length;
        }
        children.set(lot.id, piecesOf(lot, l));
      });
    }
    stats.ms = Math.round(performance.now() - t0);
    data.set(tree.id, { layoutStats: stats });
    return { children, data };
  },
};
