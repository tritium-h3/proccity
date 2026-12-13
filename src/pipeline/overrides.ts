// Override resolution: after a stage runs, each of its overrides re-attaches to
// whichever created region of its kind covers its anchor point. If it can't
// land, it's dropped and reported (the editor shows a toast with Undo).
// An override holds pins and renames (the stage's `overridable` fields: written into the region's attrs)
// and values of any setting used at or below the region (`values.ts`: held in a layer beside the tree).

import type { Override, RegionNode, Settings } from '../doc/types.js';
import { containsPoint } from '../grammar/polygon.js';
import { isValidValue } from '../stages/settings.js';
import { settableOn, settingNamed } from '../stages/values.js';
import type { Stage } from '../stages/types.js';

export type DropReason = 'no-region' | 'invalid-setting' | 'superseded';
export interface DroppedOverride { override: Override; reason: DropReason; detail: string }
export interface Resolution {
  /** pins and renames, by region: written into its attrs */
  applied: Map<string, Settings>;
  /** values of settings, by region: the layer */
  values: Map<string, Settings>;
  kept: Override[]; dropped: DroppedOverride[];
}

const pairs = (s: Settings) => Object.entries(s).map(([k, v]) => `${k}: ${v}`).join(', ');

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
      const field = schema.find(f => f.key === k) ?? valueField(k, node.kind);
      return !field || !isValidValue(field, v);
    });
    if (bad) {
      dropped.push({ override: o, reason: 'invalid-setting', detail: `${bad[0]}: ${bad[1]}` });
      continue;
    }
    const regional = Object.entries(o.settings).map(([k, v]) => (isPin(k, node.kind) ? stage.validateOverride?.(node, k, v) ?? null : null)).find(r => r);
    if (regional) {
      dropped.push({ override: o, reason: 'invalid-setting', detail: regional });
      continue;
    }
    nodeKind.set(node.id, node.kind);
    const scope = stage.overrideScope?.(node, Object.keys(o.settings)) ?? node.id;
    landed.set(scope, [...(landed.get(scope) ?? []), { o, nodeId: node.id }]);
  }

  const applied = new Map<string, Settings>(), values = new Map<string, Settings>();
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
        const into = isPin(k, nodeKind.get(nodeId)!) ? applied : values;
        into.set(nodeId, { ...into.get(nodeId), [k]: v });
      }
    }
  }

  for (const o of overrides) if (o.stage !== stage.id || survivors.has(o)) kept.push(o);
  return { applied, values, kept, dropped };
}

export function describeDrop(d: DroppedOverride): string {
  const k = d.override.kind;
  const s = pairs(d.override.settings);
  switch (d.reason) {
    case 'no-region':
      return d.detail
        ? `Dropped "${s}" on a ${k}: that spot is now a ${d.detail}.`
        : `Dropped "${s}" on a ${k}: there's no ${k} at that spot any more.`;
    case 'invalid-setting':
      return `Dropped "${s}" on a ${k}: that ${k} doesn't accept ${d.detail}.`;
    case 'superseded':
      return `Dropped "${s}" on a ${k}: a newer override on the same ${k} replaced it.`;
  }
}
