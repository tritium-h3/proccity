// The editor's settings (2027-01-01-working-through-stages-design.md, "Settings"): how it behaves for whoever uses this browser, never
// what a city is (that's a *parameter*). Kept here, not in a city, and never undone. One is added when something needs it.

export interface Settings {
  frame: boolean; glide: boolean; turnSpeed: number; moveSpeed: number;
  tourSeconds: number; captions: boolean; tourMoves: boolean;
  sharpness: number; shadows: boolean; labels: boolean;
  /** 0: as many as the computer has room for */
  workers: number;
}
type Of<T> = { [K in keyof Settings]: Settings[K] extends T ? K : never }[keyof Settings];
/** A setting as it's shown. */
export type Setting = { group: string; label: string; help?: string } & (
  | { key: Of<boolean>; type: 'boolean' }
  | { key: Of<number>; type: 'number'; min: number; max: number; step: number; unit: string }
  | { key: Of<number>; type: 'choice'; options: { value: number; label: string }[] });

export const DEFAULTS: Settings = { frame: true, glide: true, turnSpeed: 1, moveSpeed: 1, tourSeconds: 10, captions: true, tourMoves: true, sharpness: 1.5, shadows: true, labels: true, workers: 0 };
export const SETTINGS: Setting[] = [
  { key: 'frame', group: 'Camera', label: 'Go to what’s selected', type: 'boolean' },
  { key: 'glide', group: 'Camera', label: 'Glide there', help: 'Otherwise the view changes at once. It never glides if your system asks for reduced motion.', type: 'boolean' },
  { key: 'turnSpeed', group: 'Camera', label: 'Turning speed', help: 'Of right drag, and of looking around while walking', type: 'number', min: 0.25, max: 3, step: 0.25, unit: '×' },
  { key: 'moveSpeed', group: 'Camera', label: 'Flying speed', help: 'Of W A S D and Q E', type: 'number', min: 0.25, max: 4, step: 0.25, unit: '×' },
  { key: 'tourSeconds', group: 'Tour', label: 'Each view lasts', type: 'number', min: 5, max: 30, step: 1, unit: ' s' },
  { key: 'captions', group: 'Tour', label: 'Captions', type: 'boolean' },
  { key: 'tourMoves', group: 'Tour', label: 'Slow movement', type: 'boolean' },
  { key: 'sharpness', group: 'Drawing', label: 'Sharpness', help: 'Lower is faster. Above Normal only shows on a high-density screen.', type: 'choice', options: [{ value: 0.75, label: 'Coarse' }, { value: 1, label: 'Normal' }, { value: 1.5, label: 'Fine' }, { value: 2, label: 'Finest' }] },
  { key: 'shadows', group: 'Drawing', label: 'Shadows', type: 'boolean' },
  { key: 'labels', group: 'Drawing', label: 'Names on the map', type: 'boolean' },
  { key: 'workers', group: 'Making cities', label: 'Blocks made at once', help: 'By this many workers. More is faster, and takes more memory.', type: 'choice', options: [{ value: 0, label: 'Automatic' }, ...[1, 2, 4, 8, 16].map(value => ({ value, label: String(value) }))] },
];

/** The settings in what was stored: a default for each that isn't there or makes no sense. */
export function settingsIn(text: string | null): Settings {
  let had: Partial<Record<string, unknown>> = {};
  try { const v: unknown = JSON.parse(text ?? '{}'); if (v && typeof v === 'object') had = v as typeof had; } catch { /* not ours */ }
  const fits = (s: Setting, v: unknown) => (s.type === 'boolean' ? typeof v === 'boolean' : s.type === 'number' ? typeof v === 'number' && v >= s.min && v <= s.max : s.options.some(o => o.value === v));
  return { ...DEFAULTS, ...Object.fromEntries(SETTINGS.filter(s => fits(s, had[s.key])).map(s => [s.key, had[s.key]])) };
}

const KEY = 'proccity:settings';
export function loadSettings(): Settings {
  try { return settingsIn(localStorage.getItem(KEY)); } catch { return DEFAULTS; }
}
/** Only what differs from the defaults is kept. */
export function saveSettings(s: Settings): void {
  const own = Object.fromEntries(Object.entries(s).filter(([k, v]) => v !== DEFAULTS[k as keyof Settings]));
  try { localStorage.setItem(KEY, JSON.stringify(own)); } catch { /* storage unavailable: they last while the page is open */ }
}
