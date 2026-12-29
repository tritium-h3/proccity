// What the pieces tell of being made (2026-12-28-own-rules-design.md): each block, and the site for the stages that make
// the whole of it, keeps what each stage counted there and how what users declared fared (`data.report`). The city's
// is their sum, whether a piece was made just now or kept.

import type { Fared, RegionNode, StageReport } from '../doc/types.js';

/** Every piece that tells: the site, the sub-districts and the blocks. */
export function telling(tree: RegionNode, fn: (n: RegionNode) => void): void {
  if (tree.kind === 'site' || tree.kind === 'subdistrict' || tree.kind === 'block') fn(tree);
  if (tree.kind !== 'block') for (const c of tree.children) telling(c, fn);
}

/** What a stage counted, over the whole city. */
export function countsOf(tree: RegionNode, stage: string): Record<string, number> {
  const out: Record<string, number> = {};
  telling(tree, n => { for (const [k, v] of Object.entries(n.data?.report?.[stage]?.counts ?? {})) out[k] = (out[k] ?? 0) + v; });
  return out;
}

/** How each user's declaration fared over several reports, by the stage that used it and the kind of piece it reached. */
export function summed(reports: Iterable<Record<string, StageReport>>): Fared[] {
  const out = new Map<string, Fared>();
  for (const r of reports) for (const [stage, { fared }] of Object.entries(r)) for (const f of fared ?? []) {
    const k = `${stage}|${f.override}|${f.name}|${f.kind}`, had = out.get(k);
    if (!had) { out.set(k, { ...f }); continue; }
    had.held += f.held; had.missed += f.missed;
    if (f.why) had.why = f.why;
    if (f.places) had.places = [...new Set([...(had.places ?? []), ...f.places])].slice(0, 3);
  }
  return [...out.values()];
}

/** A user's declaration that didn't hold everywhere: on how many pieces, of what kind, or nowhere at all. */
export interface Missed { override: string; name: string; value: Fared['value']; nowhere: boolean; missed: number; of: number; kind: string; why: string; places?: string[] }
export function missedOf(fared: Fared[]): Missed[] {
  const by = new Map<string, Fared[]>();
  for (const f of fared) { const k = `${f.override}|${f.name}`, l = by.get(k); if (l) l.push(f); else by.set(k, [f]); }
  return [...by.values()].filter(all => all.some(x => x.missed)).map(all => {
    // told by the kind of piece it reached most of (a row's style: its buildings, not its blocks)
    const most = all.reduce((a, x) => (x.held + x.missed > a.held + a.missed ? x : a)), worst = most.missed ? most : all.find(x => x.missed)!;
    return { override: worst.override, name: worst.name, value: worst.value, nowhere: all.every(x => !x.held), missed: worst.missed, of: worst.held + worst.missed, kind: worst.kind!, why: worst.why ?? '', ...(worst.places ? { places: worst.places } : {}) };
  });
}

/** (another value for a decision is another matter) */
export const toldKey = (m: Pick<Missed, 'override' | 'name' | 'value'>) => `${m.override}|${m.name}|${JSON.stringify(m.value)}`;
/** What the user knows already of a city as it stands: how many pieces each value misses. */
export function toldOf(tree: RegionNode): Record<string, number> {
  const reports: Record<string, StageReport>[] = [];
  telling(tree, n => { if (n.data?.report) reports.push(n.data.report); });
  return Object.fromEntries(missedOf(summed(reports)).map(m => [toldKey(m), m.missed]));
}
