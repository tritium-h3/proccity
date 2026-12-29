// The derivation in the bench: the tree (right) and the selected piece's panel (left). Nodes are
// named by their child indices from the root ('' is the root, '0.2' its first child's third). The
// tree hangs under the lot (`LOT`), the top-level context it was derived from.

import { Fragment, useState } from 'react';
import { SettingField } from '../editor/SettingField.js';
import editor from '../editor/editor.module.css';
import { LEVELS } from '../levels/library.js';
import { makerOf, nodes, type Decided, type DerivationNode } from '../levels/derive.js';
import { area, sideAxes } from '../levels/shape.js';
import type { AttrValue, Candidates, Decision, Decisions } from '../levels/types.js';
import styles from './bench.module.css';
import { LOT, parseDecision } from './state.js';

export function nodeAt(root: DerivationNode, path: string): DerivationNode | null {
  let n: DerivationNode | undefined = root;
  for (const k of path ? path.split('.') : []) n = n?.children[Number(k)];
  return n ?? null;
}

/** The first node, depth first, that made a decision (not only checked one made above): where to
 *  change it. */
export function firstMaking(root: DerivationNode, qkey: string): string | null {
  const walk = (n: DerivationNode, path: string): string | null => {
    if (n.decided.some(d => d.name === qkey && !d.above)) return path;
    for (let i = 0; i < n.children.length; i++) { const p = walk(n.children[i], join(path, i)); if (p !== null) return p; }
    return null;
  };
  return walk(root, '');
}

const join = (path: string, i: number) => (path ? `${path}.${i}` : String(i));

const isChoice = (rule: string) => typeof LEVELS[rule] === 'object';

/** A node's path from the root. */
export function pathOf(n: DerivationNode): string {
  const out: number[] = [];
  for (let x = n; x.parent; x = x.parent) out.unshift(x.parent.children.indexOf(x));
  return out.join('.');
}

const subtreeTris = (n: DerivationNode): number => n.children.length ? n.children.reduce((t, c) => t + subtreeTris(c), 0) : n.tris[1] - n.tris[0];

export function TreeView({ root, selected, onSelect, onHover }: {
  root: DerivationNode; selected: string;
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
    const choice = isChoice(n.rule), o = n.children.length > 0 && isOpen(path, depth);
    return (
      <Fragment key={path}>
        <li className={`${styles.node} ${selected === path ? styles.picked : ''}`} style={{ paddingLeft: 4 + (depth + 1) * 12 }}
          onMouseEnter={() => onHover(n)} onClick={() => onSelect(path)}>
          <button className={styles.twist} disabled={!n.children.length} onClick={e => { e.stopPropagation(); toggle(path, depth); }}>
            {n.children.length ? (o ? '▾' : '▸') : ''}
          </button>
          <span className={choice ? styles.choice : n.rule === 'void' ? styles.idle : ''}>{n.rule}{choice ? ` ⟨${String(n.attrs[`${n.rule}.form`])}⟩` : ''}{n.decided.some(d => !d.above && !d.name.endsWith('.form')) ? ' •' : ''}{n.attempts > 1 ? ` ↻${n.attempts}` : ''}</span>
          <span className={styles.meta}>{n.children.length ? `${n.children.length} · ` : ''}{subtreeTris(n) || ''}{subtreeTris(n) ? ' ▲' : ''}</span>
        </li>
        {o && n.children.map((c, i) => row(c, join(path, i), depth + 1))}
      </Fragment>
    );
  };
  return (
    <ul className={styles.treeList} onMouseLeave={() => onHover(null)}>
      <li className={`${styles.node} ${selected === LOT ? styles.picked : ''}`} style={{ paddingLeft: 4 }}
        onMouseEnter={() => onHover(null)} onClick={() => onSelect(LOT)}>
        <span className={styles.twist}>▾</span><span>lot</span><span className={styles.meta}>context</span>
      </li>
      {row(root, '', 0)}
    </ul>
  );
}

const fmt = (v: AttrValue) => Array.isArray(v) ? v.map(x => +x.toFixed(2)).join(', ') : typeof v === 'number' ? String(+v.toFixed(3)) : String(v);
const m = (v: number) => `${+v.toFixed(2)} m`;

/** One decision's control: its candidates (a list as a menu, a range as a slider). */
function DecisionField({ d, onDecide }: { d: Decided; onDecide(key: string, v: Decision): void }) {
  const key = d.name, c = d.candidates;
  const field = 'values' in c
    ? { key, label: d.name, type: 'choice' as const, default: String(d.value), options: c.values.map(x => ({ value: String(x.value), label: `${x.value}${c.values.length > 1 && x.weight !== undefined ? ` (${x.weight})` : ''}` })) }
    : { key, label: d.name, type: 'number' as const, min: c.min, max: c.max, step: c.step, default: Number(d.value) };
  return (
    <>
      <SettingField field={field} value={'values' in c ? String(d.value) : Number(d.value)} onChange={v => {
        if ('values' in c) onDecide(key, c.values.find(x => String(x.value) === v)?.value ?? String(v));
        else onDecide(key, Number(v));
      }} />
      {d.adjusted && <p className={styles.note}>adjusted: the stored value no longer fit</p>}
    </>
  );
}

/** A decision made above: shown, not editable here; a link to where it was made. */
function MadeAbove({ node, d, onSelect }: { node: DerivationNode; d: Decided; onSelect(path: string): void }) {
  const maker = makerOf(node, d.name);
  return (
    <p className={styles.meta}>
      {d.name} <b>{String(d.value)}</b>, made by{' '}
      {maker ? <button className={styles.inline} onClick={() => onSelect(pathOf(maker))}>{maker.rule}</button> : 'the lot'}
    </p>
  );
}

export function NodePanel({ node, path, onDecide, onDrawAgain, onVary, onSelect }: {
  node: DerivationNode; path: string;
  onDecide(key: string, v: Decision): void; onDrawAgain(): void; onVary(): void; onSelect(path: string): void;
}) {
  const s = node.shape;
  // The way down from the root, each step selectable.
  let root = node;
  while (root.parent) root = root.parent;
  const steps = path ? path.split('.') : [];
  const way = [{ rule: 'lot', path: LOT }, { rule: root.rule, path: '' }, ...steps.map((_, i) => { const p = steps.slice(0, i + 1).join('.'); return { rule: nodeAt(root, p)!.rule, path: p }; })];
  // Attributes: set here (decisions included), then those inherited (nearest setter first).
  const own = new Set(node.decided.map(d => d.name));
  const attrs: { key: string; value: AttrValue; from: string | null }[] = Object.entries(node.attrs).filter(([k]) => !own.has(k)).map(([key, value]) => ({ key, value, from: null }));
  for (let x = node.parent; x; x = x.parent) for (const [key, value] of Object.entries(x.attrs))
    if (!attrs.some(a => a.key === key) && !own.has(key)) attrs.push({ key, value, from: x.rule });
  const below = [...(function* walk(n: DerivationNode): Generator<DerivationNode> { yield n; for (const c of n.children) yield* walk(c); })(node)].some(n => n.decided.some(d => !d.above));
  return (
    <>
      <p className={styles.way}>
        {way.map((w, i) => <Fragment key={i}>{i > 0 && ' › '}<button onClick={() => onSelect(w.path)}>{w.rule}</button></Fragment>)}
      </p>

      <h2 className={styles.h2}>Piece</h2>
      <p className={styles.meta}>{s.poly.length} sides · {+area(s.poly).toFixed(2)} m² · {m(s.low)} to {m(s.high)} · {node.children.length} children</p>

      <h2 className={styles.h2}>{isChoice(node.rule) ? 'Form and decisions' : 'Decisions'}</h2>
      {node.decided.length
        ? node.decided.map(d => d.above ? <MadeAbove key={d.name} node={node} d={d} onSelect={onSelect} />
          : d.left ? <p key={d.name} className={styles.meta}>{d.name}: {fmt(d.value)}, what the others leave</p> : <DecisionField key={d.name} d={d} onDecide={onDecide} />)
        : <p className={styles.meta}>none here</p>}
      {node.attempts > 1 && <p className={styles.note}>tried {node.attempts} configurations: the ones before were refused below</p>}
      {below && (
        <div className={editor.row}>
          <button className={editor.small} onClick={onDrawAgain}>Draw again</button>
          <button className={editor.small} onClick={onVary}>Variants of this</button>
        </div>
      )}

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

/** The decisions given from above, as the city would: each removable, and any decision the
 *  derivation reached may be added, among its candidates there. */
export function GivenEditor({ given, tree, onChange }: { given: Decisions; tree: DerivationNode | null; onChange(given: Decisions): void }) {
  // Every decision the tree reached, with its candidates where it was made (or checked).
  const reached = new Map<string, Candidates>();
  if (tree) for (const n of nodes(tree)) for (const d of n.decided) if (!reached.has(d.name)) reached.set(d.name, d.candidates);
  const [name, setName] = useState('');
  const c = reached.get(name);
  const [value, setValue] = useState('');
  const options = c ? ('values' in c ? c.values.map(x => String(x.value)) : null) : [];
  return (
    <>
      {Object.entries(given).map(([k, v]) => (
        <div key={k} className={editor.row}>
          <span className={styles.meta}>{k} <b>{String(v)}</b></span>
          <button className={editor.small} title="Remove" onClick={() => onChange(Object.fromEntries(Object.entries(given).filter(([x]) => x !== k)))}>×</button>
        </div>
      ))}
      <div className={editor.row}>
        <select value={name} onChange={e => { setName(e.target.value); setValue(''); }}>
          <option value="">decision…</option>
          {[...reached.keys()].filter(k => !(k in given)).sort().map(k => <option key={k} value={k}>{k}</option>)}
        </select>
        {name && (options
          ? <select value={value} onChange={e => setValue(e.target.value)}><option value="">value…</option>{options.map(o => <option key={o} value={o}>{o}</option>)}</select>
          : <input className={styles.num} type="number" value={value} placeholder={c && !('values' in c) ? `${c.min}–${c.max}` : ''} onChange={e => setValue(e.target.value)} />)}
        {name && value !== '' && <button className={editor.small} onClick={() => { onChange({ ...given, [name]: parseDecision(value) }); setName(''); setValue(''); }}>Give</button>}
      </div>
    </>
  );
}
