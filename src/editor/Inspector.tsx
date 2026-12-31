// The inspector (2026-12-27-decisions-inspector-design.md, "The inspector: raw variables"): the selected
// piece by name, the way down to it, and every variable by its own name, shown and set where it's set: on
// this piece, on each piece above it that holds one for it, or on the levels inside it.

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { ancestry } from '../doc/tree.js';
import type { CityDoc, Point2, RegionNode } from '../doc/types.js';
import { area, containsPoint } from '../grammar/polygon.js';
import { isSeveral, isName, levelOf } from '../levels/decide.js';
import { levelsIn, partsIn, pathLabel, wayTo, type LevelPiece } from '../levels/parts.js';
import type { Declared } from '../levels/types.js';
import { pieceNames, SEP } from '../naming/nameOf.js';
import { declaredIn, type DeclaredOn } from '../pipeline/declaredIn.js';
import type { PartShape } from '../scene/view.js';
import { STAGES } from '../stages/index.js';
import { displayNames } from '../naming/display.js';
import { streetParts, type BlockPart, type Met, type StreetPart, type StreetParts } from '../naming/streetParts.js';
import { furnitureOf, sideKey } from '../stages/furniture/sides.js';
import { blocksOf } from '../stages/streets/links.js';
import { footOn } from '../grammar/line.js';
import { STREET_KINDS } from '../stages/streets/declared.js';
import { aboveInside, allAbove, awaiting, derivationOf, editIdOf, exceptions, holderOf, partSheet, placed, possible, rowsByLevel, setWhere, sheetOf, insideStreet, type From, type Row } from './decisions.js';
import { unknownOn } from './about.js';
import styles from './editor.module.css';
import type { Held } from './history.js';
import { SettingField } from './SettingField.js';
import { rawValue } from './tell.js';
import { renameFor, type CityEditor } from './useCityEditor.js';
import { Variable } from './Variable.js';

const fmtArea = (a: number) => (a >= 20_000 ? `${(a / 1e4).toFixed(a >= 1e6 ? 0 : 1)} ha` : `${Math.round(a).toLocaleString()} m²`);
const KIND: Record<string, string> = { site: 'the whole city', subdistrict: 'sub-district' };

type OnPart = (p: PartShape | null) => void;

export function Inspector({ editor, onPart }: { editor: CityEditor; /** outlines a piece inside the selected building */ onPart: OnPart }) {
  const { doc, selectedId, actions } = editor;
  /** a piece inside another street, to open there */
  const [start, setStart] = useState<{ id: string; path: string } | null>(null);
  const node = useMemo(() => (doc && selectedId ? ancestry(doc.tree, selectedId).at(-1) : undefined), [doc, selectedId]);
  if (!doc || !node) {
    return (
      <aside className={styles.right}>
        <h2 className={styles.heading}>Inspector</h2>
        <p className={styles.muted}>Click a region in the view to inspect it.</p>
        {doc && <button className={styles.small} onClick={() => actions.selectNode(doc.tree.id)}>Inspect the whole city</button>}
      </aside>
    );
  }
  return <Piece key={node.id} doc={doc} node={node} editor={editor} onPart={onPart} start={start?.id === node.id ? start.path : null} onStarted={() => setStart(null)}
    onOther={(id, path) => { setStart({ id, path }); actions.selectNode(id); }} />;
}

/** What a list of variables needs to draw one. `path`: the piece inside a building it's on. */
type Draw = (row: Row, path?: string, /** setting it moves it to another list */ moves?: boolean) => React.ReactNode;

function Piece({ doc, node, editor, onPart, start, onStarted, onOther }: { doc: CityDoc; node: RegionNode; editor: CityEditor; onPart: OnPart; /** the piece inside it to open */ start: string | null; onStarted(): void; onOther(id: string, path: string): void }) {
  const { actions } = editor;
  const { tree, overrides, parameters, name: cityName } = doc;
  const names = useMemo(() => pieceNames(doc), [tree, overrides, cityName]); // eslint-disable-line react-hooks/exhaustive-deps
  const declared = useMemo(() => declaredIn({ tree, overrides, parameters }, STAGES), [tree, overrides, parameters]);
  const sheet = useMemo(() => sheetOf(doc, node, declared), [doc, node, declared]);
  // Inside a building the way down carries on: its floors, walls and windows, from its derivation.
  const [path, setPath] = useState<string | null>(start), [over, setOver] = useState<LevelPiece | null>(null);
  // Inside a street, its blocks with their sides, and its junctions.
  const street = useMemo(() => { const b = STREET_KINDS.has(node.kind) ? blocksOf(tree) : null; return b?.answers.size ? b : null; }, [tree, node]);
  const furniture = useMemo(() => (street ? furnitureOf(tree) : null), [tree, street]);
  const along = useMemo(() => (street ? streetParts(tree, node, displayNames({ ...doc, tree, overrides }).route) : undefined), [street, node, overrides]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (start) onStarted(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const wayIn = along && path ? inStreet(along, node, path) : [], spot = wayIn.at(-1), [overSpot, setOverSpot] = useState<StreetPart | null>(null);
  // The variables with their details showing, kept here since setting one may move it to another list.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  // Those set above that are opened for a change, and those to change where they were set.
  const [editing, setEditing] = useState<ReadonlySet<string>>(new Set()), [wide, setWide] = useState<ReadonlySet<string>>(new Set());
  /** what was declared for each when it was ticked, for unticking */
  const before = useRef(new Map<string, Held>());
  const flip = (set: typeof setOpen, k: string, on?: boolean) => set(x => { const y = new Set(x), add = on ?? !y.has(k); if (add) y.add(k); else y.delete(k); return y; });
  const toggle = (k: string) => flip(setOpen, k);
  // Walls and windows take a while (a tower has thousands), so the levels that decide show first; and they
  // follow the city as generated, so a value just set waits for what it changes.
  const wholeOf = useDeferredValue(node.kind === 'building' ? node : null, null);
  const whole = useMemo(() => (wholeOf ? derivationOf(doc, ancestry(tree, wholeOf.id), declared) : null), [wholeOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const parts = useMemo(() => (whole ? partsIn(whole) : []), [whole]);
  const levels = useMemo(() => { const t = whole ?? sheet.tree; return t ? levelsIn(t) : null; }, [whole, sheet.tree]);
  const set = useMemo(() => (levels ? rowsByLevel(node.id, levels, sheet, declared(node)) : new Map<string, Row[]>()), [levels, sheet, declared, node]);
  const way = path ? wayTo(parts, path) : [], part = way.at(-1)?.path === path ? way.at(-1) : undefined;
  const inside = part && levels ? find(levels, part.path) : undefined;
  const outlined = over ?? part, origin = node.data?.building?.origin;
  // The cell of a district that was clicked: a type set here is that cell's.
  const { pickedAt } = editor, cells = node.data?.cells, cell = useMemo(() => (pickedAt && cells && cells.length > 1 ? cells.find(c => containsPoint(c.footprint, pickedAt))?.footprint[0]?.[0] : undefined), [cells, pickedAt]);
  useEffect(() => {
    const at = overSpot ?? spot;
    onPart(at ? { ground: at.ground } : outlined && origin ? { building: node.id, origin, shape: outlined.node.shape } : cell ? { ground: cell } : null);
    return () => onPart(null);
  }, [onPart, outlined, origin, node.id, overSpot, spot, cell]);
  const unknown = useMemo(() => unknownOn({ tree, parameters, overrides }, node), [tree, parameters, overrides, node]);
  const lists = useMemo(() => {
    const own = spot ? insideStreet(doc, node, spot, declared) : part ? partSheet(node.id, part, declared(node), sheet) : [...sheet.here, ...sheet.inside];
    const p = placed(own), taken = own.map(r => r.entry.key), path = ancestry(tree, spot ? spot.on.id : node.id).slice(0, -1);
    const listed = part ? aboveInside(node.id, way, sheet, p.above, taken) : p.above;
    // round a piece inside a street is the street, and round a part its building, whose own values are among the levels'
    const above = allAbove(doc, spot ? [...path, node] : path, declared, { listed, taken, streets: !!street, at: node });
    // a building's own are on its levels instead
    return { ...p, above, here: sheet.tree && !part ? [] : p.here };
  }, [doc, tree, node, sheet, declared, spot, part, street]); // eslint-disable-line react-hooks/exhaustive-deps
  const steps = part ? way : wayIn, at = part?.path ?? spot?.path;
  const nameField = STAGES.find(s => s.id === node.stage)?.overridable?.[node.kind]?.find(f => f.key === 'name');
  const rename = renameFor(doc, node)?.settings.name as string | undefined;
  const generated = [node.attrs.districtName, node.attrs.regionName, node.attrs.roadName, node.attrs.placeName].find(v => typeof v === 'string') as string | undefined;
  const { low, high } = node.geometry.height;
  const facts = Object.entries(node.attrs).filter(([k]) => !isName(k));

  const place = (f: From) => (f.piece ? pathLabel(f.piece) : f.id === null ? 'the whole city' : f.id === node.id ? `the ${street ? 'street' : KIND[node.kind] ?? node.kind}` : names.of(f.id));
  const go = (f: From) => {
    if (f.id === node.id) setPath(f.piece ?? null);
    else actions.selectNode(f.id ?? tree.id);
  };
  // Set above, a variable opens for a change: on the nearest piece that may hold it, or (ticked) where it was set.
  const above = spot ? [...ancestry(tree, spot.on.id).slice(0, -1), node] : part ? ancestry(tree, node.id) : ancestry(tree, node.id).slice(0, -1);
  const rowAt = (id: string | null, piece: string | undefined, key: string): Row | undefined => {
    const n = id === null ? tree : id === node.id ? node : above.find(a => a.id === id), p = piece ? way.find(w => w.path === piece) : undefined, s0 = piece ? wayIn.find(w => w.path === piece) : undefined;
    if (s0 && n === node) return insideStreet(doc, node, s0, declared).find(r => r.entry.key === key);
    if (!n || (piece && !p)) return undefined;
    const s = n === node ? sheet : sheetOf(doc, n, declared);
    return (p ? partSheet(node.id, p, declared(node), sheet) : [...s.here, ...s.inside]).find(r => r.entry.key === key);
  };
  const settled = (r: Row) => (editor.waiting.has(r.entry.key) ? awaiting(r) : r);
  const draw: Draw = (given, at = '', moves = false) => {
    const row = settled(given), key = row.entry.key, k = `${at}|${key}`, held = row.mine === undefined && row.source === 'above' && !isSeveral(row.value), change = editing.has(k);
    const holder = row.there ? holderOf(above, row) : undefined, may = held && (!row.there || !!holder);
    const shared = { moves, place, open: open.has(k), onToggle: () => toggle(k), onSelect: go };
    if (held && !change) return <Variable key={k} {...shared} row={row} onDeclare={() => {}} {...(may ? { onEdit: () => flip(setEditing, k) } : {})} />;
    // where it goes: the piece itself or the one above that holds it, unless it's to be where it was set
    const near = holder ? { id: holder.kind === 'site' ? null : holder.id, piece: undefined } : { id: node.id, piece: at || undefined };
    const own = holder ? rowAt(near.id, undefined, key) ?? row : row, from = change || own.mine !== undefined ? setWhere(own) : undefined;
    const up = from && (from.id !== near.id || from.piece !== near.piece) ? rowAt(from.id, from.piece, key) : undefined, all = !!up && wide.has(k) && own.mine === undefined;
    const to = all ? from! : near, shown = all ? up! : own, target = to.id === null ? tree : to.id === node.id ? node : above.find(a => a.id === to.id) ?? node;
    const setAll = (on: boolean) => {
      flip(setWide, k, on);
      setEditing(x => new Set(x).add(k));
      if (!on) {
        // taken back to this piece alone: it keeps the value, the rest go back to what they had
        const was = before.current.get(k), now = up?.mine;
        before.current.delete(k);
        if (was && now !== undefined && !(near.piece && isSeveral(now)) && JSON.stringify(was) !== JSON.stringify(actions.heldNow(key))) actions.declareOnly(near.id ?? tree.id, key, now, was, near.piece);
        return;
      }
      const held = actions.heldNow(key);
      if (held) before.current.set(k, held);
      // one just set moves up with it
      if (own.mine !== undefined) actions.declare(from!.id ?? tree.id, key, own.mine, undefined, from!.piece, { nodeId: near.id ?? tree.id, piece: near.piece });
    };
    const field = {
      ...shared, row: settled(shown), editing: change, ...(change && held ? { onEdit: () => flip(setEditing, k) } : {}),
      ...(up || holder ? { scope: { ...(holder ? { on: place({ ...near, by: 'user' }) } : {}), ...(up ? { wide: { place: place(from!), on: all, set: setAll, ...(!all && own.mine !== undefined && !possible(up.options, own.mine) ? { not: rawValue(own.mine) } : {}) } } : {}) } } : {}),
      onDeclare: (v: Declared | undefined, drag?: string) => actions.declare(target.id, key, v, drag && `${target.id}#${k}|${drag}`, to.piece),
    };
    const id = `${k}|${to.id}#${to.piece ?? ''}`;
    return to.piece ? <Variable key={id} {...field} answersOnly /> : <OnPiece key={id} {...field} waiting={editor.waiting.has(key)} doc={doc} node={target} declared={declared} nameOf={names.of} />;
  };

  return (
    <aside className={styles.right}>
      <h2 className={styles.heading}>Inspector</h2>
      <nav className={styles.crumbs}>
        {[...names.trail(node.id).map(t => ({ key: t.id, step: t.step, go: () => (t.id === node.id ? setPath(null) : actions.selectNode(t.id)) })),
          ...steps.map(p => ({ key: p.path, step: p.label, go: () => setPath(p.path) }))].map((t, i, all) => (
          <span key={t.key}>
            {i > 0 && <span className={styles.crumbSep}>›</span>}
            <button className={i === all.length - 1 ? styles.crumbCurrent : styles.crumb} onClick={t.go}>{t.step}</button>
          </span>
        ))}
      </nav>
      <div className={styles.title}>
        <div className={styles.titleName}>{[names.of(node.id), ...steps.map(p => p.label)].join(SEP)}</div>
        <div className={styles.titleSub}>{spot ? 'side' in spot ? 'a block side' : 'piece' in spot ? 'a junction' : 'a street block' : part ? `in this ${node.kind}` : KIND[node.kind] ?? node.kind}{rename && generated ? ` · generated as ${generated}` : ''}</div>
      </div>
      {!at && (
        <>
          {nameField && (
            <SettingField field={{ ...nameField, label: node.kind === 'lot' ? 'Lot name' : 'Rename' }} value={rename ?? ''} onChange={v => actions.setName(node.id, String(v))} />
          )}
          <dl className={styles.facts}>
            <dt>Area</dt><dd>{fmtArea(area(node.geometry.footprint))}</dd>
            {high !== null && <><dt>Height</dt><dd>{low}–{high} m</dd></>}
            {node.data?.stats && node.data.stats.pondsPlaced < node.data.stats.pondsRequested && (
              <><dt>Ponds placed</dt><dd>{node.data.stats.pondsPlaced} of {node.data.stats.pondsRequested}</dd></>
            )}
          </dl>
          {facts.length > 0 && (
            <details className={styles.group}>
              <summary>Facts</summary>
              <dl className={styles.facts}>{facts.map(([k, v]) => [<dt key={k}>{k}</dt>, <dd key={`${k}=`}>{String(v)}</dd>])}</dl>
            </details>
          )}
        </>
      )}

      {lists.here.length > 0 && <><h3 className={styles.subheading}>Set here</h3>{lists.here.map(r => draw(r, at))}</>}
      {unknown.length > 0 && (
        <>
          <h3 className={styles.subheading}>Not known here</h3>
          <p className={styles.muted}>Kept with the city, but no stage reads {unknown.length === 1 ? 'it' : 'them'}.</p>
          {unknown.map(u => (
            <div key={`${u.piece ?? ''}|${u.name}`} className={styles.varHead}>
              <span className={styles.varName}>{u.name}</span><span className={styles.varValue}>{rawValue(u.value)}</span><span />
              <button className={styles.clear} title="Clear it" aria-label={`Clear ${u.name}`} onClick={() => actions.declare(node.id, u.name, undefined, undefined, u.piece)}>×</button>
            </div>
          ))}
        </>
      )}
      {lists.above.length > 0 && <h3 className={styles.subheading}>Set above</h3>}
      {lists.above.map(({ from, rows }) => (
        <details key={`${from.id}#${from.piece ?? ''}`} className={styles.group} open>
          <summary>on <button className={styles.link} onClick={x => { x.preventDefault(); go(from); }}>{place(from)}</button></summary>
          {rows.map(r => draw(r, at, true))}
        </details>
      ))}
      {levels && sheet.tree && !part && <><h3 className={styles.subheading}>Set in this building</h3><Levels key="all" roots={[levels]} set={set} draw={draw} onSelect={setPath} onHover={setOver} /></>}
      {at && !lists.here.length && !lists.above.length && <p className={styles.muted}>Nothing to set here.</p>}
      {inside && inside.children.length > 0 && <><h3 className={styles.subheading}>Inside it</h3><Levels key={inside.key} roots={inside.children} set={set} draw={draw} onSelect={setPath} onHover={setOver} /></>}
      {along && (!spot || 'sides' in spot) && <Along parts={along} only={spot} near={actions.picked()} own={furniture?.sides ?? {}}
        onSelect={p => (p.home === node ? setPath(p.path) : onOther(p.home.id, p.path))} onHover={setOverSpot} />}
      {lists.rest.length > 0 && <Unset rows={lists.rest} heading={levels ? 'Not used by this building' : 'Not set here'} draw={draw} />}
    </aside>
  );
}

/** The way down a street to a piece in it: a block, then its side. */
function inStreet({ blocks, junctions }: StreetParts, node: RegionNode, path: string): StreetPart[] {
  const at = junctions.find(j => j.path === path && j.home === node);
  if (at) return [at];
  const block = blocks.find(b => b.home === node && (path === b.path || path.startsWith(`${b.path}/`))), side = block?.sides.find(s => s.path === path);
  return block ? (side ? [block, side] : [block]) : [];
}

/** What's inside a street, each opening to what's set on it: the block that was clicked and the junctions at its
 *  ends, then all of them in order. `only`: a block, whose sides alone are listed. */
function Along({ parts: { blocks, junctions }, only, near, own, onSelect, onHover }: { parts: StreetParts; only?: StreetPart; near: Point2 | null; own: Record<string, unknown>; onSelect(p: StreetPart): void; onHover(p: StreetPart | null): void }) {
  const open = (p: StreetPart, mark = false) => <button key={p.path} className={styles.crumb} onMouseEnter={() => onHover(p)} onClick={() => { onHover(null); onSelect(p); }}>{p.label}{mark ? ' •' : ''}</button>;
  const sidesOf = (b: BlockPart) => b.sides.map(s => open(s, sideKey(s.side.road, s.path) in own));
  const list = (items: (BlockPart | Met)[]) => (
    <ul className={styles.parts} onMouseLeave={() => onHover(null)}>
      {items.map(p => <li key={`${p.home.id}#${p.path}`}><span className={styles.part}>{open(p)}{'sides' in p && <>:{sidesOf(p)}</>}</span></li>)}
    </ul>
  );
  if (only) { const b = blocks.find(x => x === only); return b ? <><h3 className={styles.subheading}>Inside it</h3><ul className={styles.parts} onMouseLeave={() => onHover(null)}>{b.sides.map(s => <li key={s.path}><span className={styles.part}>{open(s, sideKey(s.side.road, s.path) in own)}</span></li>)}</ul></> : null; }
  // in order along each road it's made of
  const roads = [...new Set([...blocks, ...junctions].map(p => p.road))], at = (p: BlockPart | Met) => ('sides' in p ? (p.from + p.to) / 2 : p.t);
  const all = [...blocks, ...junctions].sort((p, q) => roads.indexOf(p.road) - roads.indexOf(q.road) || at(p) - at(q));
  if (!all.length) return null;
  // the block that was clicked: on the road under the click, the one nearest along it
  const feet = near && new Map(roads.map(r => [r, footOn(r.ext, near)]));
  const off = (b: BlockPart) => { const f = feet?.get(b.road); return f ? f.d + Math.max(0, b.from - f.t, f.t - b.to) : 0; };
  const here = [...blocks].sort((p, q) => off(p) - off(q))[0];
  return (
    <>
      <h3 className={styles.subheading}>Inside it</h3>
      {list(here ? all.filter(p => p === here || here.ends.includes(p as Met)) : all.slice(0, 1))}
      {all.length > 1 && (
        <details className={styles.group}>
          <summary>All {blocks.length} blocks and {junctions.length} junctions</summary>
          {list(all)}
        </details>
      )}
    </>
  );
}

function find(p: LevelPiece, path: string): LevelPiece | undefined {
  if (p.part && p.path === path) return p;
  for (const c of p.children) { const f = find(c, path); if (f) return f; }
  return undefined;
}

/** A building's levels, each with the variables set on it. Those holding any start unfolded; hovering one
 *  outlines it in the view, and a part's name opens it. */
function Levels({ roots, set, draw, onSelect, onHover }: { roots: LevelPiece[]; set: Map<string, Row[]>; draw: Draw; onSelect(path: string): void; onHover(p: LevelPiece | null): void }) {
  const [turned, setTurned] = useState<ReadonlyMap<string, boolean>>(new Map());
  const holding = useMemo(() => {
    const out = new Set<string>();
    const visit = (p: LevelPiece): boolean => { const any = p.children.map(visit).includes(true) || set.has(p.key); if (any) out.add(p.key); return any; };
    roots.forEach(visit);
    return out;
  }, [roots, set]);
  const item = (p: LevelPiece): React.ReactNode => {
    const rows = set.get(p.key) ?? [], more = rows.length + p.children.length > 0, open = turned.get(p.key) ?? holding.has(p.key);
    const turn = () => setTurned(new Map(turned).set(p.key, !open));
    return (
      <li key={p.key}>
        <span className={styles.part} onMouseEnter={() => onHover(p)}>
          <button className={styles.twist} disabled={!more} aria-label={`${open ? 'Fold' : 'Unfold'} ${p.label}`} onClick={turn}>{more ? (open ? '▾' : '▸') : ''}</button>
          <button className={styles.crumb} onClick={p.part ? () => { onHover(null); onSelect(p.path); } : turn}>{p.label}</button>
        </span>
        {open && more && <ul>{rows.length > 0 && <li>{rows.map(r => draw(r, p.path))}</li>}{p.children.map(item)}</ul>}
      </li>
    );
  };
  return <ul className={styles.parts} onMouseLeave={() => onHover(null)}>{roots.map(item)}</ul>;
}

/** A variable on a piece of the city, with how the value declared here fared (worked out when there is one). */
function OnPiece({ doc, node, declared, nameOf, waiting, ...field }: { doc: CityDoc; /** just set: the city is still as it was */ waiting: boolean; node: RegionNode; declared: DeclaredOn; nameOf(id: string): string } & React.ComponentProps<typeof Variable>) {
  const [shown, setShown] = useState(false);
  const key = field.row.entry.key, id = field.row.mine === undefined ? undefined : editIdOf(doc, node, key);
  const lost = useMemo(() => (id && !waiting ? exceptions(node, key, id, declared).filter(x => x !== node.id) : []), [id, node, key, declared, waiting]);
  return (
    <>
      <Variable {...field} lost={lost.length} onShowLost={() => setShown(!shown)} />
      {shown && lost.length > 0 && (
        <ul className={styles.places}>
          {lost.slice(0, SHOWN).map(x => <li key={x}><button className={styles.link} onClick={() => field.onSelect({ id: x, by: 'user' })}>{nameOf(x)}</button></li>)}
          {lost.length > SHOWN && <li>and {lost.length - SHOWN} more</li>}
        </ul>
      )}
    </>
  );
}
const SHOWN = 50;

/** What isn't set here or above, by the level that uses it, folded away, with a filter: setting one holds
 *  for everything inside. */
function Unset({ rows, heading, draw }: { rows: Row[]; heading: string; draw: Draw }) {
  const [text, setText] = useState('');
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const found = rows.filter(r => { const s = `${r.entry.key} ${r.entry.label} ${r.entry.group ?? ''}`.toLowerCase(); return words.every(w => s.includes(w)); });
  const unfold = words.length > 0 ? { open: true } : {};
  const fold = (name: string, inside: React.ReactNode) => <details key={name} className={styles.group} {...unfold}><summary>{name}</summary>{inside}</details>;
  return (
    <>
      <h3 className={styles.subheading}>{heading}</h3>
      <input className={styles.filter} type="search" placeholder={`Find among ${rows.length}…`} value={text} onChange={e => setText(e.target.value)} />
      {[...new Set(found.map(r => levelOf(r.entry.key)))].map(level => {
        const mine = found.filter(r => levelOf(r.entry.key) === level);
        return fold(level, <>
          {mine.filter(r => !r.entry.group).map(r => draw(r, '', true))}
          {[...new Set(mine.flatMap(r => r.entry.group ?? []))].map(g => fold(g, mine.filter(r => r.entry.group === g).map(r => draw(r, '', true))))}
        </>);
      })}
      {!found.length && <p className={styles.muted}>Nothing by that name.</p>}
    </>
  );
}
