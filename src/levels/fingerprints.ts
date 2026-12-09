// Fingerprints of each starting level's model at fixed inputs (levels.test.ts): a change that alters
// one is recorded here on purpose. Saved data isn't kept compatible while the grammar is explored:
// cities are regenerated. PRINT_FINGERPRINTS=1 npx vitest run src/levels prints them.

export const FINGERPRINTS: Record<string, string> = {
  'massing/fallbacks': '910038dd',
  'massing/skewed corner on a plinth': '18c25f49',
  'massing/town-core row': '910038dd',
  'massing/second empire': '910038dd',
  'house/fallbacks': '6cfaae21',
  'house/skewed corner on a plinth': '38d7bd5d',
  'house/town-core row': 'a8ca745c',
  'house/second empire': '3d4d2764',
  'barrier/fallbacks': '68f99b71',
  'barrier/skewed corner on a plinth': 'dde56245',
  'barrier/town-core row': '68f99b71',
  'barrier/second empire': '68f99b71',
  'layout/fallbacks': 'd7db1d75',
  'layout/skewed corner on a plinth': '342a7ac9',
  'layout/town-core row': 'd7db1d75',
  'layout/second empire': 'd7db1d75',
};
