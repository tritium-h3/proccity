// Fingerprints of each starting level's model at fixed inputs (levels.test.ts): a change that alters
// one is recorded here on purpose. Saved data isn't kept compatible while the grammar is explored:
// cities are regenerated. PRINT_FINGERPRINTS=1 npx vitest run src/levels prints them.

export const FINGERPRINTS: Record<string, string> = {
  'massing/fallbacks': '910038dd',
  'massing/skewed corner on a plinth': '18c25f49',
  'massing/town-core row': '910038dd',
  'massing/second empire': '910038dd',
  'building/fallbacks': 'cbb7bda9',
  'building/skewed corner on a plinth': '23621029',
  'building/town-core row': '3a999bac',
  'building/second empire': 'ec2fc33c',
  'barrier/fallbacks': '68f99b71',
  'barrier/skewed corner on a plinth': 'dde56245',
  'barrier/town-core row': '68f99b71',
  'barrier/second empire': '68f99b71',
  'lot/fallbacks': '86491b65',
  'lot/skewed corner on a plinth': 'b75cd559',
  'lot/town-core row': '86491b65',
  'lot/second empire': '86491b65',
};
