// The settings: how the editor behaves, the cities kept in this browser, and the keys. Its settings take effect as they're changed.

import { useEffect, useRef } from 'react';
import { DEFAULTS, SETTINGS, type Setting, type Settings } from '../storage/settings.js';
import styles from './editor.module.css';
import { KEYS } from './keys.js';
import type { CityEditor } from './useCityEditor.js';

const size = (bytes: number | undefined) => (bytes === undefined ? '' : bytes < 1e5 ? `${Math.ceil(bytes / 1e3)} kB` : `${(bytes / 1e6).toFixed(1)} MB`);

export function SettingsDialog({ editor, settings, onChange, backend, onClose }: { editor: CityEditor; settings: Settings; onChange(s: Settings): void; backend: string | null; onClose(): void }) {
  const { cities, doc, actions } = editor, dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = dialog.current; d?.showModal(); return () => d?.close(); }, []);
  const set = (key: Setting['key'], v: boolean | number) => onChange({ ...settings, [key]: v });
  const changed = SETTINGS.some(s => settings[s.key] !== DEFAULTS[s.key]), total = cities.reduce((t, c) => t + (c.bytes ?? 0), 0);

  const control = (s: Setting) => {
    switch (s.type) {
      case 'boolean': return <input type="checkbox" checked={settings[s.key]} onChange={e => set(s.key, e.target.checked)} />;
      case 'choice': return <select value={settings[s.key]} onChange={e => set(s.key, Number(e.target.value))}>{s.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
      case 'number': return <span className={styles.settingRange}><input type="range" min={s.min} max={s.max} step={s.step} value={settings[s.key]} onChange={e => set(s.key, Number(e.target.value))} /><output>{settings[s.key]}{s.unit}</output></span>;
    }
  };
  return (
    // (the editor's keys are for the city: none of them are heard from here. A click on the dialog itself is on what's round it)
    <dialog ref={dialog} className={styles.dialog} aria-label="Settings" onClose={onClose} onKeyDown={e => e.stopPropagation()} onClick={e => { if (e.target === dialog.current) onClose(); }}>
      <div className={styles.dialogInside}>
        <header className={styles.dialogHead}><h2>Settings</h2><button className={styles.close} aria-label="Close" onClick={onClose}>×</button></header>
        <p className={styles.muted}>Kept in this browser, and never part of a city.</p>
        {[...new Set(SETTINGS.map(s => s.group))].map(g => (
          <section key={g}>
            <h3>{g}</h3>
            {SETTINGS.filter(s => s.group === g).map(s => (
              <label key={s.key} className={styles.setting}>
                <span>{s.label}{s.help && <small>{s.help}</small>}</span>
                {control(s)}
              </label>
            ))}
            {g === 'Drawing' && backend && <div className={styles.setting}><span>Drawn with</span><span className={styles.fieldValue}>{backend}</span></div>}
          </section>
        ))}
        <button className={styles.small} disabled={!changed} onClick={() => onChange(DEFAULTS)}>Back to the defaults</button>

        <section>
          <h3>Saved cities</h3>
          <table className={styles.saved}>
            <tbody>
              {cities.map(c => (
                <tr key={c.id}>
                  <td>{c.id === doc?.id ? <b>{c.name}</b> : <button className={styles.link} onClick={() => { onClose(); void actions.openCity(c.id); }}>{c.name}</button>}</td>
                  <td>{new Date(c.modifiedAt).toLocaleDateString()}</td>
                  <td>{size(c.bytes)}</td>
                  <td><button className={styles.menuDelete} title={`Delete “${c.name}”`} aria-label={`Delete ${c.name}`} onClick={() => { if (confirm(`Delete “${c.name}”? This can’t be undone.`)) void actions.deleteCity(c.id); }}>×</button></td>
                </tr>
              ))}
            </tbody>
            {total > 0 && cities.length > 1 && <tfoot><tr><td>{cities.length} cities</td><td /><td>{size(total)}</td><td /></tr></tfoot>}
          </table>
        </section>

        <section>
          <h3>Keys and mouse</h3>
          {KEYS.map(({ where, keys }) => (
            <dl key={where} className={styles.keys}>
              <dt className={styles.keysWhere}>{where}</dt>
              {keys.map(([k, does]) => <div key={k}><dt>{k.split(' + ').map((x, i) => <span key={x}>{i > 0 && ' + '}<kbd>{x}</kbd></span>)}</dt><dd>{does}</dd></div>)}
            </dl>
          ))}
        </section>
      </div>
    </dialog>
  );
}
