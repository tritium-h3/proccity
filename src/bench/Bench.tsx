// The template bench: one template on a sample lot, its parameters, footprint and side roles
// in a panel built from schemas, and a grid of variants. Everything is in the URL.

import { useEffect, useMemo, useRef, useState } from 'react';
import type { SettingValue, Settings } from '../doc/types.js';
import { SettingField } from '../editor/SettingField.js';
import editor from '../editor/editor.module.css';
import { checkFootprint, checkSides } from '../templates/footprint.js';
import { checkParams, defaultParams, templateById, TEMPLATES } from '../templates/registry.js';
import type { Model, Sides, Template } from '../templates/types.js';
import { createBenchScene, type BenchItem, type BenchScene } from './benchScene.js';
import { decode, encode, fit, footprintFields, footprintOf, initialState, SIDE_FIELDS, variants, VIEWS, type BenchState } from './state.js';
import styles from './bench.module.css';

const label = (t: Template, p: Settings) =>
  t.params.map(f => `${f.label.toLowerCase()} ${p[f.key]}${f.type === 'number' && f.unit ? f.unit : ''}`).join(' · ');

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
    const problem = checkParams(t.params, s.params) ?? checkFootprint(fp) ?? checkSides(s.sides) ?? t.validate?.(s.params, fp, s.sides) ?? null;
    if (s.grid) {
      const { params, skipped } = variants(t, fp, s.sides, s.draw);
      const span = Math.max(s.width, s.depth) + 24, cols = 4;
      const items = params.map((p, i): Omit<BenchItem, 'label'> & { params: Settings } => ({
        params: p, model: t.build({ footprint: fp, sides: s.sides, params: p, plinth: s.plinth }), footprint: fp, sides: s.sides, plinth: s.plinth,
        at: [((i % cols) - (cols - 1) / 2) * span, (Math.floor(i / cols) - 1) * span],
      }));
      return { problem: params.length ? null : problem ?? 'no variant can be built on this footprint', items, skipped, ms: 0, triangles: items.reduce((n, it) => n + it.model.colours.length, 0) };
    }
    // Refused: still show the lot and the footprint, with the reason over the view.
    const empty: Model = { positions: new Float32Array(0), colours: new Uint32Array(0), materials: new Uint8Array(0) };
    if (problem) return { problem, items: [{ params: s.params, model: empty, footprint: fp, sides: s.sides, plinth: s.plinth, at: [0, 0] as [number, number] }], skipped: 0, ms: 0, triangles: 0 };
    const t0 = performance.now();
    let model: Model = t.build({ footprint: fp, sides: s.sides, params: s.params, plinth: s.plinth });
    const reps = Math.max(1, Math.min(200, Math.floor(20 / Math.max(0.01, performance.now() - t0))));
    const t1 = performance.now();
    for (let i = 0; i < reps; i++) model = t.build({ footprint: fp, sides: s.sides, params: s.params, plinth: s.plinth });
    const ms = (performance.now() - t1) / reps;
    return { problem: null, items: [{ params: s.params, model, footprint: fp, sides: s.sides, plinth: s.plinth, at: [0, 0] as [number, number] }], skipped: 0, ms, triangles: model.colours.length };
    // fp derives from s
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.template, s.params, s.width, s.depth, s.skew, s.sides, s.plinth, s.grid, s.draw]);

  useEffect(() => {
    if (!viewRef.current) return;
    const scene = createBenchScene(viewRef.current);
    sceneRef.current = scene;
    void scene.ready.then(setBackend);
    return () => { scene.dispose(); sceneRef.current = null; };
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
    if (nt) setS(x => ({ ...initialState(nt), sides: x.sides, plinth: x.plinth, view: x.view }));
  };
  const setParam = (k: string, v: SettingValue) => setS(x => ({ ...x, params: { ...x.params, [k]: v } }));
  const setFootprint = (k: string, v: SettingValue) => setS(x => ({ ...x, [k]: Number(v) }));
  const setSide = (i: number, v: SettingValue) => setS(x => { const sides = [...x.sides] as Sides; sides[i] = v as Sides[number]; return { ...x, sides }; });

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

        <h2 className={styles.h2}>Parameters</h2>
        {s.grid && <p className={styles.note}>Showing variants: click a label to edit it.</p>}
        {t.params.map(f => <SettingField key={`${t.id}.${f.key}`} field={f} value={s.params[f.key]} onChange={v => setParam(f.key, v)} />)}
        <div className={editor.row}>
          <button className={editor.small} onClick={() => setS(x => ({ ...x, params: defaultParams(t.params) }))}>Defaults</button>
        </div>

        <h2 className={styles.h2}>Footprint</h2>
        {footprintFields(t, s.params).map(f => <SettingField key={f.key} field={f} value={s[f.key as 'width']} onChange={v => setFootprint(f.key, v)} />)}
        {SIDE_FIELDS.map((f, i) => <SettingField key={f.key} field={f} value={s.sides[i]} onChange={v => setSide(i, v)} />)}

        <h2 className={styles.h2}>View</h2>
        <div className={editor.row}>
          {VIEWS.map(v => (
            <button key={v} className={`${editor.small} ${s.view === v ? styles.on : ''}`} onClick={() => { setS(x => ({ ...x, view: v })); sceneRef.current?.setView(v); }}>{v[0].toUpperCase() + v.slice(1)}</button>
          ))}
        </div>
        <div className={editor.row} style={{ marginTop: 8 }}>
          <button className={`${editor.small} ${s.grid ? styles.on : ''}`} onClick={() => setS(x => ({ ...x, grid: !x.grid }))}>Variants</button>
          {s.grid && <button className={editor.small} onClick={() => setS(x => ({ ...x, draw: x.draw + 1 }))}>New draw</button>}
        </div>

        <div className={styles.stats}>
          {built.problem
            ? <p className={styles.problem}>Can't build: {built.problem}</p>
            : s.grid
              ? <p>{built.items.length} variants · {built.triangles.toLocaleString()} triangles{built.skipped ? ` · ${built.skipped} draws couldn't be built` : ''} · draw {s.draw}</p>
              : <p>{built.triangles.toLocaleString()} triangles · built in {built.ms < 0.1 ? built.ms.toFixed(3) : built.ms.toFixed(2)} ms</p>}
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
    </div>
  );
}
