import { useRef } from 'react';
import type { SettingValue } from '../doc/types.js';
import { isSeveral } from '../levels/decide.js';
import type { Declared, Entry } from '../levels/types.js';
import styles from './editor.module.css';

interface Props {
  /** its `default` shows while it has no value */
  field: Entry & { default?: SettingValue };
  /** a limit (a selection or a range) shows as no value yet */
  value: Declared | undefined;
  /** coalesceKey groups one drag of a slider into one undo step */
  onChange(value: SettingValue, coalesceKey?: string): void;
}

export function SettingField({ field, value: declared, onChange }: Props) {
  const value = isSeveral(declared) ? undefined : declared;
  // A fresh token per interaction: each drag is one undo step, but two drags are two.
  const session = useRef(0);
  const begin = () => { session.current += 1; };
  const key = () => `${field.key}#${session.current}`;

  switch (field.type) {
    case 'number': {
      const v = typeof value === 'number' ? value : Number(field.default ?? field.min);
      return (
        <label className={styles.field} title={field.help}>
          <span className={styles.fieldLabel}>{field.label}</span>
          <input
            type="range" min={field.min} max={field.max} step={field.step} value={v}
            onPointerDown={begin} onKeyDown={begin}
            onChange={e => onChange(Number(e.target.value), key())}
          />
          <span className={styles.fieldValue}>{v}{field.unit ? ` ${field.unit}` : ''}</span>
        </label>
      );
    }
    case 'choice':
      return (
        <label className={styles.field} title={field.help}>
          <span className={styles.fieldLabel}>{field.label}</span>
          <select value={String(value ?? field.default ?? '')} onChange={e => onChange(e.target.value)}>
            {field.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
      );
    case 'text':
      // Commits on blur or Enter: one edit per name, not one per keystroke. Keyed by value so a
      // regenerated or undone name replaces what's typed.
      return (
        <label className={styles.field} title={field.help}>
          <span className={styles.fieldLabel}>{field.label}</span>
          <input
            key={String(value ?? '')} className={styles.seed} defaultValue={String(value ?? '')} maxLength={field.maxLength ?? 80}
            onBlur={e => { if (e.target.value !== String(value ?? '')) onChange(e.target.value.trim()); }}
            onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
          />
        </label>
      );
    case 'boolean':
      return (
        <label className={styles.field} title={field.help}>
          <span className={styles.fieldLabel}>{field.label}</span>
          <input type="checkbox" checked={Boolean(value ?? field.default)} onChange={e => onChange(e.target.checked)} />
        </label>
      );
  }
}
