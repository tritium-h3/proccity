// TEST-ONLY stages for pipeline, override and editor tests. Never registered in STAGES.
// fakeGrid/fakeSplit are the former debug stages; fakeAnnotate exercises StageOutput.data.

import { childId } from '../doc/tree.js';
import type { RegionNode } from '../doc/types.js';
import { split } from '../grammar/split.testing.js';
import type { SettingField, SiteStage } from './types.js';

export const FAKE_COLORS = ['red', 'amber', 'green', 'teal', 'blue', 'violet'] as const;

const colorField: SettingField = {
  key: 'color', label: 'Color', type: 'choice', default: 'red',
  options: FAKE_COLORS.map(c => ({ value: c, label: c[0].toUpperCase() + c.slice(1) })),
};

export const fakeGrid: SiteStage = {
  id: 'fake-grid',
  title: 'Fake grid',
  settings: [{ key: 'cells', label: 'Cells per side', type: 'number', min: 2, max: 12, step: 1, default: 6 }],
  overridable: { cell: [colorField] },
  run({ leaves, settings, rng }) {
    const n = settings.cells as number;
    const children = new Map<string, RegionNode[]>();
    for (const leaf of leaves.filter(l => l.kind === 'site')) {
      const cells: RegionNode[] = [];
      split(leaf.geometry, 'x', Array(n).fill('1r')).forEach((col, i) => {
        split(col, 'z', Array(n).fill('1r')).forEach((geometry, j) => {
          const name = `cell:${i}-${j}`;
          cells.push({
            id: childId(leaf.id, name), name, kind: 'cell', stage: 'fake-grid', geometry,
            attrs: { color: FAKE_COLORS[Math.floor(rng() * FAKE_COLORS.length)] }, children: [],
          });
        });
      });
      children.set(leaf.id, cells);
    }
    return { children };
  },
};

export const fakeSplit: SiteStage = {
  id: 'fake-split',
  title: 'Fake split',
  settings: [{ key: 'heightLimit', label: 'Height limit', type: 'number', min: 0, max: 200, step: 5, default: 60, unit: 'm' }],
  run({ leaves, settings, rng }) {
    const limit = settings.heightLimit as number;
    const children = new Map<string, RegionNode[]>();
    for (const cell of leaves.filter(l => l.kind === 'cell')) {
      const halves = split(cell.geometry, rng() < 0.5 ? 'x' : 'z', ['1r', '1r']);
      children.set(cell.id, halves.map((geometry, i) => {
        const id = childId(cell.id, `strip:${i}`);
        const strip: RegionNode = { id, name: `strip:${i}`, kind: 'strip', stage: 'fake-split', geometry, attrs: {}, children: [] };
        if (limit > 0) {
          const [low, high] = split(geometry, 'y', [limit, '1r']);
          strip.children = [
            { id: childId(id, 'buildable'), name: 'buildable', kind: 'buildable', stage: 'fake-split', geometry: low, attrs: {}, children: [] },
            { id: childId(id, 'airspace'), name: 'airspace', kind: 'airspace', stage: 'fake-split', geometry: high, attrs: {}, children: [] },
          ];
        }
        return strip;
      }));
    }
    return { children };
  },
};

export const fakeAnnotate: SiteStage = {
  id: 'fake-annotate',
  title: 'Fake annotate',
  settings: [],
  run({ tree }) {
    return {
      children: new Map(),
      data: new Map([[tree.id, { profile: [1, 2] }]]),
    };
  },
};

export const FAKE_STAGES: SiteStage[] = [fakeGrid, fakeSplit];

/** The settings every stage had before the 30 km rescale (2026-11-24), for tests written at the
 *  2 km scale: with these, a 2 km site generates as it always did. */
export const SMALL_SCALE = {
  site: 2000,
  terrain: { 'site.cell-size': 120, 'site.region-size': 20, 'site.pond-size': 4, 'site.relief': 150, 'site.river-width': 40, 'site.flat-width': 2 },
  districts: { 'region.district-size': 8 },
  arterials: { 'district.gateway-spacing': 700, 'district.usable-width': 60, 'district.curve-radius': 60 },
};

/** The 30 km defaults before the 10 km defaults (2026-11-25), for tests of the 30 km scale. */
export const LARGE_SCALE = {
  site: 30000,
  terrain: { 'site.cell-size': 1800, 'site.region-size': 4500, 'site.pond-size': 900, 'site.relief': 600, 'site.river-width': 150, 'site.flat-width': 2 },
  districts: { 'region.district-size': 1800 },
  arterials: { 'district.gateway-spacing': 2000, 'district.usable-width': 300, 'district.curve-radius': 150 },
};

declare const process: { cpuUsage(since?: { user: number; system: number }): { user: number; system: number } };
/** ms of processor time `f` takes: time on the clock also counts waiting for the other files' tests. */
export function cpuMs(f: () => void): number {
  const from = process.cpuUsage();
  f();
  const { user, system } = process.cpuUsage(from);
  return (user + system) / 1000;
}
