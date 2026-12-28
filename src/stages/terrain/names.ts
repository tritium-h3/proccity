// Names for terrain regions (not the sea). The river is named first, then ponds, then land largest
// first, each borrowing stems from already-named neighbours (Mitchell Flats beside Mitchell River),
// with describing words for height, aspect and water nearby. Attrs: `regionName`, and `nameStem`
// (the stem used, for later names to borrow; parsing it back out of names failed on multi-word stems).

import type { RegionNode } from '../../doc/types.js';
import { area } from '../../grammar/polygon.js';
import { terrainName, type TerrainKind } from '../../naming/forms.js';
import { namerFor } from '../../naming/site.js';
import type { StageInput } from '../types.js';

const key = (p: [number, number]) => `${Math.round(p[0] * 100)},${Math.round(p[1] * 100)}`;
const NAMED = new Set(['river', 'pond', 'flat', 'slope', 'hills']);

/** Regions touching along an edge: they share at least two vertices (terrain regions meet exactly). */
export function terrainNeighbours(nodes: RegionNode[]): number[][] {
  const at = new Map<string, number[]>();
  nodes.forEach((n, i) => {
    const seen = new Set<string>();
    for (const poly of n.geometry.footprint) for (const ring of poly) for (const p of ring) {
      const k = key(p);
      if (seen.has(k)) continue;
      seen.add(k);
      const l = at.get(k);
      if (l) l.push(i); else at.set(k, [i]);
    }
  });
  const count = nodes.map(() => new Map<number, number>());
  for (const l of at.values()) for (const a of l) for (const b of l) if (a !== b) count[a].set(b, (count[a].get(b) ?? 0) + 1);
  return count.map(m => [...m].filter(([, c]) => c >= 2).map(([j]) => j));
}

function surface(n: RegionNode): { mean: number; sun: number } {
  const g = n.data?.ground;
  if (!g || g.points.length < 3) return { mean: Number(n.attrs['region.elevation'] ?? 0), sun: 0 };
  // Least-squares plane y = a x + b z + c; downhill is (−a, −b). Sunny faces south (+z: the map's
  // north is −z), shady north.
  let sx = 0, sz = 0, sy = 0, sxx = 0, szz = 0, sxz = 0, sxy = 0, szy = 0;
  const N = g.points.length;
  for (const [x, z, y] of g.points) { sx += x; sz += z; sy += y; sxx += x * x; szz += z * z; sxz += x * z; sxy += x * y; szy += z * y; }
  const mx = sx / N, mz = sz / N, my = sy / N;
  const cxx = sxx / N - mx * mx, czz = szz / N - mz * mz, cxz = sxz / N - mx * mz, cxy = sxy / N - mx * my, czy = szy / N - mz * my;
  const det = cxx * czz - cxz * cxz;
  if (Math.abs(det) < 1e-9) return { mean: my, sun: 0 };
  const a = (cxy * czz - czy * cxz) / det, b = (czy * cxx - cxy * cxz) / det;
  const slope = Math.hypot(a, b);
  return { mean: my, sun: slope > 1e-4 ? Math.max(-1, Math.min(1, -b / slope)) : 0 };
}

export function nameRegions(nodes: RegionNode[], naming: StageInput['naming']): void {
  const namer = namerFor(naming);
  const nb = terrainNeighbours(nodes);
  const surf = nodes.map(surface);
  const land = surf.filter((_, i) => ['flat', 'slope', 'hills'].includes(nodes[i].kind)).map(s => s.mean);
  const lo = Math.min(...land, 0), hi = Math.max(...land, 1);
  const rank = (n: RegionNode) => (n.kind === 'river' ? 0 : n.kind === 'pond' ? 1 : 2);
  const order = nodes.map((n, i) => i).filter(i => NAMED.has(nodes[i].kind))
    .sort((a, b) => rank(nodes[a]) - rank(nodes[b]) || area(nodes[b].geometry.footprint) - area(nodes[a].geometry.footprint));
  for (const i of order) {
    const n = nodes[i];
    const related = nb[i].map(j => nodes[j].attrs.nameStem).filter((s): s is string => typeof s === 'string' && s.length > 0);
    const nearWater = nb[i].some(j => ['river', 'pond', 'sea'].includes(nodes[j].kind));
    n.attrs.regionName = terrainName(namer.on(n.id), {
      kind: n.kind as TerrainKind, related, areaHa: area(n.geometry.footprint) / 1e4,
      height: (surf[i].mean - lo) / Math.max(1, hi - lo), sun: surf[i].sun, nearWater,
    });
    n.attrs.nameStem = namer.lastStem;
  }
}
