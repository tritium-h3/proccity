// One variable (2026-12-27-decisions-inspector-design.md, "The inspector: raw variables"): its own name and
// its value as stored, set in place. Its name opens the rest: what it means, a slider, a range or several
// values, Override. A value set above shows as text until it's overridden.

import { useRef, useState } from 'react';
import { isSeveral, isRange, nearestStep } from '../levels/decide.js';
import type { Candidates, Declared, NumberRange } from '../levels/types.js';
import { aboutOf } from './about.js';
import { possible as holds, within, type From, type Row } from './decisions.js';
import styles from './editor.module.css';
import { rawValue } from './tell.js';

const fits = (c: Candidates | undefined, v: string) => !c || !('values' in c) || c.values.some(x => x.value === v);
const unusual = (c: Candidates | undefined, v: string) => !!c && 'values' in c && !!c.values.find(x => x.value === v)?.unusual;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Without the noise of adding steps up (0.30000000000000004). */
const tidy = (v: number) => Number(v.toFixed(6));

export function Variable({ row, open, moves, place, onToggle, onDeclare, onSelect, lost, onShowLost, answersOnly, onEdit, editing, scope }: {
  row: Row;
  /** its details show */
  open: boolean;
  /** setting it moves it to another list, so a drag is told when it ends */
  moves: boolean;
  /** how a place reads */
  place(f: From): string;
  onToggle(): void;
  onDeclare(v: Declared | undefined, coalesceKey?: string): void;
  onSelect(f: From): void;
  /** how many pieces the value set here doesn't hold on */
  lost?: number;
  onShowLost?(): void;
  /** set above: how it's opened for a change (and closed again) */
  onEdit?(): void;
  /** opened: what's above doesn't hold it back */
  editing?: boolean;
  /** which piece a change is made on, and whether it's to be where the value was set instead */
  scope?: { on?: string; wide?: { place: string; on: boolean; set(on: boolean): void; /** the value here, where it couldn't hold there */ not?: string } };
  /** no ranges or selections (nothing is drawn on a piece inside a building) */
  answersOnly?: boolean;
}) {
  const { entry: e, mine, limit } = row;
  const against = mine !== undefined && limit !== undefined && !within(limit.value, mine);
  const [ticked, setTicked] = useState(false);
  const loose = !!editing && !!limit && !isSeveral(limit.value), free = !limit || ticked || against || loose;
  // past what's declared above on a decision linked to it (a row's height, for its stories)
  const beyond = !!row.wider && mine !== undefined && !isSeveral(mine) && !holds(row.options, mine), options = row.wider && (ticked || beyond) ? row.wider : row.options;
  const [several, setSeveral] = useState(isSeveral(mine));
  // a yes or no's several is only ever both, so it's one more in its menu
  const many = !answersOnly && e.type !== 'boolean' && (several || isSeveral(mine));
  // each drag of a slider is one step to undo
  const session = useRef(0);
  const [draft, setDraft] = useState<Declared | null>(null);
  const held = limit && !free && !isSeveral(limit.value);
  const answer = isSeveral(row.value) ? undefined : row.value;

  // the widest a number can take here: what this piece allows, within what's above
  let lo = e.type === 'number' ? e.min : 0, hi = e.type === 'number' ? e.max : 0;
  if (e.type === 'number' && options && 'values' in options) { const vs = options.values.map(x => Number(x.value)); if (vs.length) { lo = Math.max(lo, Math.min(...vs)); hi = Math.min(hi, Math.max(...vs)); } }
  if (options && !('values' in options)) { lo = Math.max(lo, options.min); hi = Math.min(hi, options.max); }
  if (!free && limit && isRange(limit.value)) { lo = Math.max(lo, limit.value.min); hi = Math.min(hi, limit.value.max); }

  const listed = e.type !== 'choice' ? [] : e.perPiece && options && 'values' in options ? options.values.map(x => String(x.value)) : e.options.map(o => o.value);
  const allowed = listed.filter(v => free || !limit || within(limit.value, v)), possible = allowed.filter(v => fits(options, v)), not = allowed.filter(v => !fits(options, v));

  const control = () => {
    if (held || many || row.there) return <button className={styles.varValue} onClick={onToggle}>{row.value === undefined ? '—' : rawValue(draft ?? row.value)}</button>;
    if (e.type === 'number') {
      return <NumberBox name={e.key} value={typeof draft === 'number' ? draft : typeof answer === 'number' ? answer : undefined} hint={isSeveral(row.value) ? rawValue(row.value) : '—'} lo={lo} hi={hi} step={e.step} onSet={onDeclare} />;
    }
    if (e.type === 'text') return null;
    const both = rawValue([true, false]), values = e.type === 'boolean' ? ['true', 'false', ...(answersOnly ? [] : [both])] : possible, now = e.type === 'boolean' && isSeveral(mine) ? both : answer === undefined ? '' : String(answer);
    return (
      <select aria-label={e.key} value={now} onChange={x => onDeclare(e.type !== 'boolean' ? x.target.value : x.target.value === both ? [true, false] : x.target.value === 'true')}>
        {now === '' && <option value="" disabled>{row.value === undefined ? '—' : rawValue(row.value)}</option>}
        {now !== '' && !values.includes(now) && !not.includes(now) && <option value={now}>{now}</option>}
        {values.map(v => <option key={v} value={v}>{v}{unusual(options, v) ? ' (unusual)' : ''}{v === both && v === now && answer !== undefined ? ` (${answer})` : ''}</option>)}
        {not.length > 0 && <optgroup label="Not possible here">{not.map(v => <option key={v} value={v} disabled>{v}</option>)}</optgroup>}
      </select>
    );
  };

  const slider = (v: number, label: string, set: (v: number) => Declared) => {
    const send = (x: Declared) => onDeclare(x, `drag${session.current}`), end = () => { if (draft !== null) { setDraft(null); if (moves) send(draft); } };
    return (
      <input type="range" aria-label={`${e.key} ${label}`} min={lo} max={hi} step={e.type === 'number' ? e.step : 1} value={clamp(v, lo, hi)}
        onPointerDown={() => { session.current += 1; }} onKeyDown={() => { session.current += 1; }} onPointerUp={end} onKeyUp={end} onBlur={end}
        onChange={x => { const next = set(Number(x.target.value)); setDraft(next); if (!moves) send(next); }} />
    );
  };
  const detail = () => {
    if (held || row.there) return null;
    if (e.type === 'number' && hi > lo) {
      const now = draft ?? mine, range: NumberRange = isRange(now) ? now : { min: lo, max: hi };
      return many
        ? <>{slider(range.min, 'from', v => ({ min: v, max: Math.max(v, range.max) }))}{slider(range.max, 'to', v => ({ min: Math.min(v, range.min), max: v }))}</>
        : slider(typeof draft === 'number' ? draft : typeof answer === 'number' ? answer : (lo + hi) / 2, '', v => v);
    }
    if (e.type === 'choice' && many) {
      const picked = Array.isArray(mine) ? mine : typeof mine === 'string' ? [mine] : [];
      return (
        <div className={styles.checks}>
          {allowed.filter(v => fits(options, v) || picked.includes(v)).map(v => (
            <label key={v}><input type="checkbox" checked={picked.includes(v)} onChange={x => {
              const next = x.target.checked ? [...picked, v] : picked.filter(p => p !== v);
              onDeclare(next.length ? next : undefined);
            }} /> {v}</label>
          ))}
        </div>
      );
    }
    return null;
  };
  const link = (f: From) => <button className={styles.link} onClick={() => onSelect(f)}>{place(f)}</button>;
  const canLimit = !answersOnly && !held && !row.there && (e.type === 'number' || (e.type === 'choice' && !e.perPiece));
  const unit = e.type === 'number' ? e.unit : undefined;

  return (
    <div className={`${styles.variable} ${mine !== undefined ? styles.mine : ''}`}>
      <div className={styles.varHead}>
        <button className={styles.varName} title={e.help ? `${e.label}: ${e.help}` : e.label} aria-expanded={open} onClick={onToggle}>{e.key.split('.').map((w, i) => (i ? <span key={w}>.<wbr />{w}</span> : w))}</button>
        {control()}
        <span className={styles.varUnit}>{unit}</span>
        {mine !== undefined
          ? <button className={styles.clear} title="Clear the value set here" aria-label={`Clear ${e.key}`} onClick={() => { setSeveral(false); setTicked(false); onDeclare(undefined); }}>×</button>
          : held || onEdit ? <button className={`${styles.clear} ${editing ? styles.editing : ''}`} title={editing ? 'Leave it as it is' : 'Change it'} aria-label={`Change ${e.key}`} aria-pressed={editing} onClick={onEdit ?? (() => setTicked(true))}>✎</button> : <span />}
      </div>
      {scope && (scope.on || scope.wide) && (
        <div className={styles.varNote}>
          {scope.on && !scope.wide?.on && <div>sets it on {scope.on}</div>}
          {scope.wide && <label className={styles.scope}><input type="checkbox" checked={scope.wide.on} disabled={!!scope.wide.not} onChange={x => scope.wide!.set(x.target.checked)} /> for all of {scope.wide.place}{scope.wide.not ? ` (${scope.wide.not} isn’t possible there)` : ''}</label>}
        </div>
      )}
      {open && (
        <div className={styles.varDetail}>
          <Info entry={e} />
          {detail()}
          <div className={styles.varFoot}>
            <span>{mine !== undefined ? 'set by you' : row.left ? 'what the others leave' : row.source === 'drawn' ? 'drawn' : row.source === 'undeclared' ? (row.value === undefined ? 'left to the generator' : 'the default') : row.there && row.from?.by === 'rule' ? 'drawn above' : 'set above'}</span>
            {mine === undefined && row.source === 'drawn' && answer !== undefined && <button className={styles.link} title="Hold this value when the city is generated again" onClick={() => onDeclare(answer)}>keep it</button>}
            {canLimit && (
              <button className={styles.link} onClick={() => {
                if (many && isSeveral(mine)) onDeclare(undefined);
                setSeveral(!many);
              }}>{many ? 'one value' : e.type === 'number' ? 'a range' : 'several'}</button>
            )}
            {((limit && !loose && !onEdit) || row.wider) && (
              <label title={row.wider ? `${row.linked?.map(x => `${x.name} is ${rawValue(x.value)}`).join(', ')} above it: tick to go past that here` : `${rawValue(limit!.value)} is set above it: tick to go against it here`}>
                <input type="checkbox" checked={row.wider ? ticked || beyond : free} onChange={x => {
                  setTicked(x.target.checked);
                  if (!x.target.checked && (against || beyond)) onDeclare(undefined);
                }} /> Override
              </label>
            )}
          </div>
        </div>
      )}
      {limit && (isSeveral(limit.value) || mine !== undefined) && <div className={styles.varNote}>{rawValue(limit.value)} on {link(limit.from)}</div>}
      {(open || beyond || editing) && !row.there && row.linked?.map(x => <div key={x.name} className={styles.varNote}>{beyond ? 'over' : 'held to'} {x.name} {rawValue(x.value)} on {link(x.from)}</div>)}
      {row.gaveWay && <div className={styles.varNote}>⚠ {rawValue(row.gaveWay.value)}, set on {link(row.gaveWay.from)}, didn’t fit here</div>}
      {!!lost && <div className={styles.varNote}>⚠ doesn’t hold on <button className={styles.link} onClick={onShowLost}>{lost} {lost === 1 ? 'piece' : 'pieces'}</button></div>}
    </div>
  );
}

/** What a decision is, from the catalog. */
function Info({ entry }: { entry: Row['entry'] }) {
  const a = aboutOf(entry);
  return (
    <div className={styles.infoBox}>
      <p>{a.means}</p>
      <dl><dt>Level</dt><dd>{a.level}</dd><dt>Can be</dt><dd>{a.can}</dd><dt>Set on</dt><dd>{a.set}</dd><dt>Read by</dt><dd>{a.read}</dd></dl>
    </div>
  );
}

/** A number to type, set on Enter or on leaving it; the up and down keys step it. */
function NumberBox({ name, value, hint, lo, hi, step, onSet }: { name: string; value: number | undefined; hint: string; lo: number; hi: number; step: number; onSet(v: number): void }) {
  const [text, setText] = useState<string | null>(null);
  const set = (v: number) => { const next = nearestStep({ min: lo, max: hi, step }, v); if (next !== value) onSet(next); };
  const finish = () => {
    if (text !== null && text.trim() !== '' && Number.isFinite(Number(text))) set(Number(text));
    setText(null);
  };
  return (
    <input className={styles.varNumber} aria-label={name} inputMode="decimal" title={`${tidy(lo)}–${tidy(hi)}`} placeholder={hint}
      value={text ?? (value === undefined ? '' : String(tidy(value)))} onChange={x => setText(x.target.value)} onBlur={finish}
      onKeyDown={x => {
        if (x.key === 'Enter') finish();
        else if (x.key === 'Escape') setText(null);
        else if (x.key === 'ArrowUp' || x.key === 'ArrowDown') { x.preventDefault(); setText(null); set((value ?? lo) + (x.key === 'ArrowUp' ? step : -step)); }
      }} />
  );
}
