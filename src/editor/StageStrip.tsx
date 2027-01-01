// The stages, in the top bar: back, all of them, and on. Going from one to another changes nothing that's decided,
// so it's apart from Undo and Redo.

import { STAGES } from '../stages/index.js';
import styles from './editor.module.css';
import type { CityEditor } from './useCityEditor.js';

const title = (i: number) => (i < 0 ? 'Site' : STAGES[i].title);

export function StageStrip({ editor }: { editor: CityEditor }) {
  const { doc, currentStage: at, actions } = editor;
  if (!doc) return null;
  const last = STAGES.length - 1, all = [-1, ...STAGES.keys()], made = doc.generatedThrough;
  const how = (i: number) => (i <= made ? '' : ' (not made yet)');
  return (
    <nav className={styles.strip} aria-label="Stages">
      <button className={`${styles.small} ${styles.back}`} disabled={at < 0} title="Previous stage ([)" onClick={() => actions.goToStage(at - 1)}>◂ {at < 0 ? '' : title(at - 1)}</button>
      <span className={styles.steps}>
        {all.map(i => (
          <button key={i} className={`${styles.step} ${i === at ? styles.stepShown : i <= made ? styles.stepMade : ''}`} title={`${title(i)}${how(i)}`}
            aria-label={`${title(i)}${how(i)}`} aria-current={i === at ? 'step' : undefined} onClick={() => actions.goToStage(i)} />
        ))}
      </span>
      <select className={styles.stageName} value={at} aria-label="Stage shown" onChange={e => { actions.goToStage(Number(e.target.value)); e.target.blur(); }}>
        {all.map(i => <option key={i} value={i}>{i < 0 ? '' : `${i + 1} `}{title(i)}{how(i)}</option>)}
      </select>
      <button className={styles.icon} disabled={at < 0} title={at < 0 ? '' : `Reroll ${title(at)}`} aria-label="Reroll this stage" onClick={() => actions.reroll(at)}>⟳</button>
      <button className={styles.on} disabled={at >= last} title="Next stage (])" onClick={() => actions.goToStage(at + 1)}>{at >= last ? 'Finished' : `${title(at + 1)} ▸`}</button>
    </nav>
  );
}
