// Override resolution: after a stage runs, each of its overrides re-attaches to
// whichever created region of its kind covers its anchor point. If it can't
// land, it's dropped and reported (the editor shows a toast with Undo).
// An override holds pins and renames (the stage's `overridable` fields: written into the region's attrs)
// and values of any setting used at or below the region (`values.ts`: held in a layer beside the tree).

import type { Fared, Override, RegionNode, Settings } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import { isSeveral, showDeclared } from '../levels/decide.js';
import type { Declarations } from '../levels/types.js';
import { isValidValue } from '../stages/settings.js';
import { nameKnown, settableOn, settingNamed } from '../stages/values.js';
import { pieceKey, type Layer } from '../stages/declared.js';
import type { Stage } from '../stages/types.js';
import { near } from '../doc/tree.js';

export type DropReason = 'no-region' | 'invalid-setting' | 'superseded' | 'not-held' | 'nowhere';
/** `not-held`: a value declared above that some of the pieces below couldn't take (it stays); `nowhere`:
 *  one that none could, so it was removed. `places`: a few of those pieces, by id. */
export interface DroppedOverride { override: Override; reason: DropReason; detail: string; places?: string[]; /** of how many pieces, of what kind, it gave way on */ missed?: number; of?: number; piece?: string }
export interface Resolution {
  /** pins and renames, by region: written into its attrs */
  applied: Map<string, Settings>;
  /** values of settings and decisions, by region: the layer */
  values: Map<string, Declarations>;
  /** the edit each value came from, by region and name */
  edits: Map<string, Record<string, { id: string; at: string }>>;
  kept: Override[]; dropped: DroppedOverride[];
}

export function resolveOverrides(stage: Stage, created: RegionNode[], overrides: Override[], stages: Stage[] = [stage]): Resolution {
  const kept: Override[] = [];
  const dropped: DroppedOverride[] = [];
  const mine = overrides.filter(o => o.stage === stage.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const landed = new Map<string, { o: Override; nodeId: string }[]>(); // scope → overrides on it, oldest first
  const nodeKind = new Map<string, string>();
  const isPin = (k: string, kind: string) => !!stage.overridable?.[kind]?.some(f => f.key === k);
  // A setting's value, where this kind of piece may take it.
  const valueField = (k: string, kind: string) => {
    const named = settingNamed(stages, k);
    return named && settableOn(named.field, kind) ? named.field : undefined;
  };

  for (const o of mine) {
    const under = created.filter(n => containsPoint(n.geometry.footprint, o.anchor));
    const candidates = under.filter(n => n.kind === o.kind).sort((a, b) => a.geometry.height.low - b.geometry.height.low);
    const node = candidates[0];
    if (!node) {
      dropped.push({ override: o, reason: 'no-region', detail: under[0]?.kind ?? '' });
      continue;
    }
    const schema = stage.overridable?.[node.kind] ?? [];
    const bad = Object.entries(o.settings).find(([k, v]) => {
      if (!nameKnown(stages, k)) return false; // kept, and read by nothing
      const field = schema.find(f => f.key === k) ?? valueField(k, node.kind);
      return !field || !isValidValue(field, v);
    });
    if (bad) {
      dropped.push({ override: o, reason: 'invalid-setting', detail: `${bad[0]}: ${showDeclared(bad[1])}` });
      continue;
    }
    nodeKind.set(node.id, node.kind);
    const scope = o.piece ? pieceKey(node.id, o.piece) : stage.overrideScope?.(node, Object.keys(o.settings)) ?? node.id;
    landed.set(scope, [...(landed.get(scope) ?? []), { o, nodeId: node.id }]);
  }

  const applied = new Map<string, Settings>(), values = new Map<string, Declarations>(), edits = new Map<string, Record<string, { id: string; at: string }>>();
  const survivors = new Set<Override>();
  for (const list of landed.values()) {
    // Newest first: an override loses if a newer one already claimed any of its keys.
    const claimed = new Set<string>();
    for (const { o } of [...list].reverse()) {
      const keys = Object.keys(o.settings);
      if (keys.some(k => claimed.has(k))) {
        dropped.push({ override: o, reason: 'superseded', detail: '' });
        continue;
      }
      keys.forEach(k => claimed.add(k));
      survivors.add(o);
    }
    for (const { o, nodeId } of list) if (survivors.has(o)) {
      for (const [k, v] of Object.entries(o.settings)) {
        if (isPin(k, nodeKind.get(nodeId)!)) { if (!isSeveral(v)) applied.set(nodeId, { ...applied.get(nodeId), [k]: v }); continue; }
        const on = o.piece ? pieceKey(nodeId, o.piece) : nodeId;
        values.set(on, { ...values.get(on), [k]: v });
        edits.set(on, { ...edits.get(on), [k]: { id: o.id, at: o.createdAt } });
      }
    }
  }

  for (const o of overrides) if (o.stage !== stage.id || survivors.has(o)) kept.push(o);
  return { applied, values, edits, kept, dropped };
}

/** Users' declarations on a finished tree's pieces, found again by their anchors (they aren't stored in it):
 *  for drawing what they shape. */
export function layerOf(tree: RegionNode, overrides: Override[], stages: Stage[]): Layer {
  const values = new Map<string, Declarations>(), edits = new Map<string, Record<string, { id: string; at: string }>>();
  const used = new Set(overrides.map(o => o.stage));
  if (!used.size) return { values, edits };
  const made = new Map<string, RegionNode[]>(), seen = new Set<RegionNode>();
  for (const o of overrides) near(tree, o.anchor, n => {
    if (seen.has(n) || !used.has(n.stage)) return;
    seen.add(n);
    const l = made.get(n.stage); if (l) l.push(n); else made.set(n.stage, [n]);
  });
  for (const st of stages) if (made.has(st.id)) {
    const r = resolveOverrides(st, made.get(st.id)!, overrides, stages);
    for (const [id, v] of r.values) values.set(id, v);
    for (const [id, v] of r.edits) edits.set(id, v);
  }
  return { values, edits };
}

/** What a kernel reports, parted: the values the very pieces they're on can't take, dropped at once, and how the others fared. */
export function refusedIn(report: Fared[], overrides: Override[]): { refused: DroppedOverride[]; fared: Fared[] } {
  const refused = new Map<Override, DroppedOverride>(), fared: Fared[] = [];
  for (const f of report) {
    const o = overrides.find(x => x.id === f.override);
    if (!f.own) fared.push(f);
    else if (f.missed && o && !refused.has(o)) refused.set(o, { override: o, reason: 'invalid-setting', detail: `${f.name}: ${showDeclared(f.value)}${f.why ? ` ${f.why}` : ''}` });
  }
  return { refused: [...refused.values()], fared };
}
