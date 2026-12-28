// The levels above the lot (docs/superpowers/specs/2026-12-13-one-grammar-design.md): one grammar from
// the site to a window. Their rules are the city's stages (the site's is terrain, a region's districts,
// …, a block's lots), which run over the whole site at once; the lot and everything below it are rules
// in the library (`library.ts`). A name for any of them is `level.value`, and a value made at one of
// them reaches every piece below it. A street is beside the block: a sub-district's (or an arterial, a
// district's), dividing into what crosses it
// (`stages/streets/`) and its block sides (`stages/furniture/`).

export const CITY_LEVELS: ReadonlySet<string> = new Set(['site', 'region', 'district', 'superblock', 'subdistrict', 'block', 'street', 'junction', 'curbside']);

/** Whether a level is known: one of the library's (or a test's own) or one of the city's. */
export const isLevel = (level: string, levels: Record<string, unknown>) => level in levels || CITY_LEVELS.has(level);
