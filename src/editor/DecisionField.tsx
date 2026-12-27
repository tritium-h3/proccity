// One decision's control (2026-12-27-decisions-inspector-design.md, "The inspector"): what holds, where it
// came from, and a way to declare it here. It offers only what's allowed from above until Override is
// ticked. A number is a slider, or two for a range; a choice one option or several; yes or no a list
// that can be left undeclared.

import { useRef, useState } from 'react';
import { isLimit, isRange } from '../levels/decide.js';
import type { Candidates, Declared, Limits } from '../levels/types.js';
import { within, type From, type Row } from './decisions.js';
import styles from './editor.module.css';
import { valueLabel } from './tell.js';

const fits = (c: Candidates | undefined, v: string | number | boolean) => !c || ('values' in c ? c.values.some(x => x.value === v) : typeof v === 'number' && v >= c.min - 1e-9 && v <= c.max + 1e-9);
const unusual = (c: Candidates | undefined, v: string | number | boolean) => !!c && 'values' in c && !!c.values.find(x => x.value === v)?.unusual;

export function DecisionField({ row, here, place, onDeclare, onSelect, lost, onShowLost, answersOnly }: {
  row: Row;
  /** made on this very piece: only what it could be can be picked */
  here: boolean;
  /** how a place reads */
  place(f: From): string;
  onDeclare(v: Declared | undefined, coalesceKey?: string): void;
  onSelect(f: From): void;
  /** how many pieces the value declared here doesn't hold on */
  lost?: number;
  onShowLost?(): void;
  /** no ranges or selections (nothing is drawn on a piece inside a building) */
  answersOnly?: boolean;
}) {
  const { entry: e, mine, limit } = row;
  const against = mine !== undefined && limit !== undefined && !within(limit.value, mine);
  const [ticked, setTicked] = useState(false);
  const free = !limit || ticked || against;
  const [several, setSeveral] = useState(isLimit(mine));
  const many = several || isLimit(mine);
  // each drag of a slider is one step to undo
  const session = useRef(0);
  const begin = () => { session.current += 1; };
  const drag = () => `${e.key}#${session.current}`;
  const answered = limit && !free && !isLimit(limit.value);

  const link = (f: From) => (f.id === null ? <>the whole city</> : <button className={styles.link} onClick={() => onSelect(f)}>{place(f)}</button>);
  const source = {
    drawn: <>drawn{row.limit && isLimit(row.limit.value) ? <> within {valueLabel(e, row.limit.value)}, from {link(row.limit.from)}</> : mine !== undefined && isLimit(mine) ? <> within what you set here</> : null}</>,
    undeclared: <>{row.value === undefined ? 'left to the generator' : 'the default'}</>,
    here: <>set here</>,
    above: row.from ? <>from {link(row.from)}</> : null,
  }[row.source];

  const control = () => {
    if (answered) return null;
    switch (e.type) {
      case 'number': {
        // the widest it can take, within what's above, and here within what this piece allows
        let lo = e.min, hi = e.max;
        if (here && row.options && !('values' in row.options)) { lo = Math.max(lo, row.options.min); hi = Math.min(hi, row.options.max); }
        if (!free && limit && isRange(limit.value)) { lo = Math.max(lo, limit.value.min); hi = Math.min(hi, limit.value.max); }
        if (hi < lo) return null;
        const at = (v: unknown, or: number) => Math.min(hi, Math.max(lo, typeof v === 'number' ? v : or));
        const range: Limits = isRange(mine) ? mine : { min: lo, max: hi };
        const slider = (v: number, label: string, set: (v: number) => Declared) => (
          <input type="range" aria-label={`${e.label} ${label}`} min={lo} max={hi} step={e.step} value={v} onPointerDown={begin} onKeyDown={begin} onChange={x => onDeclare(set(Number(x.target.value)), drag())} />
        );
        return many
          ? <>{slider(at(range.min, lo), 'from', v => ({ min: v, max: Math.max(v, range.max) }))}{slider(at(range.max, hi), 'to', v => ({ min: Math.min(v, range.min), max: v }))}</>
          : slider(at(isLimit(row.value) ? undefined : row.value, (lo + hi) / 2), '', v => v);
      }
      case 'choice': {
        const offered = e.perPiece && row.options && 'values' in row.options ? row.options.values.map(x => ({ value: String(x.value), label: String(x.value) })) : e.options;
        const allowed = offered.filter(o => free || !limit || within(limit.value, o.value));
        const text = (o: { value: string; label: string }) => `${o.label}${here && unusual(row.options, o.value) ? ' (unusual)' : ''}`;
        const off = (o: { value: string }) => here && !fits(row.options, o.value);
        if (many) {
          const picked = Array.isArray(mine) ? mine : typeof mine === 'string' ? [mine] : [];
          return (
            <div className={styles.checks}>
              {allowed.filter(o => !off(o) || picked.includes(o.value)).map(o => (
                <label key={o.value}><input type="checkbox" checked={picked.includes(o.value)} onChange={x => {
                  const next = x.target.checked ? [...picked, o.value] : picked.filter(p => p !== o.value);
                  onDeclare(next.length ? next : undefined);
                }} /> {text(o)}</label>
              ))}
            </div>
          );
        }
        return (
          <select aria-label={e.label} value={typeof mine === 'string' ? mine : ''} onChange={x => onDeclare(x.target.value === '' ? undefined : x.target.value)}>
            <option value="">{here ? 'leave it' : 'not set here'}</option>
            {allowed.filter(o => !off(o)).map(o => <option key={o.value} value={o.value}>{text(o)}</option>)}
            {allowed.some(off) && (
              <optgroup label="Not possible here">
                {allowed.filter(off).map(o => <option key={o.value} value={o.value} disabled={o.value !== mine}>{o.label}</option>)}
              </optgroup>
            )}
          </select>
        );
      }
      case 'boolean':
        return (
          <select aria-label={e.label} value={mine === undefined ? '' : mine ? 'yes' : 'no'} onChange={x => onDeclare(x.target.value === '' ? undefined : x.target.value === 'yes')}>
            <option value="">{here ? 'leave it' : 'not set here'}</option><option value="yes">Yes</option><option value="no">No</option>
          </select>
        );
      case 'text': return null;
    }
  };
  const canLimit = !answersOnly && !answered && (e.type === 'number' || (e.type === 'choice' && !e.perPiece));

  return (
    <div className={`${styles.decision} ${mine !== undefined ? styles.mine : ''}`} title={e.help}>
      <div className={styles.decisionHead}>
        <span className={styles.fieldLabel}>{e.label}</span>
        <span className={styles.fieldValue}>{row.value === undefined ? '—' : valueLabel(e, row.value)}</span>
        {mine !== undefined && <button className={styles.clear} title="Leave it undeclared here" onClick={() => { setSeveral(false); setTicked(false); onDeclare(undefined); }}>×</button>}
      </div>
      {control()}
      <div className={styles.decisionFoot}>
        <span>{source}</span>
        {canLimit && (
          <button className={styles.link} onClick={() => {
            if (many && isLimit(mine)) onDeclare(isLimit(row.value) || row.value === undefined ? undefined : row.value);
            setSeveral(!many);
          }}>{many ? 'one value' : e.type === 'number' ? 'a range' : 'several'}</button>
        )}
        {limit && (
          <label title={`${valueLabel(e, limit.value)} is set above it: tick to go against it here`}>
            <input type="checkbox" checked={free} onChange={x => {
              setTicked(x.target.checked);
              if (!x.target.checked && against) onDeclare(undefined);
            }} /> Override
          </label>
        )}
      </div>
      {!answered && limit && !free && <div className={styles.decisionNote}>{valueLabel(e, limit.value)}, from {link(limit.from)}</div>}
      {row.gaveWay && <div className={styles.decisionNote}>⚠ {valueLabel(e, row.gaveWay.value)}, set {row.gaveWay.from.id === null ? 'for the whole city' : <>on {link(row.gaveWay.from)}</>}, didn’t fit here</div>}
      {!!lost && <div className={styles.decisionNote}>⚠ doesn’t hold on <button className={styles.link} onClick={onShowLost}>{lost} {lost === 1 ? 'piece' : 'pieces'}</button></div>}
    </div>
  );
}
