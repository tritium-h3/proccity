// The inspector's model (2026-12-27-decisions-inspector-design.md, "The inspector"): for one piece, every
// decision made on it and every one made further down that may be declared on it, each with what holds,
// where that came from and what else it could be. Pure: read from the city as it stands (what's declared
// is found by the walk down, `declared.ts`; a lot's or building's answers by deriving it again).

import type { CityDoc, Override, RegionNode, SettingValue } from '../doc/types.js';
import { plinthOf } from '../stages/blocks/relief.js';
import { ancestry, near, walk } from '../doc/tree.js';
import { containsPoint } from '../grammar/polygon.js';
import { declaredAs, effective, isSeveral, isRange, levelOf } from '../levels/decide.js';
import { makerOf, derive, nodes, Refusal, type Decided, type DerivationNode } from '../levels/derive.js';
import type { Candidates, Declaration, Declared, Entry, Given } from '../levels/types.js';
import type { LevelPiece, Part } from '../levels/parts.js';
import type { BlockPart, JunctionPart, SidePart, StreetPart } from '../naming/streetParts.js';
import type { DeclaredOn } from '../pipeline/declaredIn.js';
import { pieceUnder } from '../pipeline/edit.js';
import { describe } from '../stages/buildings/describe.js';
import { LEFT_OUT, leftOut, NO_ROW, PARAMETER } from '../stages/declared.js';
import { STAGES } from '../stages/index.js';
import { givenOn, layLot, RULED, without } from '../stages/layout/stage.js';
import { SHARED_PARTS } from '../levels/layout.js';
import { LINKED } from '../levels/links.js';
import { heightNeeds, HEIGHT_PARTS } from '../levels/stories.js';
import { optionsAt, storyOptions } from '../stages/options.js';
import { BY_STREET, curbsideCandidates, DISTRICTS, onSide, POWER_SIDE } from '../stages/furniture/rules.js';
import { answersOn, blockOf, districtIdOf, furnitureOf, sideKey, type BlockSide } from '../stages/furniture/sides.js';
import { piecesOn, roadsOf, routeOf, STREET_KINDS, streetGiven, stripsOf } from '../stages/streets/declared.js';
import { blocksOf } from '../stages/streets/links.js';
import { STREET_DECISIONS } from '../stages/streets/section.js';
import { junctionCandidates, meetingOf } from '../stages/streets/junction.js';
import { junctionGiven, OWN } from '../stages/streets/pieces.js';
import { leftOn, streetOptions } from '../stages/streets/settle.js';
import { isShared, isStreets, LEVEL_ORDER, levelOfKind, settable, settableOn, settingNamed, STREET_LEVELS } from '../stages/values.js';

/** Where a declaration was made: a piece (by id), or null for the whole city. */
export interface From { id: string | null; by: 'user' | 'rule'; /** a piece inside that building */ piece?: string }

export interface Row {
  entry: Entry & { default?: SettingValue };
  /** what holds on this piece: its answer, else the limit or default that would */
  value?: Declared;
  /** drawn by the generator; undeclared (the rule's default holds); declared here; or from above */
  source: 'drawn' | 'undeclared' | 'here' | 'above';
  /** the declaration that holds, when it's from above */
  from?: From;
  /** what the user declared on this very piece */
  mine?: Declared;
  /** what's declared above it, which only an override may go against */
  limit?: { value: Declared; from: From };
  /** a user's declaration that doesn't hold here */
  gaveWay?: { value: Declared; from: From };
  /** what it could be on this very piece */
  options?: Candidates;
  /** what it could be if what's declared above on decisions linked to it gave way, which only an override may ask */
  wider?: Candidates;
  /** those declared that hold it back: a height, for its stories */
  linked?: { name: string; value: Declared; from: From }[];
  /** it wasn't chosen: it's what the others in its sum left */
  left?: true;
  /** it's settled above, and this piece can't hold one of its own: it's changed on one above (`holderOf`) */
  there?: true;
}

/** Whether what's declared below keeps within what's declared above. */
export function within(above: Declared, below: Declared): boolean {
  if (Array.isArray(above)) return (Array.isArray(below) ? below : [below]).every(v => (above as unknown[]).includes(v));
  if (isRange(above)) {
    const [lo, hi] = isRange(below) ? [below.min, below.max] : typeof below === 'number' ? [below, below] : [-Infinity, Infinity];
    return lo >= above.min - 1e-9 && hi <= above.max + 1e-9;
  }
  if (Array.isArray(below)) return below.length > 0 && below.every(v => v === above);
  if (isRange(below)) return below.min === above && below.max === above;
  return below === above;
}

/** A lot's or a building's derivation, from its stored decisions (`whole`: with a building's walls and
 *  windows, which decide nothing and take most of the time); null if it has none (or an edit
 *  that isn't generated yet makes it refuse). */
export function derivationOf(doc: CityDoc, path: RegionNode[], declared: DeclaredOn, whole = true): DerivationNode | null {
  const n = path.at(-1)!, lot = path.at(-2);
  try {
    if (n.kind === 'lot') return n.data?.layout ? layLot(n, givenOn(declared, n), 0, n.data.layout)?.tree ?? null : null;
    const d = n.kind === 'building' && lot ? describe(n, lot, declared) : null;
    if (!d) return null;
    const plinth = plinthOf(n.geometry.footprint, path.at(-3)?.data?.relief);
    return derive('building', { footprint: [], context: { sides: [], entrances: [] }, shape: d.shape, height: Number(n.attrs.height), plinth, given: d.given, decisions: d.decisions, draw: whole }).tree;
  } catch (e) {
    if (e instanceof Refusal) return null;
    throw e;
  }
}

const levelRank = (key: string) => (LEVEL_ORDER as readonly string[]).indexOf(levelOf(key));

/** The piece on the way down a declaration was made on (null: the city): what a lot's use gives it, on the lot (`declared.ts`). */
const madeAt = (path: RegionNode[], { depth }: Declaration): string | null =>
  (depth ? (depth < 0 ? path.find(n => n.data?.given) : path[Math.min(depth, path.length) - 1])?.id ?? null : null);

/** One decision on a piece, from the chain of what's declared on the way down to it. */
export function rowOf(entry: Row['entry'], path: RegionNode[], chain: Declaration[], made?: Pick<Decided, 'value' | 'candidates' | 'left'>, gone: { id: string; value: Declared }[] = [],
  /** where a piece that isn't a region is, and its declarations come from */ at?: { depth: number; whence(d: Declaration): From }): Row {
  chain = chain.filter(d => !d.piece);
  const depth = at?.depth ?? path.length, whence = at?.whence ?? ((d: Declaration): From => ({ id: madeAt(path, d), by: d.by }));
  const above = effective(chain.filter(d => (d.depth ?? 0) < depth)), own = chain.filter(d => d.depth === depth), itself = path.at(-1)?.id;
  const mine = own.find(d => d.by === 'user'), ruled = own.findLast(d => d.by === 'rule'), limit = above.at(-1);
  // (a row's, on a lot built without it, was no edit's)
  const lost = gone.map(g => (g.id === LEFT_OUT ? chain.findLast(d => d.by === 'rule') : chain.find(d => d.id === g.id))).find(Boolean);
  const inForce = effective(chain.filter(d => d !== lost)), user = inForce.find(d => d.by === 'user');
  const missed = lost ?? (user ? undefined : chain.findLast(d => d.by === 'user'));
  const row: Row = { entry, source: 'drawn' };
  if (mine) row.mine = mine.value;
  // (what its own use gives it holds nothing back: it's the lot's)
  if (limit && !(limit.depth! < 0 && whence(limit).id === itself)) row.limit = { value: limit.value, from: whence(limit) };
  if (missed) row.gaveWay = { value: missed.value, from: whence(missed) };
  // (a row's, on a lot built without it)
  if (lost?.by === 'rule') row.gaveWay = { value: gone.find(g => g.id === LEFT_OUT)!.value, from: whence(lost) };
  if (made) row.options = made.candidates;
  const answer = made ? made.value : ruled?.value;
  if (answer !== undefined) {
    row.value = answer;
    // an answer declared (not a limit it was drawn within) came from there
    const d = inForce.findLast(x => x !== ruled && !isSeveral(x.value) && x.value === answer);
    if (d && !(d.depth! < 0 && whence(d).id === itself)) { row.source = d === mine ? 'here' : 'above'; if (d !== mine) row.from = whence(d); }
    // (to the centimeter: it's whatever the lot's own size leaves)
    else if (made?.left) { row.left = true; row.value = Math.round(Number(answer) * 100) / 100; }
  } else if (mine && mine !== lost) { row.value = mine.value; row.source = 'here'; }
  else if (limit && limit !== lost) { row.value = limit.value; row.source = 'above'; row.from = whence(limit); }
  else { row.source = 'undeclared'; if (entry.default !== undefined) row.value = entry.default; }
  return row;
}

/** The names whose values differ between two states of a city's edits. */
export function namesChanged(a: Pick<CityDoc, 'overrides' | 'parameters'>, b: Pick<CityDoc, 'overrides' | 'parameters'>): string[] {
  const out = new Set<string>(), differ = (x: Record<string, unknown> = {}, y: Record<string, unknown> = {}) => { for (const k of [...Object.keys(x), ...Object.keys(y)]) if (JSON.stringify(x[k]) !== JSON.stringify(y[k])) out.add(k); };
  differ(a.parameters, b.parameters);
  const was = new Map(a.overrides.map(o => [o.id, o])), now = new Map(b.overrides.map(o => [o.id, o]));
  for (const id of new Set([...was.keys(), ...now.keys()])) differ(was.get(id)?.settings, now.get(id)?.settings);
  return [...out];
}
/** A row whose value was just declared, while the city is still as it was before: it shows what was declared, and can't tell yet
 *  whether it fits. */
export function awaiting(row: Row): Row {
  const { gaveWay, ...rest } = row, above = [gaveWay, row.limit].find(x => x?.from.by === 'user'), set = row.mine ?? above?.value;
  if (set === undefined || isSeveral(set)) return rest;
  return { ...rest, value: set, source: row.mine !== undefined ? 'here' : 'above', ...(row.mine === undefined ? { from: above!.from } : {}) };
}

export interface Sheet { /** what this piece is and how it's divided */ here: Row[]; /** used further down */ inside: Row[]; /** a building's derivation, decisions only */ tree?: DerivationNode }

/** Every decision made on a piece, and every one it may declare for what's inside it. The site's are the
 *  parameters: they hold for the whole city. */
export function sheetOf(doc: CityDoc, node: RegionNode, declared: DeclaredOn): Sheet {
  const path = ancestry(doc.tree, node.id), site = node.kind === 'site';
  if (site) {
    const seen = new Set<string>(), inside: Row[] = [];
    for (const stage of STAGES) for (const f of [...stage.settings, ...(stage.decisions ?? [])]) {
      if (seen.has(f.key) || f.display) continue;
      seen.add(f.key);
      const mine = doc.parameters[f.key], fallback = (f as Row['entry']).default;
      inside.push({ entry: f, source: mine !== undefined ? 'here' : 'undeclared', ...(mine !== undefined ? { mine, value: mine } : fallback !== undefined ? { value: fallback } : {}) });
    }
    return { here: [], inside };
  }
  const level = levelOfKind(node.kind);
  if (level === 'street') return streetSheet(doc, node, path, declared);
  const given: Given = declared(node);
  const tree = node.kind === 'lot' || node.kind === 'building' ? derivationOf(doc, path, declared, false) : null;
  const made = new Map<string, Decided>();
  if (tree) for (const n of nodes(tree)) for (const d of n.decided) if (!made.has(d.name)) made.set(d.name, d);
  // what it drew for the streets through it
  const streets = node.data?.furniture?.decisions ?? {};
  for (const [name, value] of Object.entries(streets)) made.set(name, { name, value, candidates: curbsideCandidates(String(path.find(p => p.kind === 'district')?.attrs['district.type']), name) } as Decided);
  // A building's stories are held on its lot, with the height they add up to.
  const linkedOn = node.kind === 'lot' && tree ? storiesOn(doc, node, path, declared, made, given) : undefined;
  const standsOn = node.kind === 'lot' && tree ? footprintOn(node, path, given) : undefined;
  const here: Row[] = [], inside: Row[] = [], seen = new Set<string>();
  for (const { field } of settable(STAGES, node.kind)) {
    if (seen.has(field.key)) continue;
    seen.add(field.key);
    const g = given[field.key], chain = Array.isArray(g) ? g : [];
    const row = rowOf(field, path, chain, made.get(field.key), (node.data?.gaveWay ?? []).filter(x => x.name === field.key));
    linkedOn?.(row);
    standsOn?.(row);
    if (!row.options) { const o = optionsAt(path, field.key); if (o) row.options = o; }
    // its own level's, those a structure's derivation made, and a block's row
    const own = tree ? made.has(field.key) : field.key in streets || levelOf(field.key) === level || (node.data?.row !== undefined && field.key in node.data.row);
    (own ? here : inside).push(row);
  }
  // a structure's in the order they were made
  if (tree) { const order = [...made.keys()]; here.sort((a, b) => order.indexOf(a.entry.key) - order.indexOf(b.entry.key)); }
  else inside.sort((a, b) => (levelRank(a.entry.key) + 99) % 99 - (levelRank(b.entry.key) + 99) % 99);
  return { here, inside, ...(tree && node.kind === 'building' ? { tree } : {}) };
}

/** Adds what a lot's first main building made of its stories to what its layout did, and tells what each of them, and
 *  the height, could be: with all that's declared of the others, and with only what's declared on the lot. */
function storiesOn(doc: CityDoc, lot: RegionNode, path: RegionNode[], declared: DeclaredOn, made: Map<string, Decided>, given: Given): ((row: Row) => void) | undefined {
  const b = lot.children.find(c => c.data?.building && c.attrs.role === 'main'), tree = b && derivationOf(doc, [...path, b], declared, false);
  if (!tree) return undefined;
  for (const n of nodes(tree)) for (const d of n.decided) if (HEIGHT_PARTS.includes(d.name) && !made.has(d.name)) made.set(d.name, d);
  const zone = String(path.at(-2)?.attrs['block.zone'] ?? ''), depth = path.length;
  // (what a rule declared still holds the rest back, though it gave way to a user's here)
  const gone = (lot.data?.gaveWay ?? []).filter(g => g.id !== RULED);
  const under = without(given, gone), linked = [...HEIGHT_PARTS, 'layout.height'];
  const chain = (g: Given, name: string) => { const ds = g[name]; return Array.isArray(ds) ? ds : []; };
  const own: Given = Object.fromEntries(linked.map(name => [name, chain(under, name).filter(d => d.depth === depth)]));
  return row => {
    const name = row.entry.key;
    if (!linked.includes(name)) return;
    if (name !== 'layout.height') {
      const of = (g: Given) => storyOptions(name, zone, n => declaredAs(n.startsWith('building.') ? g[n] ?? [] : chain(g, n)));
      row.options = of(under);
      const wider = of(own);
      if (row.options && wider && size(wider) > size(row.options)) row.wider = wider;
    } else if (row.options && !('values' in row.options)) {
      const least = heightNeeds(zone, n => declaredAs(own[n]))?.least ?? 0, min = Math.max(4, Math.ceil(least * 2) / 2);
      if (min < row.options.min) row.wider = { ...row.options, min };
    }
    // a height holds the stories in it back, and stories the height they add up to
    row.linked = (name === 'layout.height' ? HEIGHT_PARTS : ['layout.height']).flatMap(n => {
      const d = effective(chain(under, n)).at(-1);
      return d ? [{ name: n, value: d.value, from: { id: madeAt(path, d), by: d.by } }] : [];
    });
    if (!row.linked.length) delete row.linked;
  };
}

/** Tells what holds back where a lot's building stands and how large it is: what's declared above the lot on decisions linked
 *  to each, and what it could be if those gave way (from laying the lot out without them). */
function footprintOn(lot: RegionNode, path: RegionNode[], given: Given): ((row: Row) => void) | undefined {
  const depth = path.length, under = without(given, (lot.data?.gaveWay ?? []).filter(g => g.id !== RULED));
  const above = SHARED_PARTS.flatMap(name => { const ds = under[name], d = Array.isArray(ds) ? effective(ds.filter(x => (x.depth ?? 0) < depth)).at(-1) : undefined; return d ? [{ name, d }] : []; });
  if (!above.length) return undefined;
  const own: Given = Object.fromEntries(Object.entries(under).flatMap(([name, ds]) => {
    if (!SHARED_PARTS.includes(name) || !Array.isArray(ds)) return [[name, ds]];
    const mine = ds.filter(x => x.depth === depth);
    return mine.length ? [[name, mine]] : [];
  }));
  const free = new Map<string, Candidates>();
  try { for (const n of nodes(layLot(lot, own, 0, lot.data!.layout)!.tree)) for (const d of n.decided) free.set(d.name, d.candidates); } catch (e) { if (!(e instanceof Refusal)) throw e; }
  return row => {
    const name = row.entry.key, wider = free.get(name);
    if (!SHARED_PARTS.includes(name) || !row.options || !wider || size(wider) <= size(row.options) + 1e-6) return;
    const held = above.filter(x => LINKED[name].includes(x.name));
    if (!held.length) return;
    row.wider = wider;
    row.linked = held.map(({ name: n, d }) => ({ name: n, value: d.value, from: { id: madeAt(path, d), by: d.by } }));
  };
}
const size = (c: Candidates) => ('values' in c ? c.values.length : c.max - c.min);

/** Where a declaration on a street was made: the piece its edit is on, or the piece on the way down at its depth. */
function madeOn(doc: CityDoc, path: RegionNode[], d: Declaration): string | null {
  const o = d.by === 'user' ? doc.overrides.find(x => x.id === d.id) : undefined;
  return (o && pieceUnder(doc.tree, o)?.id) ?? madeAt(path, d);
}

/** A street's piece: what the roads it's made of settled, from what's declared on it and above it, and on the whole
 *  street for what its pieces share. */
function streetSheet(doc: CityDoc, node: RegionNode, path: RegionNode[], declared: DeclaredOn): Sheet {
  const { byRoad, byRoute } = stripsOf(doc.tree), roads = new Set(roadsOf(node)), beside = [...new Set([node, ...[...roads].flatMap(r => piecesOn(byRoad, r))])];
  const given = streetGiven([node], beside, byRoute.get(routeOf(node)) ?? [node], declared, path.length, [...STREET_LEVELS]);
  // one set on the other half of a street along a district's border isn't this one's
  for (const [name, ds] of Object.entries(given)) if (!isShared(name) && Array.isArray(ds)) given[name] = ds.map(d => (d.depth === path.length && madeOn(doc, path, d) !== node.id ? { ...d, depth: path.length - 0.5 } : d));
  const at = { depth: path.length, whence: (d: Declaration): From => ({ id: madeOn(doc, path, d), by: d.by }) };
  const { net } = blocksOf(doc.tree), ss = [...new Set([...roads].flatMap(r => net.roads.get(r)?.s ?? []))], [s] = ss;
  // what's declared of it all, less what gave way; and what's declared on this very piece
  const gone = ss.flatMap(x => x.gaveWay ?? []), chains = new Map(Object.entries(given).map(([name, ds]) => [name, Array.isArray(ds) ? ds.filter(d => !gone.some(g => g.name === name && g.id === d.id)) : []]));
  const says = (name: string) => declaredAs(chains.get(name)), own = (name: string) => declaredAs((chains.get(name) ?? []).filter(d => d.depth === path.length));
  const left = ss.length === 1 ? leftOn(s, s.decisions) : null;
  const here: Row[] = [], inside: Row[] = [];
  for (const { field } of settable(STAGES, node.kind)) {
    if (levelOf(field.key) === 'curbside') { inside.push(alongRow(doc, node, path, field, given[field.key], at)); continue; }
    // (where its roads differ, there's no one answer)
    const g = given[field.key], value = ss.every(x => x.decisions[field.key] === s.decisions[field.key]) ? s?.decisions[field.key] : undefined;
    const isLeft = left?.name === field.key, made = isLeft ? left.value : value;
    const row = rowOf(field, path, Array.isArray(g) ? g : [], made === undefined ? undefined : { value: made, candidates: streetOptions(s!, s!.decisions, says, field.key), ...(isLeft ? { left: true as const } : {}) }, gone.filter(x => x.name === field.key), at);
    if (row.options && levelOf(field.key) === 'street') {
      const wider = streetOptions(s!, s!.decisions, own, field.key), above = STREET_DECISIONS.flatMap(({ key }) => { const d = key === field.key ? undefined : effective((chains.get(key) ?? []).filter(x => (x.depth ?? 0) < path.length)).at(-1); return d ? [{ name: key, value: d.value, from: at.whence(d) }] : []; });
      if (above.length && size(wider) > size(row.options) + 1e-6) { row.wider = wider; row.linked = above; }
    }
    (s?.decisions[field.key] === undefined && !isLeft ? inside : here).push(row);
  }
  return { here, inside };
}

/** What a street has of its district's (or its own) for its block sides. */
function alongRow(doc: CityDoc, node: RegionNode, path: RegionNode[], field: Entry, given: Given[string] | undefined, at: { depth: number; whence(d: Declaration): From }): Row {
  const f = node.data?.furniture, chain = Array.isArray(given) ? given : [], type = String(path.find(p => p.kind === 'district')?.attrs['district.type']);
  const candidates = curbsideCandidates(type, field.key), side = f?.decisions?.[field.key];
  const made = path.some(p => p.kind === 'district' && p.data?.furniture);
  if (field.key === POWER_SIDE) return rowOf(field, path, chain, side === undefined ? undefined : { value: side, candidates }, [], at);
  const settled = underDistrict(path, field.key, chain), row = { ...rowOf(field, path, settled, undefined, [], at), options: candidates };
  // a street's own, where nothing above it says
  return BY_STREET.includes(field.key) && made && row.value === undefined ? { ...row, value: side ?? false, source: 'drawn' } : row;
}
/** What's declared on the way down, with what the district drew in its place, and the sub-district. */
function underDistrict(path: RegionNode[], name: string, chain: Declaration[]): Declaration[] {
  path.forEach((p, i) => {
    const value = STREET_KINDS.has(p.kind) ? undefined : p.data?.furniture?.decisions?.[name], depth = i + 1;
    if (value !== undefined) chain = [...chain.filter(d => (d.depth ?? 0) <= depth), { value, by: 'rule', depth }, ...chain.filter(d => (d.depth ?? 0) > depth)];
  });
  return chain;
}

/** What stands along a block side, or along a whole block (its `sides`): from its street, its district, or its own. */
function alongSheet(doc: CityDoc, node: RegionNode, path: string, sides: BlockSide[], declared: DeclaredOn): Row[] {
  const f = furnitureOf(doc.tree), [b] = sides;
  if (!f || !b) return [];
  const { byRoad, byRoute } = stripsOf(doc.tree), way = ancestry(doc.tree, b.on.id), home = b.road.home, whole = path === blockOf(b.path);
  const given = streetGiven([b.on], piecesOn(byRoad, b.road.id), byRoute.get(routeOf(node)) ?? [node], declared, way.length, ['curbside']);
  const type = String(way.find(p => p.id === districtIdOf(b.on.id))?.attrs['district.type']);
  // a median takes only trees
  return DISTRICTS.filter(name => sides.some(s => s.side !== 'median') || name.startsWith('curbside.tree')).map(name => {
    // its own, and for a side its block's
    const its = declared(home)[name], own = (at: string, deep: number) => (Array.isArray(its) ? its.filter(d => d.piece === at) : []).slice(-1).map((d): Declaration => ({ ...d, piece: undefined, depth: way.length + deep }));
    const g = given[name], held = underDistrict(way, name, Array.isArray(g) ? g : []);
    // whether it has trees or benches is its street's, where its district doesn't say
    const street: Declaration[] = BY_STREET.includes(name) && !held.length ? [{ value: f.routes[routeOf(node)]?.[name] ?? false, by: 'rule', depth: way.length }] : [];
    const chain = [...held, ...street, ...own(blockOf(b.path), 1), ...(whole ? [] : own(path, 2))], field = settingNamed(STAGES, name)!.field;
    // a block's sides may differ: then none of them is the block's
    const answers = sides.filter(s => s.side !== 'median' || sides.length === 1).map(s => answersOn(f, s)[name]), value = answers.every(v => v === answers[0]) ? answers[0] : undefined;
    const gone = sides.flatMap(s => f.gaveWay[sideKey(s.road, s.path)] ?? []).filter(x => x.name === name);
    const whence = (d: Declaration): From => (d.depth! > way.length ? { id: home.id, by: d.by, piece: blockOf(b.path) } : { id: madeOn(doc, way, d), by: d.by });
    return rowOf(field, way, chain, value === undefined ? undefined : { value, candidates: onSide(type, name, b.strip) }, gone, { depth: way.length + (whole ? 1 : 2), whence });
  });
}

/** What was settled where streets meet: from any of them, or its own. */
function junctionSheet(doc: CityDoc, { piece }: JunctionPart, declared: DeclaredOn): Row[] {
  const { byRoad } = stripsOf(doc.tree), { junction } = piece;
  const along = (id: string) => { const on = piecesOn(byRoad, id); return streetGiven(on, on, [], declared, 99, ['junction']); };
  const given = junctionGiven(piece, along, declared), answers = blocksOf(doc.tree).answers.get(junction.id) ?? {};
  // (they come from several ways down, so each is found by its edit)
  const whence = (d: Declaration): From => ({ id: madeOn(doc, [], d), by: d.by });
  return Object.keys(answers).map(name => rowOf(settingNamed(STAGES, name)!.field, [], given[name] ?? [], { value: answers[name], candidates: junctionCandidates(meetingOf(junction), name) }, [], { depth: OWN, whence }));
}

/** The decisions on a piece inside a street. */
export function insideStreet(doc: CityDoc, node: RegionNode, p: StreetPart, declared: DeclaredOn): Row[] {
  if ('piece' in p) return junctionSheet(doc, p as JunctionPart, declared);
  return alongSheet(doc, node, p.path, 'sides' in p ? (p as BlockPart).sides.map(s => s.side) : [(p as SidePart).side], declared);
}

export interface SetAbove { from: From; rows: Row[] }

/** Everything set above a piece, by where, nearest first: `listed`, what it may set otherwise itself, then whatever
 *  else each piece on the way down to it holds. `taken`: names shown on the piece itself. `streets`: with what's
 *  only for streets, which says nothing about a lot. `at`: the piece itself, which may be a lot left out of its block's row. */
export function allAbove(doc: CityDoc, above: RegionNode[], declared: DeclaredOn, { listed, taken, streets, at }: { listed: SetAbove[]; taken: Iterable<string>; streets: boolean; at?: RegionNode }): SetAbove[] {
  const out = listed.map(g => ({ ...g, rows: [...g.rows] })), seen = new Set([...taken, ...listed.flatMap(g => g.rows.map(r => r.entry.key))]);
  const apart = [...above, at].some(leftOut);
  for (const n of [...above].reverse()) {
    const id = n.kind === 'site' ? null : n.id, row = apart ? n.data?.row : undefined, sheet = sheetOf(doc, n, declared);
    for (const r of [...sheet.here, ...sheet.inside]) {
      const key = r.entry.key;
      if (r.value === undefined || !(r.mine !== undefined || r.source === 'drawn' || r.source === 'here') || seen.has(key) || (!streets && isStreets(key))) continue;
      const from: From = { id, by: r.mine !== undefined ? 'user' : 'rule' };
      // (the row's answers don't hold there, and it says so once)
      if (row && r.mine === undefined && key in row) { if (key in NO_ROW) { seen.add(key); put(out, from, { entry: r.entry, value: NO_ROW[key], gaveWay: { value: r.value, from } }); } continue; }
      seen.add(key);
      put(out, from, { entry: r.entry, value: r.value });
    }
  }
  const depth = (f: From) => (f.id === null ? 0 : f.id.split('/').length) + (f.piece ? 0.5 + f.piece.split('/').length / 100 : 0);
  return out.sort((a, b) => depth(b.from) - depth(a.from));
}
function put(out: SetAbove[], from: From, { entry, value, gaveWay }: Pick<Row, 'entry' | 'value' | 'gaveWay'>) {
  const row: Row = { entry, value, source: 'above', from, there: true, ...(gaveWay ? { gaveWay } : {}) }, at = out.find(g => g.from.id === from.id && g.from.piece === from.piece);
  if (at) at.rows.push(row); else out.push({ from, rows: [row] });
}

/** The nearest piece above that may hold a value of its own for one this piece can't, no higher than where it's set. */
export function holderOf(above: RegionNode[], row: Row): RegionNode | undefined {
  const n = [...above].reverse().find(x => x.kind === 'site' || settableOn(row.entry, x.kind)), from = row.from;
  return n && from && (from.id === null || n.id === from.id || n.id.startsWith(`${from.id}/`)) ? n : undefined;
}
/** Where a piece's value would come from without its own: a change may be made there instead, for everything it
 *  holds for. None for a limit, which the change would only narrow. */
export function setWhere(row: Row): From | undefined {
  const above = row.mine !== undefined ? row.limit : row.source === 'above' && row.from && row.value !== undefined ? { value: row.value, from: row.from } : undefined;
  return above && !isSeveral(above.value) ? above.from : undefined;
}

/** Whether a value could be held, as far as the options tell. */
export function possible(options: Candidates | undefined, v: Declared): boolean {
  if (!options || isSeveral(v)) return true;
  if ('values' in options) return options.values.some(x => x.value === v);
  return typeof v === 'number' && v >= options.min - 1e-9 && v <= options.max + 1e-9;
}

/** What the levels round a piece inside a building made, but for what it reads itself (`partSheet`). */
export function aboveInside(building: string, way: Pick<Part, 'path' | 'node'>[], sheet: Sheet, listed: SetAbove[], taken: Iterable<string>): SetAbove[] {
  const out = listed.map(g => ({ ...g, rows: [...g.rows] })), seen = new Set([...taken, ...listed.flatMap(g => g.rows.map(r => r.entry.key))]);
  const rows = new Map([...sheet.here, ...sheet.inside].map(r => [r.entry.key, r]));
  for (let n = way.at(-1)?.node.parent; n; n = n.parent) {
    // a level that isn't a part of its own holds its values on the part it's in, or the building
    let p: DerivationNode | null = n, piece: string | undefined;
    while (p && !piece) { const at: DerivationNode = p; piece = way.find(w => w.node === at)?.path || undefined; p = at.parent; }
    for (const d of n.decided) {
      const r = rows.get(d.name);
      if (!r || seen.has(d.name)) continue;
      seen.add(d.name);
      put(out, r.source === 'above' && r.from ? r.from : { id: building, by: r.mine !== undefined ? 'user' : 'rule', ...(piece ? { piece } : {}) }, { entry: r.entry, value: d.value });
    }
  }
  return out;
}

export interface Placed { /** set on this very piece, drawn or declared */ here: Row[]; /** set above it, by where */ above: { from: From; rows: Row[] }[]; /** not set: a default holds, or it's drawn further down */ rest: Row[] }

/** Rows by where their values are set. */
export function placed(rows: Row[]): Placed {
  const out: Placed = { here: [], above: [], rest: [] };
  for (const r of rows) {
    if (r.mine !== undefined) out.here.push(r);
    else if (r.source === 'above' && r.from) {
      const { id, piece } = r.from, at = out.above.find(a => a.from.id === id && a.from.piece === piece);
      if (at) at.rows.push(r); else out.above.push({ from: r.from, rows: [r] });
    } else (r.source === 'drawn' ? out.here : out.rest).push(r);
  }
  return out;
}

/** What's set at each level of a building, by the level's key: what it made, unless that came from above
 *  it, and what the user declared on it. A level that isn't a part of its own holds its values on the building. */
export function rowsByLevel(building: string, root: LevelPiece, sheet: Sheet, given: Given): Map<string, Row[]> {
  const out = new Map<string, Row[]>(), rows = new Map([...sheet.here, ...sheet.inside].map(r => [r.entry.key, r])), left = new Set(rows.keys());
  const pieces = new Set(Object.values(given).flatMap(ds => (Array.isArray(ds) ? ds.flatMap(d => d.piece ?? []) : [])));
  const visit = (p: LevelPiece) => {
    let mine: Row[] = [];
    if (p.path === '') {
      // (one made by several pieces of a level is shown on the first)
      for (const d of p.node.decided) { const r = rows.get(d.name); if (r && r.source !== 'above' && left.delete(d.name)) mine.push(r); }
    } else if (p.part && (p.node.decided.length || pieces.has(p.path))) {
      const made = new Set(p.node.decided.map(d => d.name));
      mine = partSheet(building, p, given, sheet).filter(r => r.mine !== undefined || (made.has(r.entry.key) && r.source !== 'above'));
    }
    if (mine.length) out.set(p.key, mine);
    p.children.forEach(visit);
  };
  visit(root);
  // declared on the building, used by a part of it (or by nothing it has)
  const held = [...left].map(k => rows.get(k)!).filter(r => r.mine !== undefined);
  if (held.length) out.set(root.key, [...(out.get(root.key) ?? []), ...held]);
  return out;
}

/** The decisions a piece inside a building may hold for itself: those it made, and those it and what's
 *  inside it read from above (a wall's color, a window's style). */
export function partSheet(building: string, part: Pick<Part, 'path' | 'node'>, given: Given, /** the building's own */ sheet?: Sheet): Row[] {
  const outer = new Map(sheet && [...sheet.here, ...sheet.inside].map(r => [r.entry.key, r]));
  // a bay is a stretch of its wall
  const reads = new Set([...nodes(part.node)].map(n => (n.rule.endsWith('-bay') ? 'wall' : n.rule))), made = new Map(part.node.decided.map(d => [d.name, d]));
  return settable(STAGES, 'building').map(x => x.field).filter((f, i, all) => all.findIndex(g => g.key === f.key) === i).flatMap((entry): Row[] => {
    let from: DerivationNode | null = part.node;
    while (from && !(entry.key in from.attrs)) from = from.parent;
    const d = made.get(entry.key);
    const ds = given[entry.key], set = (Array.isArray(ds) ? ds : []).filter(x => x.piece);
    if (!d && (!from || !(reads.has(levelOf(entry.key)) || set.some(x => x.piece === part.path)))) return [];
    const mine = set.find(x => x.piece === part.path), over = set.filter(x => part.path.startsWith(`${x.piece}/`)).sort((a, b) => a.piece!.length - b.piece!.length).at(-1);
    // what it would have without its own
    let up: DerivationNode | null = mine ? part.node.parent : from;
    while (up && !(entry.key in up.attrs)) up = up.parent;
    const value = d ? d.value : from!.attrs[entry.key] as Declared, above: From = { id: building, by: over ? 'user' : 'rule', ...(over ? { piece: over.piece } : {}) };
    // made here, unless it was declared on the building or above it
    const o = d && !over ? outer.get(entry.key) : undefined, held = o?.source === 'here' ? { value: o.value!, from: above } : o?.source === 'above' ? { value: o.value!, from: o.from! } : undefined;
    if (held && !mine) return [{ entry, value, source: 'above', from: held.from, limit: held, options: d!.candidates }];
    // settled for several pieces at once, by one they're all in (wings' stories, and their roofs, which must be alike)
    if (d?.above && !mine && !over && makerOf(part.node, entry.key)) return [{ entry, value, source: 'above', from: above, limit: { value: d.value, from: above }, options: d.candidates, ...('values' in d.candidates && d.candidates.values.length < 2 ? { there: true as const } : {}) }];
    const limit = held ? held : d && !over ? undefined : up ? { value: up.attrs[entry.key] as Declared, from: above } : undefined;
    return [{ entry, value, source: mine ? 'here' : limit ? 'above' : 'drawn', ...(mine ? { mine: mine.value } : limit ? { from: above } : {}), ...(limit ? { limit } : {}), ...(d ? { options: d.candidates } : {}) }];
  });
}

/** The pieces where a declaration doesn't hold: those that noted it, and a city's pieces whose answer
 *  goes against it. `id`: the edit it came from (`parameters:<name>` for the city's). */
export function exceptions(node: RegionNode, name: string, id: string, declared: DeclaredOn): string[] {
  const out: string[] = [];
  walk(node, n => {
    if (n.data?.gaveWay?.some(g => g.id === id && g.name === name)) { out.push(n.id); return; }
    if (n.attrs[name] === undefined && n.data?.row?.[name] === undefined) return;
    const ds = declared(n)[name];
    if (Array.isArray(ds) && ds.findLast(d => d.by === 'user')?.id === id && !effective(ds).some(d => d.id === id)) out.push(n.id);
  });
  return out;
}

const editRank = (o: Override) => rankOf(o.kind) + (o.piece ? 0.5 + o.piece.split('/').length / 100 : 0);
/** (a street is below a sub-district: it's divided from one, beside the blocks) */
const rankOf = (kind: string): number => { const level = levelOfKind(kind) ?? ''; return level === 'street' ? rankOf('subdistrict') + 0.5 : (LEVEL_ORDER as readonly string[]).indexOf(level); };

/** The user's own values further down that a new value on a piece (null: the city) would put in conflict:
 *  they agreed with what held above them, and wouldn't now. Those already in conflict were deliberate. */
export function newlyConflicting(doc: CityDoc, node: RegionNode | null, name: string, value: Declared, piece?: string): Override[] {
  const top = node && node.kind !== 'site' ? node : null;
  const field = settingNamed(STAGES, name)?.field;
  if (!field || (top && !settableOn(field, top.kind))) return [];
  const rank = top ? rankOf(top.kind) + (piece ? 0.5 + piece.split('/').length / 100 : 0) : 0;
  // (what a street's pieces share reaches all of them, and the rest what's along the roads it's made of)
  const along = !top ? [] : !STREET_KINDS.has(top.kind) || piece ? [top] : reach(doc, top, name);
  const holders = doc.overrides.filter(o => o.settings[name] !== undefined).sort((a, b) => editRank(a) - editRank(b));
  return holders.filter(o => {
    if (editRank(o) <= rank || (top && !along.some(n => containsPoint(n.geometry.footprint, o.anchor)))) return false;
    if (piece && !o.piece?.startsWith(`${piece}/`)) return false;
    if (within(value, o.settings[name])) return false;
    // what a user declared nearest above it, as things stand
    const over = holders.filter(x => editRank(x) < editRank(o) && (!x.piece || o.piece?.startsWith(`${x.piece}/`)) && covers(doc.tree, x, o)).at(-1);
    const before = over ? over.settings[name] : doc.parameters[name];
    return before === undefined || within(before, o.settings[name]);
  });
}

/** Whether the piece one edit is on holds the spot of another. */
function covers(tree: RegionNode, a: Override, b: Override): boolean {
  let yes = false;
  near(tree, a.anchor, n => { if (!yes && n.stage === a.stage && n.kind === a.kind && containsPoint(n.geometry.footprint, a.anchor)) yes = containsPoint(n.geometry.footprint, b.anchor); });
  return yes;
}

export const editIdOf = (doc: CityDoc, node: RegionNode, name: string): string | undefined =>
  node.kind === 'site' ? (name in doc.parameters ? PARAMETER + name : undefined)
    : STREET_KINDS.has(node.kind) ? onRoute(doc, node, name)?.id
    : doc.overrides.find(o => o.stage === node.stage && o.kind === node.kind && !o.piece && name in o.settings && containsPoint(node.geometry.footprint, o.anchor))?.id;

/** The pieces a value set on a street's piece reaches. */
function reach(doc: CityDoc, node: RegionNode, name: string): RegionNode[] {
  const { byRoad, byRoute } = stripsOf(doc.tree);
  return isShared(name) ? byRoute.get(routeOf(node)) ?? [node] : [...new Set([node, ...roadsOf(node).flatMap(r => piecesOn(byRoad, r))])];
}

/** What a user set on a street's piece: for its name and what its pieces share, the newest on any of them, since it
 *  holds for the whole street. */
export function onRoute(doc: CityDoc, node: RegionNode, name: string, /** one inside it */ piece?: string): Override | undefined {
  const set = doc.overrides.filter(o => name in o.settings && STREET_KINDS.has(o.kind) && o.piece === piece);
  if (!set.length) return undefined;
  const strips = !piece && (name === 'name' || isShared(name)) ? stripsOf(doc.tree).byRoute.get(routeOf(node)) ?? [node] : [node];
  return set.filter(o => strips.some(n => n.kind === o.kind && n.stage === o.stage && containsPoint(n.geometry.footprint, o.anchor)))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}
