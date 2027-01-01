// The tree, on the left: the way down to what's selected, its neighbors, and what's inside it (`treeRows.ts`). Hovering a piece outlines
// it in the view, clicking selects it. The arrows move through it and Enter selects; left goes up, right goes in.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { CityDoc } from '../doc/types.js';
import { wayTo } from '../levels/parts.js';
import { pieceNames } from '../naming/nameOf.js';
import type { DisplayNames } from '../naming/display.js';
import type { PartShape } from '../scene/view.js';
import { STAGES } from '../stages/index.js';
import styles from './editor.module.css';
import { setBy, treeRows, type Opened, type PieceRow, type TreePiece } from './treeRows.js';
import type { CityEditor } from './useCityEditor.js';
import { inStreet, type Inside } from './useInside.js';

export function Tree({ editor, inside, names: shown, onPart, onPiece }: {
  editor: CityEditor; inside: Inside | null; names: DisplayNames | undefined;
  /** outlines one inside a building or street, or a piece of the city */
  onPart(p: PartShape | null): void; onPiece(id: string | null): void;
}) {
  return <aside className={styles.left}>{editor.doc && inside && <Rows doc={editor.doc} editor={editor} inside={inside} shown={shown} onPart={onPart} onPiece={onPiece} />}</aside>;
}

function Rows({ doc, editor, inside, shown, onPart, onPiece }: { doc: CityDoc; editor: CityEditor; inside: Inside; shown: DisplayNames | undefined; onPart(p: PartShape | null): void; onPiece(id: string | null): void }) {
  const { currentStage, part, pickedAt, actions } = editor, { tree, overrides, parameters } = doc, { node } = inside;
  const names = useMemo(() => pieceNames(doc, shown), [tree, shown]); // eslint-disable-line react-hooks/exhaustive-deps
  const user = useMemo(() => setBy({ tree, overrides, parameters }), [tree, overrides, parameters]);
  const [opened, setOpened] = useState<Opened>(new Map());
  const rows = useMemo(() => treeRows({ tree, names, stages: STAGES, stage: currentStage, selected: node.id, part, inside: inside.pieces, near: pickedAt, user, opened }),
    [tree, names, currentStage, node, part, inside.pieces, pickedAt, user, opened]);
  const list = useRef<HTMLDivElement>(null), selected = rows.find((r): r is PieceRow => 'piece' in r && r.on === 'selected')?.piece.key;
  /** the row the keyboard is on */
  const [at, setAt] = useState<string | null>(null), focusable = rows.some(r => 'piece' in r && r.piece.key === at) ? at : selected ?? rows.flatMap(r => ('piece' in r ? [r.piece.key] : []))[0];
  // What's selected is kept in the panel, high enough to see what's inside it.
  useEffect(() => {
    const row = list.current?.querySelector('[aria-selected=true]'), panel = list.current?.closest('aside');
    if (!row || !panel) return;
    const r = row.getBoundingClientRect(), p = panel.getBoundingClientRect();
    if (r.top < p.top || r.bottom > p.top + 0.7 * p.height) row.scrollIntoView({ block: 'center' });
  }, [selected]);
  useEffect(() => () => { onPart(null); onPiece(null); }, [onPart, onPiece]);

  const hover = (p: TreePiece | null) => {
    if (!p?.part) { onPart(null); onPiece(p && p.key !== selected && p.id !== tree.id ? p.id : null); return; }
    const origin = node.data?.building?.origin, held = wayTo(inside.parts, p.part).at(-1);
    // (a junction may be a piece of the street it's with)
    const ground = inside.along && (inside.along.junctions.find(j => j.home.id === p.id && j.path === p.part) ?? inStreet(inside.along, node, p.part).at(-1))?.ground;
    onPart(ground ? { ground } : held && origin ? { building: node.id, origin, shape: held.node.shape } : null);
  };
  const open = (key: string, text: string | null) => setOpened(was => { const next = new Map(was); if (text === null) next.delete(key); else next.set(key, text); return next; });
  const onKey = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
    const all = [...list.current!.querySelectorAll<HTMLElement>('button')], i = all.indexOf(e.target as HTMLElement), depth = (el?: HTMLElement) => Number(el?.dataset.depth ?? -1);
    let to: HTMLElement | undefined;
    if (e.key === 'ArrowDown') to = all[i + 1];
    else if (e.key === 'ArrowUp') to = all[i - 1];
    else if (e.key === 'Home') to = all[0];
    else if (e.key === 'End') to = all.at(-1);
    else if (e.key === 'ArrowLeft') to = all.slice(0, i).findLast(x => depth(x) < depth(all[i]));
    else if (e.key === 'ArrowRight') { if (depth(all[i + 1]) > depth(all[i])) to = all[i + 1]; else if (all[i]?.role === 'treeitem') all[i].click(); }
    else return;
    e.preventDefault();
    to?.focus();
  };

  return (
    <>
      <h2 className={styles.heading}>City</h2>
      <div ref={list} role="tree" aria-label="The city's pieces" className={styles.tree} onMouseLeave={() => hover(null)} onKeyDown={onKey} onBlur={() => hover(null)}>
        {rows.map(r => {
          const indent = { paddingLeft: `${r.depth * 11 + 4}px` };
          if ('filter' in r) {
            return (
              <div key={`${r.filter}|filter`} className={styles.treeFold} style={indent}>
                <input className={styles.filter} type="search" autoFocus aria-label={`Find among the ${r.of}`} placeholder={`Find among the ${r.of}…`} value={opened.get(r.filter)} onChange={e => open(r.filter, e.target.value)} />
              </div>
            );
          }
          if ('list' in r) {
            return (
              <div key={r.list} className={styles.treeFold} style={indent}>
                <button className={styles.treeMore} data-depth={r.depth} onClick={() => open(r.list, r.open ? null : '')}>{r.open ? `show fewer${r.hidden ? ` (${r.hidden} by other names)` : ''}` : `… ${r.hidden} more ${r.of}`}</button>
              </div>
            );
          }
          const p = r.piece;
          return (
            <button key={p.key} role="treeitem" aria-level={r.depth + 1} aria-selected={r.on === 'selected'} aria-expanded={r.on ? true : undefined} tabIndex={p.key === focusable ? 0 : -1} data-depth={r.depth}
              className={`${styles.treeRow} ${r.on === 'selected' ? styles.treeSelected : r.on === 'way' ? styles.treeWay : ''}`} style={indent} title={p.part ? p.label : `${p.label} (${p.kind})`}
              onMouseEnter={() => hover(p)} onFocus={() => { setAt(p.key); hover(p); }} onClick={() => { hover(null); actions.selectNode(p.id, p.part); }}>
              <span className={styles.treeName}>{p.label}</span>
              {r.user && <span className={r.user === 'here' ? styles.setHere : styles.setInside} title={r.user === 'here' ? 'You set something here' : 'You set something inside it'}>•</span>}
            </button>
          );
        })}
      </div>
    </>
  );
}
