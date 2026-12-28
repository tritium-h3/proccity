// Where the cascade's painted levels sit. Each level is a square texture centred on the camera's
// ground focus, twice the extent of the one inside it at the same pixel count; the site-wide
// texture is the outermost. Centres snap to an eighth of the level, so a level is repainted only
// when the focus crosses a grid line and its pixels don't shimmer as the camera moves.

export interface LevelPlace { minX: number; minZ: number; size: number }

export const PX = 1024;
export const INNER = 0.025; // m a pixel, innermost level (at 0.1, lines stepped at eye level)
export const MAX_LEVELS = 10; // each a texture: a shader may read 16, with the site's, the noise and the shadow
/** samples per pixel side when painting (3×3): edges blend instead of stepping, which showed at
 *  eye level as stair-steps. */
export const SS = 3;

/** Level sizes, fine to coarse, stopping before one would cover the site (the site texture does). */
export function cascadeSizes(siteSize: number, opts: { px?: number; inner?: number; max?: number } = {}): number[] {
  const { px = PX, inner = INNER, max = MAX_LEVELS } = opts;
  const out: number[] = [];
  for (let s = px * inner; s < siteSize && out.length < max; s *= 2) out.push(s);
  return out;
}

export function place(size: number, focus: [number, number]): LevelPlace {
  const step = size / 8;
  const cx = Math.round(focus[0] / step) * step, cz = Math.round(focus[1] / step) * step;
  return { minX: cx - size / 2, minZ: cz - size / 2, size };
}

/** Levels worth painting: those whose pixel is at least half the ground a screen pixel covers at
 *  the focus (0 = everything, as when walking). */
export function liveLevels(sizes: number[], px: number, groundPerScreenPixel: number): boolean[] {
  return sizes.map(s => s / px >= groundPerScreenPixel / 2);
}

export function accepts(current: LevelPlace, result: LevelPlace): boolean {
  return current.minX === result.minX && current.minZ === result.minZ && current.size === result.size;
}
