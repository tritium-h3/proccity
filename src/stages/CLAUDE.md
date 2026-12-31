# Stages

**`stages/`: the stage contract** (`types.ts`). A stage declares a settings schema (the
editor builds UI from it) and optional per-kind `overridable` local settings, and its
`run()` (or a block's rule, `src/pipeline/`) attaches children to leaves and may annotate existing regions
(`StageOutput.data`). It also receives `overridesForStage`, for stages whose overrides
shape their own output (terrain's flat `elevation`). An optional `overrideScope(node)` makes
several regions one override target, where the newest edit wins across them; terrain uses it
so a split flat's pieces, which share a level, can't hold conflicting elevations. Stages are pure: no DOM, no
Three.js. Test-only fake stages live in `stages/testing.ts` and are never in `STAGES`. Attributes
inherit down the tree through `resolveAttr` (own > ancestors > stage setting).
**Settings are named `level.value`** for the level that uses them (`site.cell-size`,
`subdistrict.block-size`, `district.max-grade`; `2026-12-13-one-grammar-design.md`): a stage's
`*_NAMES` maps its code's field names to them, and `settingsFrom` reads them at the stage's boundary,
throwing on a name the stage doesn't use (a test on an old name would otherwise run on the default);
`byName` goes the other way for tests. A declared name nothing knows is kept, shown
(Not known here) and read by nothing (`nameKnown`; the owner, 2026-12-29: it may be a future module's).
**One kind of value** (`2026-12-27-decisions-inspector-design.md`, built): every setting is a decision, listed
once in the catalog (`stages/catalog.ts`; a structure's beside their rules, `levels/library.ts` `DECISIONS`) with
its kind (number, choice, yes or no) and widest value. Undeclared is a real state: `doc.parameters` (the top of the
tree, above the site) holds only what's declared for the whole city, and an untouched slider stores nothing.
**What a user declares** is an answer or a limit (a range, a selection), on any piece at or above the level that
uses it (`stages/values.ts`; `setAt` where it's read higher), or on a piece inside a building (`Override.piece`).
It lands in a **layer** beside the tree on every generate, never in attrs. **Each value is stored once, where it
was declared or drawn**: `stages/declared.ts` (`declarer`) walks down from the parameters to find what holds,
for generating, drawing and the inspector (`pipeline/declaredIn.ts`); `heldBy` looks up a district's type.
**Rules only narrow; a user may override** (`effective`: the nearest user's, then the rules' below it), and
nothing in the saved data marks an override. Stages read their settings per piece with `settingsAt`.
**One kernel**: `levels/decide.ts` (`choose`, `pieceStream`) makes every decision, `derive`'s and the city's.
Candidates tell what's **usual** (drawn and retried) from what's possible (`unusual`, `usual`: a user's to
declare). City stages ask `kernelOf(input)` (`given`, `decide`). **Giving way** (`givingWay`): a piece that can't
be built drops the user's values one at a time, the most distant first, on that piece only, and notes which
(`data.gaveWay`). `generate` adds up how each fared: `not-held` stays, `nowhere` is removed (parameters too).
**Adding a stage:** a module, a line in `stages/index.ts`, and a renderer in
`scene/renderers/`. Cities saved before it can't be opened (`isCurrent`), since `generatedThrough` is an index.
