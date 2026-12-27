// Helpers for listing a level's decisions beside its rules (`Entry`, `types.ts`).

import type { Entry } from './types.js';

type More = Partial<Pick<Entry, 'help' | 'group' | 'on' | 'setAt'>>;

/** `second-empire` → `Second empire` */
export const labelOf = (value: string) => (value.charAt(0).toUpperCase() + value.slice(1)).replaceAll('-', ' ');

export const number = (key: string, label: string, [min, max]: readonly [number, number], step: number, unit?: string, more: More = {}): Entry =>
  ({ key, label, type: 'number', min, max, step, ...(unit ? { unit } : {}), ...more });
export const choice = (key: string, label: string, values: readonly string[], more: More & { labels?: Record<string, string>; perPiece?: boolean } = {}): Entry => {
  const { labels, ...rest } = more;
  return { key, label, type: 'choice', options: values.map(value => ({ value, label: labels?.[value] ?? labelOf(value) })), ...rest };
};
export const yesNo = (key: string, label: string, more: More = {}): Entry => ({ key, label, type: 'boolean', ...more });
