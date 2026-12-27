// The inspector (2026-12-27-decisions-inspector-design.md): the selected piece by name, the way down to
// it, the decisions made on it, and those further down it may declare for everything inside it.

import { useMemo, useState } from 'react';
import { ancestry } from '../doc/tree.js';
import type { CityDoc, RegionNode } from '../doc/types.js';
import { area } from '../grammar/polygon.js';
import { isName, levelOf } from '../levels/decide.js';
import { labelOf } from '../levels/entries.js';
import { pieceNames, type PieceNames } from '../naming/nameOf.js';
import { declaredIn, type DeclaredOn } from '../pipeline/declaredIn.js';
import { STAGES } from '../stages/index.js';
import { DecisionField } from './DecisionField.js';
import { editIdOf, exceptions, sheetOf, type Row } from './decisions.js';
import styles from './editor.module.css';
import { SettingField } from './SettingField.js';
import { renameFor, type CityEditor } from './useCityEditor.js';

const fmtArea = (a: number) => (a >= 20_000 ? `${(a / 1e4).toFixed(a >= 1e6 ? 0 : 1)} ha` : `${Math.round(a).toLocaleString()} m²`);
const KIND: Record<string, string> = { site: 'the whole city', subdistrict: 'sub-district' };
const plural = (kind: string) => ({ site: 'the whole city', flat: 'this region', slope: 'this region', hills: 'this region' })[kind] ?? `this ${KIND[kind] ?? kind}`;

export function Inspector({ editor }: { editor: CityEditor }) {
  const { doc, selectedId, actions } = editor;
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
  return <Piece key={node.id} doc={doc} node={node} editor={editor} />;
}

function Piece({ doc, node, editor }: { doc: CityDoc; node: RegionNode; editor: CityEditor }) {
  const { actions } = editor;
  const { tree, overrides, parameters, name: cityName } = doc;
  const names = useMemo(() => pieceNames(doc), [tree, overrides, cityName]); // eslint-disable-line react-hooks/exhaustive-deps
  const declared = useMemo(() => declaredIn({ tree, overrides, parameters }, STAGES), [tree, overrides, parameters]);
  const sheet = useMemo(() => sheetOf(doc, node, declared), [doc, node, declared]);
  const nameField = STAGES.find(s => s.id === node.stage)?.overridable?.[node.kind]?.find(f => f.key === 'name');
  const rename = renameFor(doc, node)?.settings.name as string | undefined;
  const generated = [node.attrs.districtName, node.attrs.regionName, node.attrs.roadName].find(v => typeof v === 'string') as string | undefined;
  const { low, high } = node.geometry.height;
  const facts = Object.entries(node.attrs).filter(([k]) => !isName(k));
  const field = (row: Row, here: boolean) => <Declarable key={row.entry.key} row={row} here={here} doc={doc} node={node} declared={declared} names={names} editor={editor} />;

  return (
    <aside className={styles.right}>
      <h2 className={styles.heading}>Inspector</h2>
      <nav className={styles.crumbs}>
        {names.trail(node.id).map((t, i, all) => (
          <span key={t.id}>
            {i > 0 && <span className={styles.crumbSep}>›</span>}
            <button className={i === all.length - 1 ? styles.crumbCurrent : styles.crumb} onClick={() => actions.selectNode(t.id)}>{t.step}</button>
          </span>
        ))}
      </nav>
      <div className={styles.title}>
        <div className={styles.titleName}>{names.of(node.id)}</div>
        <div className={styles.titleSub}>{KIND[node.kind] ?? node.kind}{rename && generated ? ` · generated as ${generated}` : ''}</div>
      </div>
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

      {sheet.here.length > 0 && <><h3 className={styles.subheading}>Decided here</h3><Groups rows={sheet.here} field={r => field(r, true)} /></>}
      {sheet.inside.length > 0 && <Inside rows={sheet.inside} kind={node.kind} field={r => field(r, false)} />}
    </aside>
  );
}

/** One decision, with how the value declared here fared (worked out when there is one). */
function Declarable({ row, here, doc, node, declared, names, editor }: { row: Row; here: boolean; doc: CityDoc; node: RegionNode; declared: DeclaredOn; names: PieceNames; editor: CityEditor }) {
  const [shown, setShown] = useState(false);
  const key = row.entry.key, id = row.mine === undefined ? undefined : editIdOf(doc, node, key);
  const lost = useMemo(() => (id ? exceptions(node, key, id, declared).filter(x => x !== node.id) : []), [id, node, key, declared]);
  return (
    <>
      <DecisionField row={row} here={here} lost={lost.length} onShowLost={() => setShown(!shown)}
        place={x => (x === null ? 'the whole city' : names.of(x))} onSelect={editor.actions.selectNode}
        onDeclare={(v, k) => editor.actions.declare(node.id, key, v, k && `${node.id}|${k}`)} />
      {shown && lost.length > 0 && (
        <ul className={styles.places}>
          {lost.slice(0, SHOWN).map(x => <li key={x}><button className={styles.link} onClick={() => editor.actions.selectNode(x)}>{names.of(x)}</button></li>)}
          {lost.length > SHOWN && <li>and {lost.length - SHOWN} more</li>}
        </ul>
      )}
    </>
  );
}
const SHOWN = 50;
/** Levels whose names mean little outside the grammar. */
const LEVEL_LABEL: Record<string, string> = { subdistrict: 'Sub-district', layout: 'Lot layout', stack: 'Stories by use', body: 'House stories', house: 'House eaves' };

/** Decisions sharing a group fold together, after the rest. */
function Groups({ rows, field, open = false }: { rows: Row[]; field(r: Row): React.ReactNode; open?: boolean }) {
  return (
    <>
      {rows.filter(r => !r.entry.group).map(field)}
      {[...new Set(rows.flatMap(r => r.entry.group ?? []))].map(g => {
        const mine = rows.filter(r => r.entry.group === g), set = mine.filter(r => r.mine !== undefined).length;
        return <details key={g} className={styles.group} {...(open ? { open: true } : {})}><summary>{g}{set ? ` · ${set} set here` : ''}</summary>{mine.map(field)}</details>;
      })}
    </>
  );
}

/** What's used further down, by the level that uses it, folded away, with a filter. */
function Inside({ rows, kind, field }: { rows: Row[]; kind: string; field(r: Row): React.ReactNode }) {
  const [text, setText] = useState('');
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (r: Row) => { const s = `${r.entry.label} ${r.entry.key} ${r.entry.group ?? ''}`.toLowerCase(); return words.every(w => s.includes(w)); };
  const found = rows.filter(matches);
  const levels = [...new Set(found.map(r => levelOf(r.entry.key)))];
  return (
    <>
      <h3 className={styles.subheading}>Set for everything in {plural(kind)}</h3>
      <input className={styles.filter} type="search" placeholder={`Find among ${rows.length}…`} value={text} onChange={e => setText(e.target.value)} />
      {levels.map(level => {
        const mine = found.filter(r => levelOf(r.entry.key) === level), set = mine.filter(r => r.mine !== undefined).length;
        return (
          <details key={level} className={styles.group} {...(words.length ? { open: true } : {})}>
            <summary>{LEVEL_LABEL[level] ?? labelOf(level)}{set ? ` · ${set} set here` : ''}</summary>
            <Groups rows={mine} field={field} open={words.length > 0} />
          </details>
        );
      })}
      {!found.length && <p className={styles.muted}>Nothing by that name.</p>}
    </>
  );
}
