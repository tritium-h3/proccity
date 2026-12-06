// The template bench: one template on a sample lot. On the right, its derivation as a tree (hover
// a node to outline its shape, click to select it); on the left, the selected piece: the whole
// description (parameters, footprint, context) at the root, else that piece's context and the
// parameters its rule reads. A grid of variants draws every parameter, or one choice only.
// Everything is in the URL.

import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { SettingValue, Settings } from '../doc/types.js';
import { SettingField } from '../editor/SettingField.js';
import editor from '../editor/editor.module.css';
import { build, derive, nodes, type DerivationNode } from '../templates/derive.js';
import { checkContext, checkFootprint, sideLength } from '../templates/footprint.js';
import { activeParams, checkParams, defaultParams, drawParams } from '../templates/params.js';
import { templateById, TEMPLATES } from '../templates/registry.js';
import { ENTRANCE_KINDS, OUTSIDE_FACINGS, type Context, type Entrance, type Model, type Template } from '../templates/types.js';
import { createBenchScene, type BenchItem, type BenchScene } from './benchScene.js';
import { benchRng, decode, encode, fit, footprintFields, footprintOf, initialState, PRESETS, variants, VIEWS, type BenchState } from './state.js';
import { NodePanel, ParamFields, TreeView, nodeAt } from './Derivation.js';
import styles from './bench.module.css';

const label = (t: Template, p: Settings) =>
  activeParams(t.params, p).map(f => `${f.label.toLowerCase()} ${p[f.key]}${f.type === 'number' && f.unit ? f.unit : ''}`).join(' · ');

export function Bench() {
  const [s, setRaw] = useState<BenchState>(() => decode(window.location.search));
  // Every change keeps the footprint within what the template can be built on.
  const setS = (f: (x: BenchState) => BenchState) => setRaw(x => fit(f(x)));
  const viewRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<BenchScene | null>(null);
  const [backend, setBackend] = useState('');
  const t = templateById(s.template) ?? TEMPLATES[0];
  const fp = footprintOf(s);

  useEffect(() => { window.history.replaceState(null, '', encode(s)); }, [s]);

  // Build: the one model, or the variants. Problems are shown, not thrown.
  const built = useMemo(() => {
    const ctx = s.context;
    const problem = checkParams(t.params, s.params) ?? checkFootprint(fp) ?? checkContext(ctx, fp) ?? t.validate?.(s.params, fp, ctx) ?? null;
    const input = (params: Settings) => ({ footprint: fp, context: ctx, params, plinth: s.plinth });
    if (s.grid) {
      const { params, skipped } = variants(t, fp, ctx, s.draw, 12, s.params, s.vary);
      const span = Math.max(s.width, s.depth) + 24, cols = 4;
      const items = params.map((p, i): Omit<BenchItem, 'label'> & { params: Settings } => ({
        params: p, model: build(t, input(p)), footprint: fp, context: ctx, plinth: s.plinth,
        at: [((i % cols) - (cols - 1) / 2) * span, (Math.floor(i / cols) - 1) * span],
      }));
      return { problem: params.length ? null : problem ?? 'no variant can be built on this footprint', items, skipped, ms: 0, triangles: items.reduce((n, it) => n + it.model.colours.length, 0), raw: 0, tree: null };
    }
    // Refused: still show the lot and the footprint, with the reason over the view.
    const empty: Model = { positions: new Float32Array(0), colours: new Uint32Array(0), materials: new Uint8Array(0) };
    if (problem) return { problem, items: [{ params: s.params, model: empty, footprint: fp, context: ctx, plinth: s.plinth, at: [0, 0] as [number, number] }], skipped: 0, ms: 0, triangles: 0, raw: 0, tree: null };
    const t0 = performance.now();
    let d = derive(t, input(s.params));
    const reps = Math.max(1, Math.min(200, Math.floor(20 / Math.max(0.01, performance.now() - t0))));
    const t1 = performance.now();
    for (let i = 0; i < reps; i++) d = derive(t, input(s.params));
    const ms = (performance.now() - t1) / reps;
    return { problem: null, items: [{ params: s.params, model: d.model, footprint: fp, context: ctx, plinth: s.plinth, at: [0, 0] as [number, number] }], skipped: 0, ms, triangles: d.model.colours.length, raw: d.raw.colours.length, tree: d.tree };
    // fp derives from s
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.template, s.params, s.width, s.depth, s.skew, s.context, s.plinth, s.grid, s.draw, s.vary]);

  // The rules in the order they first appear, with the shapes each made.
  const rules = useMemo(() => {
    const out = new Map<string, DerivationNode[]>();
    if (built.tree) for (const n of nodes(built.tree)) out.set(n.rule, [...(out.get(n.rule) ?? []), n]);
    return [...out];
  }, [built]);
  const selected = built.tree ? nodeAt(built.tree, s.node) : null;
  const showSelected = () => sceneRef.current?.highlight(selected && selected !== built.tree ? [selected.shape] : null);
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

  // The camera stays where the user put it while parameters and the footprint change; it's
  // pointed at the scene again only when the scene is a different one (another template, the
  // variants on or off) or a view button is pressed.
  const shown = useRef('');
  useEffect(() => {
    const scene = `${s.template}|${s.grid}`;
    sceneRef.current?.show(built.items.map((it, i) => ({
      ...it,
      label: s.grid ? { text: String(i + 1), onClick: () => setS(x => ({ ...x, params: it.params, grid: false })) } : undefined,
    })), shown.current !== scene);
    shown.current = scene;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [built]);

  const chooseTemplate = (id: string) => {
    const nt = templateById(id);
    if (nt) setS(x => ({ ...initialState(nt), context: x.context, plinth: x.plinth, view: x.view }));
  };
  const setParam = (k: string, v: SettingValue) => setS(x => ({ ...x, params: { ...x.params, [k]: v } }));
  const redraw = (key: string) => setS(x => ({ ...x, params: drawParams(t.params, benchRng(Math.floor(Math.random() * 1e9)), x.params, new Set([key])) }));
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
          <span className={editor.fieldLabel}>Template</span>
          <select value={s.template} onChange={e => chooseTemplate(e.target.value)}>
            {TEMPLATES.map(x => <option key={x.id} value={x.id}>{x.title}</option>)}
          </select>
        </label>
        <p className={styles.meta}>{t.id} · version {t.version} · {t.category}</p>

        {selected && selected !== built.tree && !s.grid ? (
          <NodePanel node={selected} template={t} params={s.params} onParam={setParam} onRedraw={redraw}
            onVary={key => setS(x => ({ ...x, grid: true, vary: key }))} onSelect={node => setS(x => ({ ...x, node }))} path={s.node} />
        ) : (<>
        <h2 className={styles.h2}>Parameters</h2>
        {s.grid && <p className={styles.note}>Showing variants{s.vary ? ` of ${s.vary} only` : ''}: click a label to edit it.</p>}
        <ParamFields schema={t.params} values={s.params} onChange={setParam} />
        <div className={editor.row}>
          <button className={editor.small} onClick={() => setS(x => ({ ...x, params: defaultParams(t.params) }))}>Defaults</button>
        </div>

        <h2 className={styles.h2}>Footprint</h2>
        {footprintFields(t, s.params).map(f => <SettingField key={f.key} field={f} value={s[f.key as 'width']} onChange={v => setFootprint(f.key, v)} />)}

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
              ? <p>{built.items.length} variants · {built.triangles.toLocaleString()} triangles{built.skipped ? ` · ${built.skipped} draws couldn't be built` : ''} · draw {s.draw}</p>
              : <p>{built.triangles.toLocaleString()} triangles ({built.raw.toLocaleString()} as derived) · built in {built.ms < 0.1 ? built.ms.toFixed(3) : built.ms.toFixed(2)} ms</p>}
          {backend && <p className={styles.meta}>{backend}</p>}
        </div>
        {s.grid && built.items.length > 0 && (
          <ol className={styles.variants}>
            {built.items.map((it, i) => (
              <li key={i}><button onClick={() => setS(x => ({ ...x, params: it.params, grid: false }))}>{label(t, it.params)}</button></li>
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
        {built.tree ? (<>
          <TreeView root={built.tree} template={t} params={s.params} selected={s.node} onSelect={node => setS(x => ({ ...x, node }))}
            onHover={n => (n ? sceneRef.current?.highlight([n.shape]) : showSelected())} />
          <h2 className={styles.h2}>Rules</h2>
          <ul className={styles.rules} onMouseLeave={showSelected}>
            {rules.map(([rule, ns]) => (
              <li key={rule} onMouseEnter={() => sceneRef.current?.highlight(ns.map(n => n.shape))}>
                <span>{rule}</span><span className={styles.meta}>{ns.length}{ns[0].children.length ? '' : ` · ${ns.reduce((n, x) => n + x.tris[1] - x.tris[0], 0)} ▲`}</span>
              </li>
            ))}
          </ul>
        </>) : <p className={styles.meta}>{s.grid ? 'Pick a variant to see its derivation.' : 'Nothing derived.'}</p>}
      </aside>
    </div>
  );
}

