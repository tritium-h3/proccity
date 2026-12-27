import type { CityEditor } from './useCityEditor.js';
import styles from './editor.module.css';

export function Toasts({ editor }: { editor: CityEditor }) {
  const { toasts, actions, historyDepth } = editor;
  if (!toasts.length) return null;
  return (
    <div className={styles.toasts}>
      {toasts.map(t => (
        <div key={t.id} className={`${styles.toast} ${styles[t.kind]}`} role="status">
          <span className={styles.toastIcon}>{t.kind === 'info' ? 'ℹ' : '⚠'}</span>
          <span className={styles.toastText}>{t.message}</span>
          {t.show && <button className={styles.small} onClick={() => { actions.selectNode(t.show!); actions.dismissToast(t.id); }}>Show</button>}
          {t.action && <button className={styles.small} onClick={() => { t.action!.run(); actions.dismissToast(t.id); }}>{t.action.label}</button>}
          {/* Undo means "undo the edit that caused this": only while it's still the latest edit. */}
          {t.undoable && t.undoDepth === historyDepth && (
            <button className={styles.small} onClick={() => { actions.undo(); actions.dismissToast(t.id); }}>Undo</button>
          )}
          <button className={styles.close} onClick={() => actions.dismissToast(t.id)} aria-label="Dismiss">×</button>
        </div>
      ))}
    </div>
  );
}
