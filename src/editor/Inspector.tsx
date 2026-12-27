import { Fragment } from 'react';
import { ancestry } from '../doc/tree.js';
import { area } from '../grammar/polygon.js';
import { STAGES } from '../stages/index.js';
import { resolveAttr } from '../stages/settings.js';
import { isDecision, settable } from '../stages/values.js';
import type { CityDoc, RegionNode } from '../doc/types.js';
import type { Entry } from '../levels/types.js';
import type { SettingValue } from '../doc/types.js';
import { overrideOn, renameFor, type CityEditor } from './useCityEditor.js';
import { SettingField } from './SettingField.js';
import styles from './editor.module.css';

type Field = Entry & { default?: SettingValue };

const fmtArea = (a: number) => `${Math.round(a).toLocaleString()} m²`;

/** A setting's value at a piece, and where it was set: the piece itself, the nearest piece above it
 *  that has it, else the site (the panel, or its default). */
function valueAt(doc: CityDoc, path: RegionNode[], stageId: string, f: Field) {
  for (let i = path.length - 1; i >= 0; i--) {
    const o = overrideOn(doc, path[i], f.key);
    if (o) return { value: o.settings[f.key], from: i === path.length - 1 ? null : path[i], here: i === path.length - 1 };
  }
  return { value: doc.stages.find(st => st.id === stageId)?.settings[f.key] ?? f.default, from: null, here: false };
}

/** A decision nobody set: what the generator made here, if anything; a choice gets a blank, "left to
 *  the generator", to pick and to go back to. */
const UNSET = '';
function asDecision(f: Field, node: RegionNode, v: ReturnType<typeof valueAt>, set: boolean) {
  if (set) return { field: f, value: v.value };
  const made = node.attrs[f.key];
  if (f.type === 'choice') return { field: { ...f, options: [{ value: UNSET, label: '—' }, ...f.options] }, value: made === undefined ? UNSET : String(made) };
  return { field: f, value: (made as number | undefined) ?? f.default };
}

export function Inspector({ editor }: { editor: CityEditor }) {
  const { doc, selectedId, actions } = editor;
  const path = doc && selectedId ? ancestry(doc.tree, selectedId) : [];
  const node = path.at(-1);

  if (!doc || !node) {
    return (
      <aside className={styles.right}>
        <h2 className={styles.heading}>Inspector</h2>
        <p className={styles.muted}>Click a region in the view to inspect it.</p>
      </aside>
    );
  }

  const fullSchema = STAGES.find(s => s.id === node.stage)?.overridable?.[node.kind] ?? [];
  // The name has its own row at the top; the rest are local settings.
  const nameField = fullSchema.find(f => f.key === 'name');
  const schema = fullSchema.filter(f => f.key !== 'name');
  const rename = renameFor(doc, node)?.settings.name as string | undefined;
  const generated = [node.attrs.regionName, node.attrs.districtName, node.attrs.roadName].find(v => typeof v === 'string') as string | undefined;
  const isLot = node.kind === 'lot';
  const address = typeof node.attrs.address === 'string' ? node.attrs.address : undefined;
  const inheritedKeys = [...new Set(path.flatMap(n => Object.keys(n.attrs)))];
  const { low, high } = node.geometry.height;

  return (
    <aside className={styles.right}>
      <h2 className={styles.heading}>Inspector</h2>
      <nav className={styles.crumbs}>
        {path.map((n, i) => (
          <span key={n.id}>
            {i > 0 && <span className={styles.crumbSep}>›</span>}
            <button className={n.id === node.id ? styles.crumbCurrent : styles.crumb} onClick={() => actions.selectNode(n.id)}>
              {n.name}
            </button>
          </span>
        ))}
      </nav>

      {(rename || generated || address) && (
        <div className={styles.title}>
          {/* A lot's name sits alongside its address, never replacing it. */}
          {isLot ? (
            <>
              {rename && <div className={styles.titleName}>{rename}</div>}
              {address && <div className={rename ? styles.titleSub : styles.titleName}>{address}</div>}
            </>
          ) : (
            <>
              <div className={styles.titleName}>{rename ?? generated}</div>
              {rename && generated && <div className={styles.titleSub}>generated: {generated}</div>}
            </>
          )}
        </div>
      )}
      {nameField && (
        <SettingField field={{ ...nameField, label: isLot ? 'Lot name' : 'Rename' }} value={rename ?? ''} onChange={v => actions.setName(node.id, String(v))} />
      )}

      <dl className={styles.facts}>
        <dt>Kind</dt><dd>{node.kind}</dd>
        <dt>Area</dt><dd>{fmtArea(area(node.geometry.footprint))}</dd>
        <dt>Height</dt><dd>{low}–{high === null ? 'open' : `${high} m`}</dd>
        {node.data?.stats && node.data.stats.pondsPlaced < node.data.stats.pondsRequested && (
          <><dt>Ponds placed</dt><dd>{node.data.stats.pondsPlaced} of {node.data.stats.pondsRequested}</dd></>
        )}
        {inheritedKeys.map(k => (
          <Fragment key={k}><dt>{k}</dt><dd>{String(resolveAttr(path, k, {}))}</dd></Fragment>
        ))}
      </dl>

      {schema.length > 0 && (
        <>
          <h3 className={styles.subheading}>Local settings</h3>
          {schema.map(f => {
            const o = overrideOn(doc, node, f.key);
            return (
              <div key={f.key} className={styles.overrideRow}>
                {/* A pending override's own value, not the generated one: the region only updates
                    when regeneration lands, and showing the stale value made the slider jump
                    back mid-edit and report the snapped value as a new edit. */}
                <SettingField field={f} value={o ? o.settings[f.key] : resolveAttr(path, f.key, {})} onChange={v => actions.setOverride(node.id, f.key, v)} />
                {o && (
                  <div className={styles.row}>
                    <span className={styles.badge}>override</span>
                    <button className={styles.small} onClick={() => actions.removeOverride(o.id)}>Remove</button>
                  </div>
                )}
              </div>
            );
          })}
        </>
      )}
      <SetHere doc={doc} path={path} node={node} editor={editor} />
    </aside>
  );
}

/** Values of any setting used at or below this piece, set on it (Block size for one district): by the
 *  stage that uses them, folded away. A value set here holds for every piece below it. */
function SetHere({ doc, path, node, editor }: { doc: CityDoc; path: RegionNode[]; node: RegionNode; editor: CityEditor }) {
  const all = settable(STAGES, node.kind);
  if (!all.length) return null;
  const stages = [...new Set(all.map(x => x.stage))];
  return (
    <>
      <h3 className={styles.subheading}>Set here</h3>
      <p className={styles.muted}>Holds for everything in this {node.kind}, over the site&apos;s.</p>
      {stages.map(stage => {
        const mine = all.filter(x => x.stage === stage);
        const setCount = mine.filter(x => overrideOn(doc, node, x.field.key)).length;
        return (
          <details key={stage.id} className={styles.group}>
            <summary>{stage.title}{setCount ? ` · ${setCount} set here` : ''}</summary>
            {[...new Set(mine.map(x => x.field.group))].map(group => {
              const fields = mine.filter(x => x.field.group === group).map(({ field: f }) => {
                const v = valueAt(doc, path, stage.id, f), o = v.here ? overrideOn(doc, node, f.key) : undefined;
                const shown = isDecision(stage, f.key) ? asDecision(f, node, v, v.here || !!v.from) : { field: f, value: v.value };
                return (
                  <div key={f.key} className={styles.overrideRow}>
                    <SettingField field={shown.field} value={shown.value} onChange={x => {
                      if (x !== UNSET) editor.actions.setOverride(node.id, f.key, x);
                      else if (o) editor.actions.removeOverride(o.id);
                    }} />
                    <div className={styles.row}>
                      {o ? (
                        <>
                          <span className={styles.badge}>set here</span>
                          <button className={styles.small} onClick={() => editor.actions.removeOverride(o.id)}>Remove</button>
                        </>
                      ) : v.from && <span className={styles.muted}>from {v.from.name}</span>}
                    </div>
                  </div>
                );
              });
              return group ? <details key={group} className={styles.group}><summary>{group}</summary>{fields}</details> : fields;
            })}
          </details>
        );
      })}
    </>
  );
}
