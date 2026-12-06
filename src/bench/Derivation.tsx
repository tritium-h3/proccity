// The derivation in the bench: the tree (right) and the selected piece's panel (left). Nodes are
// named by their child indices from the root ('' is the root, '0.2' its first child's third).

import { Fragment, useState } from 'react';
import type { SettingValue, Settings } from '../doc/types.js';
import { SettingField } from '../editor/SettingField.js';
import editor from '../editor/editor.module.css';
import type { DerivationNode } from '../templates/derive.js';
import { allParams, type Alternative, type ChoiceParam, type Param } from '../templates/params.js';
import { area, sideAxes } from '../templates/shape.js';
import type { AttrValue, Template } from '../templates/types.js';
import styles from './bench.module.css';

export function nodeAt(root: DerivationNode, path: string): DerivationNode | null {
  let n: DerivationNode | undefined = root;
  for (const k of path ? path.split('.') : []) n = n?.children[Number(k)];
  return n ?? null;
}

const join = (path: string, i: number) => (path ? `${path}.${i}` : String(i));

/** The choice a rule makes (a choice rule) and the one it was chosen by (an alternative). */
function choiceOf(t: Template, rule: string): ChoiceParam | null {
  const r = t.rules[rule];
  if (!r || typeof r === 'function') return null;
  const f = allParams(t.params).find(x => x.key === r.choose);
  return f?.type === 'choice' ? f : null;
}
function alternativeOf(t: Template, rule: string): Alternative | null {
  for (const f of allParams(t.params)) if (f.type === 'choice') {
    const o = f.options.find(x => x.value === rule && t.rules[x.value]);
    if (o && Object.values(t.rules).some(r => typeof r !== 'function' && r.choose === f.key)) return o;
  }
  return null;
}

const subtreeTris = (n: DerivationNode): number => n.children.length ? n.children.reduce((t, c) => t + subtreeTris(c), 0) : n.tris[1] - n.tris[0];

export function TreeView({ root, template, params, selected, onSelect, onHover }: {
  root: DerivationNode; template: Template; params: Settings; selected: string;
  onSelect(path: string): void; onHover(n: DerivationNode | null): void;
}) {
  // Open: the first two levels, and the way down to the selection.
  const [open, setOpen] = useState<Set<string>>(() => new Set(['']));
  const [shut, setShut] = useState<Set<string>>(() => new Set());
  const isOpen = (path: string, depth: number) => !shut.has(path) && (open.has(path) || depth < 2 || selected === path || selected.startsWith(`${path}.`));
  const toggle = (path: string, depth: number) => {
    if (isOpen(path, depth)) { setShut(x => new Set(x).add(path)); setOpen(x => { const y = new Set(x); y.delete(path); return y; }); }
    else { setOpen(x => new Set(x).add(path)); setShut(x => { const y = new Set(x); y.delete(path); return y; }); }
  };
  const row = (n: DerivationNode, path: string, depth: number): React.ReactNode => {
    const choice = choiceOf(template, n.rule), o = n.children.length > 0 && isOpen(path, depth);
    return (
      <Fragment key={path}>
        <li className={`${styles.node} ${selected === path ? styles.picked : ''}`} style={{ paddingLeft: 4 + depth * 12 }}
          onMouseEnter={() => onHover(n)} onClick={() => onSelect(path)}>
          <button className={styles.twist} disabled={!n.children.length} onClick={e => { e.stopPropagation(); toggle(path, depth); }}>
            {n.children.length ? (o ? '▾' : '▸') : ''}
          </button>
          <span className={choice ? styles.choice : n.rule === 'void' ? styles.idle : ''}>{n.rule}{choice ? ` ⟨${String(params[choice.key])}⟩` : ''}</span>
          <span className={styles.meta}>{n.children.length ? `${n.children.length} · ` : ''}{subtreeTris(n) || ''}{subtreeTris(n) ? ' ▲' : ''}</span>
        </li>
        {o && n.children.map((c, i) => row(c, join(path, i), depth + 1))}
      </Fragment>
    );
  };
  return <ul className={styles.treeList} onMouseLeave={() => onHover(null)}>{row(root, '', 0)}</ul>;
}

const fmt = (v: AttrValue) => Array.isArray(v) ? v.map(x => +x.toFixed(2)).join(', ') : typeof v === 'number' ? String(+v.toFixed(3)) : String(v);
const m = (v: number) => `${+v.toFixed(2)} m`;

export function NodePanel({ node, path, template: t, params, onParam, onRedraw, onVary, onSelect }: {
  node: DerivationNode; path: string; template: Template; params: Settings;
  onParam(k: string, v: SettingValue): void; onRedraw(key: string): void; onVary(key: string): void; onSelect(path: string): void;
}) {
  const s = node.shape, choice = choiceOf(t, node.rule), alt = alternativeOf(t, node.rule);
  // The way down from the root, each step selectable.
  let root = node;
  while (root.parent) root = root.parent;
  const steps = path ? path.split('.') : [];
  const way = [{ rule: root.rule, path: '' }, ...steps.map((_, i) => { const p = steps.slice(0, i + 1).join('.'); return { rule: nodeAt(root, p)!.rule, path: p }; })];
  // Attributes: set here, then those inherited (nearest setter first).
  const attrs: { key: string; value: AttrValue; from: string | null }[] = Object.entries(node.attrs).map(([key, value]) => ({ key, value, from: null }));
  for (let x = node.parent; x; x = x.parent) for (const [key, value] of Object.entries(x.attrs))
    if (!attrs.some(a => a.key === key)) attrs.push({ key, value, from: x.parent ? x.rule : t.start });
  return (
    <>
      <div className={editor.row}><button className={editor.small} onClick={() => onSelect('')}>← Description</button></div>
      <p className={styles.way}>
        {way.map((w, i) => <Fragment key={i}>{i > 0 && ' › '}<button onClick={() => onSelect(w.path)}>{w.rule}</button></Fragment>)}
      </p>

      <h2 className={styles.h2}>Piece</h2>
      <p className={styles.meta}>{s.poly.length} sides · {+area(s.poly).toFixed(2)} m² · {m(s.low)} to {m(s.high)} · {node.children.length} children</p>

      {(choice || alt?.params?.length) && <h2 className={styles.h2}>{choice ? `Choice: ${choice.label.toLowerCase()}` : `Parameters of ${node.rule}`}</h2>}
      {choice && (<>
        <ParamFields schema={[choice]} values={params} onChange={onParam} />
        <div className={editor.row}>
          <button className={editor.small} onClick={() => onRedraw(choice.key)}>Draw again</button>
          <button className={editor.small} onClick={() => onVary(choice.key)}>Variants of this</button>
        </div>
      </>)}
      {!choice && alt?.params?.length ? <ParamFields schema={alt.params} values={params} onChange={onParam} /> : null}

      <h2 className={styles.h2}>Sides</h2>
      <table className={styles.sides}>
        <thead><tr><th>#</th><th>faces</th><th>at</th><th>long</th></tr></thead>
        <tbody>
          {s.sides.map((x, i) => (
            <Fragment key={i}>
              <tr className={x.facing === 'inside' ? styles.idle : ''}>
                <td>{i + 1}</td><td>{x.facing}</td><td>{x.facing === 'inside' ? '' : +x.distance.toFixed(2)}</td><td>{+sideAxes(s.poly, i).L.toFixed(2)}</td>
              </tr>
              {x.entrances.map((e, k) => (
                <tr key={k} className={styles.sub}><td /><td colSpan={3}>{e.kind}{e.main ? ' (main)' : ''} {+e.left.toFixed(2)}–{+e.right.toFixed(2)} m, {+e.low.toFixed(2)}–{+e.high.toFixed(2)} up</td></tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>

      <h2 className={styles.h2}>Attributes</h2>
      {attrs.length ? (
        <table className={styles.sides}>
          <tbody>
            {attrs.map(a => (
              <tr key={a.key} className={a.from ? styles.idle : ''}><td>{a.key}</td><td>{fmt(a.value)}</td><td>{a.from ? `from ${a.from}` : 'set here'}</td></tr>
            ))}
          </tbody>
        </table>
      ) : <p className={styles.meta}>none</p>}
    </>
  );
}

/** A parameter tree's active fields: each choice followed, indented, by its alternative's own. */
export function ParamFields({ schema, values, onChange }: { schema: Param[]; values: Settings; onChange(k: string, v: SettingValue): void }) {
  return (
    <>
      {schema.map(f => (
        <Fragment key={f.key}>
          <SettingField field={f} value={values[f.key]} onChange={v => onChange(f.key, v)} />
          {f.type === 'choice' && (() => {
            const alt = f.options.find(o => o.value === values[f.key]);
            return alt?.params?.length ? <div className={styles.nested}><ParamFields schema={alt.params} values={values} onChange={onChange} /></div> : null;
          })()}
        </Fragment>
      ))}
    </>
  );
}
