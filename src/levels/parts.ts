// The pieces inside a building, as a person would name them (2026-12-27-decisions-inspector-design.md,
// "Names"): floor 2 › front wall › window 3, and the same steps in a plain form, `story:2/wall:front/
// window-bay:3`, which a user's value set on one is stored with. Both are worked out from where a piece
// lies among its siblings, never from the order it was made in, so a retry doesn't rename it.

import { labelOf } from './entries.js';
import type { DerivationNode } from './derive.js';
import { partsOf, sideAxes } from './shape.js';
import type { P2, Shape } from './types.js';

const VOID = 'void';

/** Levels that only pass a building on: they add no step, and what's inside them hangs from what they're in. */
const WRAPPERS = new Set(['building', 'house', 'stack', 'body']);
const LABEL: Record<string, string> = { story: 'floor', 'window-bay': 'window', 'door-bay': 'door', 'plain-bay': 'blank wall' };
/** Pieces along a side: told apart by the way they face (a street's too: `block:3/side:left`). */
const SIDED = new Set(['wall', 'steps', 'side', 'wing']);

/** Which way a building's front faces, and its right as seen from in front. */
export interface Front { n: P2; right: P2 }
const dot = (a: P2, b: P2) => a[0] * b[0] + a[1] * b[1];

/** The side its main door is on, else any door, else a street's, else its first. */
export function frontOf(s: Shape): Front {
  const sides = partsOf(s).flatMap(p => p.sides.map((side, i) => ({ side, axes: sideAxes(p.poly, i) }))).filter(x => x.side.facing !== 'inside');
  const at = sides.find(x => x.side.entrances.some(e => e.main)) ?? sides.find(x => x.side.entrances.length) ?? sides.find(x => x.side.facing.startsWith('street')) ?? sides[0];
  return at ? { n: at.axes.n, right: at.axes.d } : { n: [0, 1], right: [1, 0] };
}

const center = (s: Shape): P2 => {
  const ps = partsOf(s).flatMap(p => p.poly);
  return [ps.reduce((t, p) => t + p[0], 0) / ps.length, ps.reduce((t, p) => t + p[1], 0) / ps.length];
};
/** The way a wall faces: its side that isn't against the rest of the building. */
const outward = (s: Shape) => sideAxes(partsOf(s)[0].poly, Math.max(0, partsOf(s)[0].sides.findIndex(x => x.facing !== 'inside')));
const facing = (s: Shape, f: Front) => toward(outward(s).n, f);
const toward = (n: P2, f: Front) => {
  const ahead = dot(n, f.n), right = dot(n, f.right);
  return Math.abs(ahead) >= Math.abs(right) ? (ahead > 0 ? 'front' : 'rear') : right > 0 ? 'right' : 'left';
};

export interface Step { /** plain, for storing */ seg: string; /** to read */ label: string }

/** The step each of a piece's children adds: none (null) for the empty ones, an empty one for wrappers. */
export function stepsOf(within: Shape, children: { rule: string; shape: Shape }[], front: Front): (Step | null)[] {
  // left to right seen from outside the wall they're in, else from the building's front
  const along = children.some(c => c.rule.endsWith('-bay')) ? outward(within).d : front.right;
  const place = (s: Shape): [number, number, number] => { const c = center(s); return [s.low, dot(c, along), -dot(c, front.n)]; };
  const before = (a: Shape, b: Shape) => { const p = place(a), q = place(b); for (let i = 0; i < 3; i++) if (Math.abs(p[i] - q[i]) > 1e-3) return p[i] - q[i]; return 0; };
  const wings = children.filter(c => c.rule === 'wing').length;
  const base = children.map(({ rule, shape }) => {
    if (rule === VOID) return null;
    if (WRAPPERS.has(rule) || (rule === 'wing' && wings < 2)) return { seg: '', label: '' };
    const name = LABEL[rule] ?? labelOf(rule).toLowerCase();
    if (!SIDED.has(rule)) return { seg: rule, label: name };
    // a smaller wing by the way it stands out from the main one, which others run into
    const seam = rule === 'wing' ? shape.sides.findIndex(x => x.facing === 'inside') : -1;
    const way = rule !== 'wing' ? facing(shape, front) : seam < 0 ? 'main' : toward(sideAxes(shape.poly, seam).n.map(x => -x) as P2, front);
    return { seg: `${rule}:${way}`, label: `${way} ${name}` };
  });
  return base.map((b, i) => {
    if (!b?.seg) return b;
    const same = children.map((c, k) => ({ c, k })).filter(({ k }) => base[k]?.seg === b.seg), story = children[i].rule === 'story';
    if (same.length < 2 && !story) return b;
    const at = [...same].sort((x, y) => before(x.c.shape, y.c.shape)).findIndex(x => x.k === i) + 1;
    return { seg: `${b.seg}${b.seg.includes(':') ? '-' : ':'}${at}`, label: `${b.label} ${at}` };
  });
}

/** One of a building's pieces, with those inside it. */
export interface Part { path: string; label: string; node: DerivationNode; children: Part[] }

/** A building's pieces, from its derivation: wrappers left out, what they hold in their place. */
export function partsIn(root: DerivationNode, front = frontOf(root.shape)): Part[] {
  const visit = (n: DerivationNode, path: string): Part[] => {
    const steps = stepsOf(n.shape, n.children, front);
    return n.children.flatMap((c, i) => {
      const s = steps[i];
      if (!s) return [];
      const at = joinPath(path, s.seg), inside = visit(c, at);
      return s.seg ? [{ path: at, label: s.label, node: c, children: inside }] : inside;
    });
  };
  return visit(root, '');
}
export const joinPath = (path: string, seg: string) => (seg ? (path ? `${path}/${seg}` : seg) : path);

/** A building's levels as its derivation has them, those that only pass it on included (`house`, `body`):
 *  where each decision is made. One without a `part` holds its values on what it's in. */
export interface LevelPiece { key: string; label: string; path: string; node: DerivationNode; part: boolean; children: LevelPiece[] }

export function levelsIn(root: DerivationNode, front = frontOf(root.shape)): LevelPiece {
  const visit = (node: DerivationNode, key: string, label: string, path: string, part: boolean): LevelPiece => {
    const steps = stepsOf(node.shape, node.children, front);
    const children = node.children.flatMap((c, i) => {
      const s = steps[i];
      if (!s) return [];
      // told apart by its place among them, since it has no step of its own
      return [s.seg ? visit(c, `${key}/${s.seg}`, s.label, joinPath(path, s.seg), true) : visit(c, `${key}/${c.rule}.${i}`, c.rule, path, false)];
    });
    return { key, label, path, node, part, children };
  };
  return visit(root, root.rule, root.rule, '', false);
}

/** The parts on the way down a path, as far as they're there. */
export function wayTo(parts: Part[], path: string): Part[] {
  const out: Part[] = [];
  for (let at: Part | undefined, from = parts; (at = from.find(p => p.path === path || path.startsWith(`${p.path}/`))); from = at.children) out.push(at);
  return out;
}

/** A stored path as it reads: `story:2/wall:front` → floor 2 › front wall. */
export const pathLabel = (path: string): string => path.split('/').map(seg => {
  const [rule, rest] = seg.split(':'), name = LABEL[rule] ?? labelOf(rule).toLowerCase();
  if (!rest) return name;
  if (!SIDED.has(rule)) return `${name} ${rest}`;
  const [way, k] = rest.split('-');
  return `${way} ${name}${k ? ` ${k}` : ''}`;
}).join(' › ');
