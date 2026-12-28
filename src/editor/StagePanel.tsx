import { useState } from 'react';
import { STAGES } from '../stages/index.js';
import type { SettingField as Field } from '../stages/types.js';
import { DEFAULT_SITE_SIZE } from '../doc/create.js';
import { drawStems } from '../naming/namer.js';
import { DEFAULT_FAMILIARITY, siteNaming } from '../naming/site.js';
import { createRng } from '../pipeline/seeds.js';
import { isSeveral } from '../levels/decide.js';
import { told } from './tell.js';
import type { CityEditor } from './useCityEditor.js';
import { SettingField } from './SettingField.js';
import styles from './editor.module.css';

export function StagePanel({ editor }: { editor: CityEditor }) {
  const { doc, currentStage, actions } = editor;
  const [seedText, setSeedText] = useState<string | null>(null);
  const [stemText, setStemText] = useState('');
  if (!doc) return <aside className={styles.left} />;
  const naming = siteNaming(doc);

  const mark = (i: number) => (i <= doc.generatedThrough ? '✓' : '○');

  return (
    <aside className={styles.left}>
      <h2 className={styles.heading}>Stages</h2>

      <button className={`${styles.stage} ${currentStage === -1 ? styles.stageCurrent : ''}`} onClick={() => actions.selectStage(-1)}>
        <span className={styles.mark}>◆</span> Site
      </button>
      {currentStage === -1 && (
        <div className={styles.stageBody}>
          <SettingField
            field={{ key: 'size', label: 'Site size', type: 'number', min: 5000, max: 60000, step: 1000, default: DEFAULT_SITE_SIZE, unit: 'm' }}
            value={doc.site.size}
            onChange={(v, k) => actions.setSite({ size: v as number }, k)}
          />
          <label className={styles.field}>
            <span className={styles.fieldLabel}>Seed</span>
            <input
              className={styles.seed} inputMode="numeric"
              value={seedText ?? String(doc.seed)}
              onChange={e => setSeedText(e.target.value)}
              onBlur={() => {
                const n = Number(seedText);
                if (seedText !== null && Number.isInteger(n) && n >= 0) actions.setSite({ seed: n >>> 0 });
                setSeedText(null);
              }}
              onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
            />
          </label>
          <div className={styles.field}>
            <span className={styles.fieldLabel} title="Names often borrow these words">Name stems</span>
            <button className={styles.small} title="Draw a fresh set" onClick={() => actions.setSite({ stems: drawStems(createRng(Math.floor(Math.random() * 2 ** 32))) })}>Reroll</button>
            <div className={styles.chips}>
              {naming.stems.map(st => (
                <button key={st} className={styles.chip} title="Remove" onClick={() => actions.setSite({ stems: naming.stems.filter(x => x !== st) })}>{st} ×</button>
              ))}
              <input
                className={styles.chipInput} placeholder="add…" value={stemText}
                onChange={e => setStemText(e.target.value)}
                onKeyDown={e => {
                  const w = stemText.trim();
                  if (e.key !== 'Enter' || !w) return;
                  if (!naming.stems.includes(w)) actions.setSite({ stems: [...naming.stems, w] });
                  setStemText('');
                }}
              />
            </div>
          </div>
          <SettingField
            field={{ key: 'familiarity', label: 'Familiarity', type: 'number', min: 0, max: 1, step: 0.05, default: DEFAULT_FAMILIARITY, help: 'How often names borrow a neighbour\'s or the city\'s stems rather than something unrelated' }}
            value={naming.familiarity}
            onChange={(v, k) => actions.setSite({ familiarity: v as number }, k)}
          />
        </div>
      )}

      {STAGES.map((stage, i) => {
        const generated = i <= doc.generatedThrough;
        const field = (f: Field) => (
          <div key={f.key} className={f.key in doc.parameters ? styles.declared : undefined}>
            {/* a range or a selection is set in the whole city's inspector */}
            {isSeveral(doc.parameters[f.key])
              ? <button className={styles.link} onClick={() => actions.selectNode(doc.tree.id)}>{told(f.key, doc.parameters[f.key])}</button>
              : <SettingField field={f} value={doc.parameters[f.key]} onChange={(v, k) => actions.declare(doc.tree.id, f.key, v, k)} />}
            {f.key in doc.parameters && <button className={styles.clear} title="Back to the default" onClick={() => actions.declare(doc.tree.id, f.key, undefined)}>×</button>}
          </div>
        );
        return (
          <div key={stage.id}>
            <button
              className={`${styles.stage} ${currentStage === i ? styles.stageCurrent : ''}`}
              disabled={!generated}
              onClick={() => actions.selectStage(i)}
            >
              <span className={styles.mark}>{currentStage === i ? '●' : mark(i)}</span> {i + 1} {stage.title}
            </button>
            {currentStage === i && generated && (
              <div className={styles.stageBody}>
                {stage.settings.filter(f => !f.group).map(field)}
                {[...new Set(stage.settings.flatMap(f => (f.group ? [f.group] : [])))].map(g => (
                  <details key={g} className={styles.group}>
                    <summary>{g}</summary>
                    {stage.settings.filter(f => f.group === g).map(field)}
                  </details>
                ))}
                <div className={styles.row}>
                  <button className={styles.small} onClick={() => actions.reroll(i)}>Reroll</button>
                  {i < doc.generatedThrough && (
                    <button className={styles.small} onClick={() => actions.clearAfter(i)}>Clear after this</button>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      })}

      {doc.generatedThrough < STAGES.length - 1 && (
        <button className={styles.primary} onClick={actions.nextStage}>
          Next ▸ {STAGES[doc.generatedThrough + 1].title}
        </button>
      )}
    </aside>
  );
}
