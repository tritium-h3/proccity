// Colours templates share (sRGB). Choice parameters name colours; templates map the names.

export const FOUNDATION = 0x9a968f;
export const GLASS = 0x5a7d96;
export const TRIM = 0xf1efe9;
export const DOOR = 0x3c3f44;

export const choices = (names: Record<string, number>) =>
  Object.keys(names).map(k => ({ value: k, label: k[0].toUpperCase() + k.slice(1) }));
