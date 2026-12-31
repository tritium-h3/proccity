// How thickly a zone is built where it stands: by the density step of its sub-district, on its density letter's own scale. Denser,
// a building is taller and covers more of its lot, within what the zone allows
// (docs/superpowers/specs/2026-12-31-density-and-open-land-design.md, section 3). With no step (the bench) it's in the middle.

/** What the buildings of a special zone are built as: where those of the zones of homes, shops and offices are told by their
 *  letters, these borrow one's. (A lot's use, `stages/lots/uses.ts`, says more of them.) */
const AS: Record<string, string> = { CV: 'MO', UT: 'LO', AG: 'LR' };
export const builtAs = (zone: string): string => AS[zone] ?? zone;

/** The steps over which each density letter goes from thin to thick, the middle about where it usually stands. */
const STEPS: Record<string, [number, number]> = { L: [1, 5], H: [4, 6], M: [4, 8], U: [5, 9] };

/** 0 where the zone is built thinnest, 1 where it's thickest. */
export function thickness(zone: string, step: unknown): number {
  const [lo, hi] = STEPS[builtAs(zone)[0]] ?? [1, 9], n = Number(step);
  return step === undefined || step === null || !Number.isFinite(n) ? 0.5 : Math.min(1, Math.max(0, (n - lo) / (hi - lo)));
}

export interface Reach { min: number; max: number; fallback: number }
/** The part of a zone's usual range used at this thickness: its low end thinnest, and up to its top only thickest. A house's changes least. */
export function thickened(r: Reach, t: number, house = false): Reach {
  const span = r.max - r.min, min = r.min + (house ? 0.1 : 0.35) * t * span, max = r.min + (house ? 0.7 + 0.3 * t : 0.65 + 0.35 * t) * span;
  return { min, max, fallback: Math.min(max, Math.max(min, r.min + (r.fallback - r.min) * (house ? 0.9 + 0.2 * t : 0.7 + 0.6 * t))) };
}

/** From `thin` to `thick`, by thickness. */
export const between = (t: number, thin: number, thick: number) => thin + (thick - thin) * t;
