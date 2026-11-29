// Camera maths kept apart from Three.js so it can be tested: where a view ray meets the ground,
// zooming towards a point, keeping above the ground.

export type Vec3 = [number, number, number];
export type GroundAt = (x: number, z: number) => number;

/** Where a ray (unit `dir`) first meets the ground, within `maxDist`, or null. Marches in steps
 *  of half the height above the ground (at least 0.5 m), then bisects the crossing. */
export function rayGround(origin: Vec3, dir: Vec3, groundAt: GroundAt, maxDist: number): Vec3 | null {
  const at = (t: number): Vec3 => [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t];
  const above = (t: number) => { const p = at(t); return p[1] - groundAt(p[0], p[2]); };
  let t0 = 0, h0 = above(0);
  if (h0 <= 0) return origin;
  for (let i = 0; i < 2000 && t0 < maxDist; i++) {
    const t1 = Math.min(maxDist, t0 + Math.max(0.5, h0 * 0.5));
    const h1 = above(t1);
    if (h1 <= 0) {
      let lo = t0, hi = t1;
      for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (above(m) > 0) lo = m; else hi = m; }
      return at(hi);
    }
    // Rising away from the ground faster than it can climb: give up early.
    if (dir[1] >= 0 && h1 > 1e4) return null;
    t0 = t1; h0 = h1;
  }
  return null;
}
