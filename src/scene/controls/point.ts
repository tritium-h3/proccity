/** The three ways of looking at the city. */
export type ViewMode = 'map' | 'fly' | 'walk';

/** Where a camera is, in numbers: fly x, y, z, yaw, pitch; map the middle's x and z, and its width, m; walk x, z, yaw, pitch. */
export interface ViewPoint { mode: ViewMode; at: number[] }

export const samePoint = (a: ViewPoint, b: ViewPoint) => a.mode === b.mode && a.at.every((v, i) => v === b.at[i]);
