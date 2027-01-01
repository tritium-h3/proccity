import { useRef, useState } from 'react';
import type { ViewMode } from '../scene/controls/point.js';
import { STAGES } from '../stages/index.js';
import { StageStrip } from './StageStrip.js';
import type { CityEditor } from './useCityEditor.js';
import styles from './editor.module.css';

const SAVE_LABEL = { idle: '', saving: 'saving…', saved: 'saved ✓', error: 'not saved — storage unavailable' } as const;

const VIEWS: { mode: ViewMode; label: string; title: string }[] = [
  { mode: 'map', label: 'Map', title: 'Straight down: drag to pan, scroll to zoom' },
  { mode: 'fly', label: 'Fly', title: 'Right drag to look, left drag to move, scroll to zoom, WASD and Q/E to fly' },
  { mode: 'walk', label: 'Walk', title: 'Walk the streets at eye level' },
];

export function Toolbar({ editor, onSettings, onTour, mode, onMode, walkable }: {
  editor: CityEditor; onSettings: () => void; onTour: () => void;
  mode: ViewMode; onMode: (m: ViewMode) => void;
  /** why walking isn't available, or null when it is */
  walkable: string | null;
}) {
  const { doc, cities, saveState, generating, canUndo, canRedo, actions } = editor;
  const [menuOpen, setMenuOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <header className={styles.toolbar}>
      <div className={styles.barSide}>
      <span className={styles.brand}>proccity</span>

      <div className={styles.menuWrap}>
        <button className={styles.cityButton} onClick={() => setMenuOpen(o => !o)}>▾ {doc?.name ?? '…'}</button>
        {menuOpen && (
          <div className={styles.menu} onMouseLeave={() => setMenuOpen(false)}>
            {cities.map(c => (
              // any city can be deleted from here: one saved by an older version can't be opened first
              <div key={c.id} className={styles.menuRow}>
                <button className={c.id === doc?.id ? styles.menuCurrent : styles.menuItem} title={`Last changed ${new Date(c.modifiedAt).toLocaleString()}`}
                  onClick={() => { setMenuOpen(false); void actions.openCity(c.id); }}>
                  {c.name}
                </button>
                <button className={styles.menuDelete} title={`Delete “${c.name}”`} aria-label={`Delete ${c.name}`}
                  onClick={() => { if (confirm(`Delete “${c.name}”? This can’t be undone.`)) void actions.deleteCity(c.id); }}>×</button>
              </div>
            ))}
            <hr className={styles.menuRule} />
            <button className={styles.menuItem} onClick={() => { setMenuOpen(false); void actions.newCity(); }}>New city</button>
            <button className={styles.menuItem} onClick={() => {
              setMenuOpen(false);
              const name = prompt('Rename city', doc?.name);
              if (name) actions.renameCity(name);
            }}>Rename…</button>
            <button className={styles.menuItem} onClick={() => { setMenuOpen(false); fileRef.current?.click(); }}>Open a file…</button>
            <button className={styles.menuItem} disabled={!doc} onClick={() => { setMenuOpen(false); actions.download(); }}>Download</button>
            <hr className={styles.menuRule} />
            <button className={styles.menuItem} onClick={() => { setMenuOpen(false); onSettings(); }}>Settings…</button>
          </div>
        )}
      </div>

      <button className={styles.icon} disabled={!canUndo} onClick={actions.undo} title="Undo (Ctrl+Z)">↶</button>
      <button className={styles.icon} disabled={!canRedo} onClick={actions.redo} title="Redo (Shift+Ctrl+Z)">↷</button>

      <span className={styles.status}>
        {generating ? `Generating: ${STAGES[generating.stageIndex]?.title ?? ''}…${generating.share === undefined ? '' : ` ${Math.floor(generating.share * 100)}%`}` : SAVE_LABEL[saveState]}
      </span>

      </div>

      <StageStrip editor={editor} />

      <div className={`${styles.barSide} ${styles.barRight}`}>
      <span className={styles.views}>
        {VIEWS.map(v => (
          <button key={v.mode} className={`${styles.small} ${mode === v.mode ? styles.viewCurrent : ''}`}
            disabled={v.mode === 'walk' && walkable !== null} title={v.mode === 'walk' && walkable ? walkable : v.title}
            onClick={() => onMode(v.mode)}>{v.label}</button>
        ))}
      </span>
      <button className={styles.small} disabled={walkable !== null} title={walkable ? walkable.replace('walk the city', 'take a tour of the city') : 'A tour of the city: one view after another'} onClick={onTour}>Tour</button>
      </div>
      <input ref={fileRef} type="file" accept=".json,.gz,application/json,application/gzip" hidden
        onChange={e => { const f = e.target.files?.[0]; if (f) void actions.importFile(f); e.target.value = ''; }} />
    </header>
  );
}
