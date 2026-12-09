// The bench: one structure, from its starting level, on a sample lot. On the right, its derivation as a tree (hover
// a node to outline its shape, click to select it), under the lot it's given; on the left, the
// selection: the lot (the top-level context: building type, footprint, height, sides, entrances),
// else that piece's context and the decisions its rule made, each editable among its candidates. A grid of variants
// draws every decision, or those at one node and below. Everything is in the URL.

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { SettingValue } from '../doc/types.js';
import { SettingField } from '../editor/SettingField.js';
import editor from '../editor/editor.module.css';
import { derive, Refusal, type Derivation, type DerivationNode } from '../levels/derive.js';
import { checkContext, checkFootprint, sideLength } from '../levels/footprint.js';
import { startOf, STARTS } from '../levels/library.js';
import { ENTRANCE_KINDS, OUTSIDE_FACINGS, type Context, type Decision, type Decisions, type Entrance, type Model } from '../levels/types.js';
import { groundOf } from '../levels/layout.js';
import { createBenchScene, type BenchItem, type BenchScene } from './benchScene.js';
import { firstMaking, GivenEditor, NodePanel, TreeView, nodeAt } from './Derivation.js';
import { benchRng, decisionsBelow, decode, encode, fit, footprintFields, footprintOf, initialState, LOT, PRESETS, redraw, variants, VIEWS, type BenchState, type Lot } from './state.js';
import styles from './bench.module.css';

const summary = (d: Decisions) => Object.entries(d).map(([k, v]) => `${k.slice(k.indexOf('.') + 1)} ${v}`).join(' · ');
const empty: Model = { positions: new Float32Array(0), colours: new Uint32Array(0), materials: new Uint8Array(0) };
const freshSeed = () => Math.floor(Math.random() * 1e9);

export function Bench() {
  const [s, setRaw] = useState<BenchState>(() => decode(window.location.search));
  // Every change keeps the footprint within the starting level's ranges.
  const setS = (f: (x: BenchState) => BenchState) => setRaw(x => fit(f(x)));
  const viewRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BenchScene | null>(null);
  const [backend, setBackend] = useState('');
  const t = startOf(s.start) ?? STARTS[0];
  const fp = footprintOf(s);
  const lot: Lot = { footprint: fp, context: s.context, height: s.height, plinth: s.plinth, given: s.given };

  useEffect(() => { window.history.replaceState(null, '', encode(s)); }, [s]);

  // The derivation from the stored decisions (the rest at their fallbacks), and the variants.
  // Problems are shown, not thrown.
  const built = useMemo(() => {
    const at = [0, 0] as [number, number], ctx = s.context;
    const one = (model: Model): Omit<BenchItem, 'label'> & { decisions: Decisions } => ({ decisions: s.decisions, model, footprint: fp, context: ctx, plinth: s.plinth, at, lot: t.category === 'lot' });
    const fail = (problem: string) => ({ problem, items: [one(empty)], skipped: 0, ms: 0, triangles: 0, raw: 0, d: null as Derivation | null });
    const problem = (t.check ?? checkFootprint)(fp) ?? checkContext(ctx, fp);
    if (problem) return fail(problem);
    const t0 = performance.now();
    let d: Derivation;
    try { d = derive(t.level, { ...lot, decisions: s.decisions }); } catch (e) {
      if (e instanceof Refusal) return fail(`refused at ${e.rule}: ${e.reason}`);
      throw e;
    }
    if (s.grid) {
      const base = s.vary ? nodeAt(d.tree, s.vary) : null;
      const { decisions, skipped } = variants(t, lot, s.draw, 12, d.decisions, base ? decisionsBelow(base) : undefined);
      const span = Math.max(s.width, s.depth) + 24, cols = 4;
      const items = decisions.map((dec, i) => ({
        ...((v: Derivation) => ({ model: v.model, ground: groundOf(v.tree) }))(derive(t.level, { ...lot, decisions: dec })),
        decisions: dec, footprint: fp, context: ctx, plinth: s.plinth, lot: t.category === 'lot',
        at: [((i % cols) - (cols - 1) / 2) * span, (Math.floor(i / cols) - 1) * span] as [number, number],
      }));
      return { problem: items.length ? null : 'no variant can be built here', items, skipped, ms: 0, triangles: items.reduce((n, it) => n + it.model.colours.length, 0), raw: 0, d };
    }
    const reps = Math.max(1, Math.min(200, Math.floor(20 / Math.max(0.01, performance.now() - t0))));
    const t1 = performance.now();
    for (let i = 0; i < reps; i++) d = derive(t.level, { ...lot, decisions: s.decisions });
    const ms = (performance.now() - t1) / reps;
    return { problem: null, items: [{ ...one(d.model), decisions: d.decisions, ground: groundOf(d.tree) }], skipped: 0, ms, triangles: d.model.colours.length, raw: d.raw.colours.length, d };
    // fp and lot derive from s
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.start, s.width, s.depth, s.skew, s.height, s.context, s.plinth, s.decisions, s.given, s.grid, s.draw, s.vary]);

  const tree = built.d?.tree ?? null;
  const selected = tree && s.node !== LOT ? nodeAt(tree, s.node) : null;
  /** The level that made a decision, where it isn't the level it's named for. */
  const madeAt = (name: string) => {
    const p = tree ? firstMaking(tree, name) : null, by = p !== null && tree ? nodeAt(tree, p)?.rule : undefined;
    return by && by !== name.slice(0, name.indexOf('.')) ? `at ${by}` : '';
  };
  const showSelected = () => sceneRef.current?.highlight(selected && selected !== tree && !s.grid ? [selected.shape] : null);
  useEffect(showSelected); // after every render: the scene may have been rebuilt

  useEffect(() => {
    if (!viewRef.current) return;
    const scene = createBenchScene(viewRef.current);
    scene.setView(s.view); // the URL's view, for the first framing
    sceneRef.current = scene;
    void scene.ready.then(setBackend);
    return () => { scene.dispose(); sceneRef.current = null; };
    // once, on mount: later views come from the buttons
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The camera stays where the user put it while the lot and decisions change; it's pointed at the
  // scene again only when the scene is a different one (another starting level, the variants on or off)
  // or a view button is pressed.
  const shown = useRef('');
  useEffect(() => {
    const scene = `${s.start}|${s.grid}`;
    sceneRef.current?.show(built.items.map((it, i) => ({
      ...it,
      label: s.grid ? { text: String(i + 1), onClick: () => setS(x => ({ ...x, decisions: it.decisions, grid: false })) } : undefined,
    })), shown.current !== scene);
    shown.current = scene;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built]);

  const chooseStart = (level: string) => {
    const nt = startOf(level);
    if (nt) setS(x => ({ ...initialState(nt), context: x.context, plinth: x.plinth, view: x.view }));
  };
  const setDecision = (key: string, v: Decision) => setS(x => ({ ...x, decisions: { ...x.decisions, [key]: v } }));
  /** Draw a node's decisions and those below it again (all of them at the root). */
  const drawAgain = (n: DerivationNode | null) => {
    const d = redraw(t, lot, benchRng(freshSeed()), built.d?.decisions ?? s.decisions, n ? decisionsBelow(n) : undefined);
    if (d) setS(x => ({ ...x, decisions: d }));
  };
  const setFootprint = (k: string, v: SettingValue) => setS(x => ({ ...x, [k]: Number(v) }));
  const setContext = (f: (c: Context) => Context) => setS(x => ({ ...x, context: f(x.context) }));
  const setSide = (i: number, change: Partial<Context['sides'][number]>) =>
    setContext(c => ({ ...c, sides: c.sides.map((x, k) => (k === i ? { ...x, ...change } : x)) }));
  const setEntrance = (i: number, change: Partial<Entrance>) =>
    setContext(c => ({ ...c, entrances: c.entrances.map((x, k) => (k === i ? { ...x, ...change } : x)) }));
  const addEntrance = () => setContext(c => {
    const L = sideLength(fp, 0), left = Math.max(0, Math.round((L / 2 - 0.5) * 100) / 100);
    return { ...c, entrances: [...c.entrances, { side: 0, left, right: Math.min(L, left + 1), low: 0, high: 2.1, kind: 'pedestrian', main: false }] };
  });
  const numIn = (value: number, onChange: (v: number) => void, step = 0.1, min = 0) => (
    <input type="number" className={styles.num} value={value} step={step} min={min} onChange={e => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(v); }} />
  );

  return (
    <div className={styles.bench}>
      <aside className={styles.panel}>
        <header className={styles.head}>
          <span className={editor.brand}>proccity bench</span>
          <a className={editor.small} href="./">← City</a>
        </header>

        <label className={editor.field}>
          <span className={editor.fieldLabel}>Start</span>
          <select value={s.start} onChange={e => chooseStart(e.target.value)}>
            {STARTS.map(x => <option key={x.level} value={x.level}>{x.title}</option>)}
          </select>
        </label>
        <p className={styles.meta}>level {t.level} · {t.category}</p>
        {s.grid && <p className={styles.note}>Showing variants{s.vary && selected ? ` of ${selected.rule} and below` : ''}: click a label to keep one.</p>}

        {selected && !s.grid ? (
          <NodePanel node={selected} path={s.node} onDecide={setDecision} onDrawAgain={() => drawAgain(selected)}
            onVary={() => setS(x => ({ ...x, grid: true, vary: x.node }))} onSelect={node => setS(x => ({ ...x, node }))} />
        ) : (<>
        <h2 className={styles.h2}>Lot</h2>
        {footprintFields(t).map(f => <SettingField key={f.key} field={f} value={s[f.key as 'width']} onChange={v => setFootprint(f.key, v)} />)}

            <h2 className={styles.h2}>Context</h2>
            <div className={editor.row}>
              {PRESETS.map(p => <button key={p.id} className={editor.small} onClick={() => setS(x => ({ ...x, context: p.make(footprintOf(x)) }))}>{p.label}</button>)}
            </div>
            <div className={styles.grid}>
              <span className={styles.gh}>Side</span><span className={styles.gh}>Faces</span><span className={styles.gh}>At (m)</span>
              {s.context.sides.map((x, i) => (
                <Fragment key={i}>
                  <span className={styles.gl}>{i + 1}</span>
                  <select value={x.facing} onChange={e => setSide(i, { facing: e.target.value as typeof x.facing })}>
                    {OUTSIDE_FACINGS.map(f => <option key={f} value={f}>{f}</option>)}
                  </select>
                  {numIn(x.distance, v => setSide(i, { distance: v }), 0.5)}
                </Fragment>
              ))}
            </div>
            <p className={styles.meta}>Side 1 runs along the width; a party wall is a neighbor at 0.</p>
            {s.context.entrances.map((e, i) => (
              <div key={i} className={styles.entrance}>
                <div className={styles.entranceHead}>
                  <span className={styles.gl}>Entrance {i + 1}</span>
                  <button className={editor.small} title="Remove" onClick={() => setContext(c => ({ ...c, entrances: c.entrances.filter((_, k) => k !== i) }))}>×</button>
                </div>
                <div className={editor.row}>
                  <select value={e.side} onChange={ev => setEntrance(i, { side: Number(ev.target.value) })}>
                    {[0, 1, 2, 3].map(k => <option key={k} value={k}>side {k + 1}</option>)}
                  </select>
                  <select value={e.kind} onChange={ev => setEntrance(i, { kind: ev.target.value as Entrance['kind'] })}>
                    {ENTRANCE_KINDS.map(k => <option key={k} value={k}>{k}</option>)}
                  </select>
                  <label className={styles.check}><input type="checkbox" checked={e.main} onChange={ev => setEntrance(i, { main: ev.target.checked })} />main</label>
                </div>
                <div className={styles.pairs}>
                  <span className={styles.gl}>left</span>{numIn(e.left, v => setEntrance(i, { left: v }))}
                  <span className={styles.gl}>right</span>{numIn(e.right, v => setEntrance(i, { right: v }))}
                  <span className={styles.gl}>low</span>{numIn(e.low, v => setEntrance(i, { low: v }))}
                  <span className={styles.gl}>high</span>{numIn(e.high, v => setEntrance(i, { high: v }))}
                </div>
              </div>
            ))}
            <div className={editor.row}><button className={editor.small} onClick={addEntrance}>+ Entrance</button></div>

        <h2 className={styles.h2}>Made above</h2>
        <p className={styles.meta}>Decisions the city would give this structure (a sub-district's house style): they win over the structure's own, and it refuses what it can't take.</p>
        <GivenEditor given={s.given} tree={tree} onChange={given => setS(x => ({ ...x, given }))} />

        <h2 className={styles.h2}>Decisions</h2>
        <p className={styles.meta}>Named for the level that uses them; click one to change it where it was made. Stored ones are marked •.</p>
        {built.d && (
          <table className={styles.sides}>
            <tbody>
              {Object.entries(built.d.decisions).map(([k, v]) => (
                <tr key={k} className={`${styles.link} ${k in s.decisions ? '' : styles.idle}`} onClick={() => { const p = tree && firstMaking(tree, k); if (p !== null) setS(x => ({ ...x, node: p })); }}>
                  <td>{k in s.decisions ? '•' : ''}</td><td>{k}</td><td>{String(v)}</td><td>{madeAt(k)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className={editor.row} style={{ marginTop: 6 }}>
          <button className={editor.small} onClick={() => drawAgain(null)}>Draw everything</button>
          <button className={editor.small} onClick={() => setS(x => ({ ...x, decisions: {} }))}>Fallbacks</button>
        </div>
        </>)}

        <h2 className={styles.h2}>View</h2>
        <div className={editor.row}>
          {VIEWS.map(v => (
            <button key={v} className={`${editor.small} ${s.view === v ? styles.on : ''}`} onClick={() => { setS(x => ({ ...x, view: v })); sceneRef.current?.setView(v); }}>{v[0].toUpperCase() + v.slice(1)}</button>
          ))}
        </div>
        <div className={editor.row} style={{ marginTop: 8 }}>
          <button className={`${editor.small} ${s.grid ? styles.on : ''}`} onClick={() => setS(x => ({ ...x, grid: !x.grid, vary: '' }))}>Variants</button>
          {s.grid && <button className={editor.small} onClick={() => setS(x => ({ ...x, draw: x.draw + 1 }))}>New draw</button>}
          {s.grid && s.vary && <button className={editor.small} onClick={() => setS(x => ({ ...x, vary: '' }))}>Vary everything</button>}
        </div>

        <div className={styles.stats}>
          {built.problem
            ? <p className={styles.problem}>Can't build: {built.problem}</p>
            : s.grid
              ? <p>{built.items.length} variants · {built.triangles.toLocaleString()} triangles{built.skipped ? ` · ${built.skipped} draws refused` : ''} · draw {s.draw}</p>
              : <p>{built.triangles.toLocaleString()} triangles ({built.raw.toLocaleString()} as derived) · built in {built.ms < 0.1 ? built.ms.toFixed(3) : built.ms.toFixed(2)} ms</p>}
          {backend && <p className={styles.meta}>{backend}</p>}
        </div>
        {s.grid && built.items.length > 0 && (
          <ol className={styles.variants}>
            {built.items.map((it, i) => (
              <li key={i}><button onClick={() => setS(x => ({ ...x, decisions: it.decisions, grid: false }))}>{summary(it.decisions)}</button></li>
            ))}
          </ol>
        )}
      </aside>
      <div className={styles.view}>
        <div className={styles.canvas} ref={viewRef} />
        {built.problem && <p className={styles.refused}>{t.title} can't be built here: {built.problem}</p>}
      </div>
      <aside className={styles.tree}>
        <h2 className={styles.h2}>Derivation</h2>
        {tree ? (<>
          <TreeView root={tree} selected={s.node} onSelect={node => setS(x => ({ ...x, node }))}
            onHover={n => (n ? sceneRef.current?.highlight([n.shape]) : showSelected())} />
        </>) : (<>
          <ul className={styles.treeList}><li className={`${styles.node} ${styles.picked}`}><span className={styles.twist} />lot</li></ul>
          <p className={styles.meta}>Nothing derived.</p>
        </>)}
      </aside>
    </div>
  );
}
