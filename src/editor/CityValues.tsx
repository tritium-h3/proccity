// The whole city's variables (2027-01-01-working-through-stages-design.md, "The inspector, on the right"): every value set for all of it,
// by the stage that reads it, the one shown first and open. Each stays in its place when it's set, and is marked.

import { useEffect, useState } from 'react';
import { DEFAULT_SITE_SIZE } from '../doc/create.js';
import type { CityDoc } from '../doc/types.js';
import { pieceNames } from '../naming/nameOf.js';
import { drawStems } from '../naming/namer.js';
import { DEFAULT_FAMILIARITY, siteNaming } from '../naming/site.js';
import { groundHeightAt } from '../scene/view.js';
import { factsOf } from '../tour/facts.js';
import { worthALook, type Spot } from '../tour/worth.js';
import { createRng } from '../pipeline/seeds.js';
import { STAGES } from '../stages/index.js';
import { fieldsOf } from '../stages/values.js';
import type { Row } from './decisions.js';
import styles from './editor.module.css';
import { setAfter } from './history.js';
import type { CityEditor } from './useCityEditor.js';
import { Variable } from './Variable.js';

const finding = (text: string) => { const words = text.toLowerCase().split(/\s+/).filter(Boolean); return { any: words.length > 0, fits: (r: Pick<Row, 'entry'>) => { const s = `${r.entry.key} ${r.entry.label} ${r.entry.group ?? ''}`.toLowerCase(); return words.every(w => s.includes(w)); } }; };

export function CityValues({ doc, editor, rows, draw }: { doc: CityDoc; editor: CityEditor; rows: Row[]; draw(row: Row): React.ReactNode }) {
  const { currentStage, actions } = editor;
  const [text, setText] = useState(''), { any, fits } = finding(text);
  // (one that several stages read is listed with the one shown, else with the first)
  const shown = STAGES[currentStage], own = new Set(shown && fieldsOf(shown).map(f => f.key));
  const reader = (r: Row) => (own.has(r.entry.key) ? currentStage : STAGES.findIndex(s => fieldsOf(s).some(f => f.key === r.entry.key)));
  const fold = (name: string, mine: Row[], open: boolean, inside: React.ReactNode) => {
    const set = mine.filter(r => r.mine !== undefined).length;
    return <details key={`${name}|${open}|${any}`} className={styles.group} {...(open || any ? { open: true } : {})}><summary>{name}{set > 0 && <span className={styles.setCount}> • {set} set</span>}</summary>{inside}</details>;
  };
  const stage = (i: number) => {
    const mine = rows.filter(r => reader(r) === i && fits(r)), name = STAGES[i].title, later = i === currentStage ? setAfter(doc, i, STAGES).length : 0;
    if (!mine.length && i !== currentStage) return null;
    return fold(name, mine, i === currentStage, <>
      {mine.filter(r => !r.entry.group).map(draw)}
      {[...new Set(mine.flatMap(r => r.entry.group ?? []))].map(g => { const some = mine.filter(r => r.entry.group === g); return fold(g, some, false, some.map(draw)); })}
      {!mine.length && <p className={styles.muted}>{any ? 'Nothing by that name.' : 'Nothing to set here.'}</p>}
      {later > 0 && <button className={styles.small} title="What you set on the pieces of later stages is taken away" onClick={() => actions.clearAfter(i)}>Clear {later} set after this</button>}
    </>);
  };
  const site = <SiteValues key="site" doc={doc} editor={editor} open={currentStage < 0 || any} fits={fits} fold={fold} />;
  const worth = shown && <WorthALook key={shown.id} doc={doc} editor={editor} stage={shown.id} />;
  const order = [...STAGES.keys()].filter(i => i !== currentStage);
  return (
    <>
      <input className={styles.filter} type="search" placeholder={`Find among ${rows.length}…`} aria-label="Find a variable" value={text} onChange={e => setText(e.target.value)} />
      {!any && worth}
      {currentStage < 0 ? site : stage(currentStage)}
      {currentStage >= 0 && site}
      {order.map(stage)}
    </>
  );
}

/** A few places of this stage to go and see (`src/tour/worth.ts`), found a moment after the city is made. */
function WorthALook({ doc, editor, stage }: { doc: CityDoc; editor: CityEditor; stage: string }) {
  const { gaveUp, actions } = editor, [found, setFound] = useState<Spot[]>([]);
  useEffect(() => {
    const t = setTimeout(() => setFound(worthALook(factsOf(doc.tree, pieceNames(doc), (x, z) => groundHeightAt(doc.tree, x, z)), stage, gaveUp)), 400);
    return () => clearTimeout(t);
  }, [doc.tree, stage, gaveUp]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!found.length) return null;
  return (
    <details className={styles.group} open>
      <summary>Worth a look</summary>
      <ul className={styles.worth}>
        {found.map(({ why, name, on }) => (
          <li key={`${on.id}|${on.part ?? ''}|${why}`}><button onClick={() => { if (on.picked && !on.part) actions.pick({ nodeId: on.id, point: on.picked }); else actions.selectNode(on.id, on.part); }}><span>{name}</span><small>{why}</small></button></li>
        ))}
      </ul>
    </details>
  );
}

const SIZE: Row['entry'] = { key: 'site.size', label: 'Site size', help: 'how far across the city’s land is', type: 'number', min: 5000, max: 60000, step: 1000, default: DEFAULT_SITE_SIZE, unit: 'm' };
const SEED: Row['entry'] = { key: 'site.seed', label: 'Seed', help: 'what everything drawn at random is drawn from: another seed is another city', type: 'number', min: 0, max: 2 ** 32 - 1, step: 1 };
const FAMILIARITY: Row['entry'] = { key: 'site.familiarity', label: 'Familiarity', help: 'how often names borrow a neighbor’s or the city’s stems rather than something unrelated', type: 'number', min: 0, max: 1, step: 0.05, default: DEFAULT_FAMILIARITY };
const STEMS: Row['entry'] = { key: 'site.stems', label: 'Name stems', help: 'words the city’s names often borrow', type: 'text' };

/** What the city starts from, before any stage: kept on its site rather than among the parameters. */
function SiteValues({ doc, editor, open, fits, fold }: { doc: CityDoc; editor: CityEditor; open: boolean; fits(r: Pick<Row, 'entry'>): boolean; fold(name: string, mine: Row[], open: boolean, inside: React.ReactNode): React.ReactNode }) {
  const { setSite } = editor.actions, { stems, familiarity } = siteNaming(doc);
  const [details, setDetails] = useState<string | null>(null), [word, setWord] = useState('');
  const row = (entry: Row['entry'], value: number): Row => ({ entry, value, ...(entry.default !== undefined && value !== entry.default ? { source: 'here', mine: value } : { source: 'undeclared' }) });
  const draw = (r: Row, set: (v: number, drag?: string) => void) => fits(r) && (
    <Variable key={r.entry.key} row={r} open={details === r.entry.key} moves={false} answersOnly place={() => 'the whole city'} onSelect={() => {}}
      onToggle={() => setDetails(d => (d === r.entry.key ? null : r.entry.key))} onDeclare={(v, drag) => set(Number(v ?? r.entry.default), drag && `${r.entry.key}|${drag}`)} />
  );
  const size = row(SIZE, doc.site.size), known = row(FAMILIARITY, familiarity), seed = row(SEED, doc.seed), some = [size, seed, known].filter(fits);
  if (!some.length && !fits({ entry: STEMS })) return null;
  return fold('Site', some, open, <>
    {draw(size, (v, k) => setSite({ size: v }, k))}
    {draw(seed, (v, k) => setSite({ seed: v >>> 0 }, k))}
    {draw(known, (v, k) => setSite({ familiarity: v }, k))}
    {fits({ entry: STEMS }) && (
      <div className={styles.variable}>
        <div className={styles.varHead}>
          <span className={styles.varName} title={`${STEMS.label}: ${STEMS.help}`}>{STEMS.key}</span><span />
          <button className={styles.clear} title="Draw a fresh set" aria-label="Draw a fresh set of name stems" onClick={() => setSite({ stems: drawStems(createRng(Math.floor(Math.random() * 2 ** 32))) })}>⟳</button>
        </div>
        <div className={styles.chips}>
          {stems.map(st => <button key={st} className={styles.chip} title="Remove" onClick={() => setSite({ stems: stems.filter(x => x !== st) })}>{st} ×</button>)}
          <input className={styles.chipInput} placeholder="add…" aria-label="Add a name stem" value={word} onChange={e => setWord(e.target.value)}
            onKeyDown={e => {
              const w = word.trim();
              if (e.key !== 'Enter' || !w) return;
              if (!stems.includes(w)) setSite({ stems: [...stems, w] });
              setWord('');
            }} />
        </div>
      </div>
    )}
  </>);
}
