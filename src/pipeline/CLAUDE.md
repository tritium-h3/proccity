# The pipeline

**`pipeline/`** (`2026-12-28-own-rules-design.md`; parts 1–3 built): `generate.ts` takes away what's to be made again and runs the
stages' rules in order, through `generatedThrough`. Each stage gets its own seed (`stageSeed(citySeed, id, seedOffset)`),
so regenerating stage k never disturbs earlier stages and undo is exact.
**A stage is a place to stop and look; its rules are for a kind of piece**: `run` for the whole site, `subdistrict` for one
sub-district, `block` (`BlockRule`) for one block. The blocks stage has all three: each sub-district's streets and blocks (`blocks/subdistrict.ts`), then
the streets joined up and named over the site, then each block's zone.
**A sub-district's rule is handed plain data** (`hand`: its shape, the roads beside it, what's open beyond it, its crossings, the ground's slope, its settings) and
sees nothing else; the digest is of all of that, so nothing has to be listed. Handed the same, it's kept: what was made of it is read back from the tree (`made`).
A block's rule gets the block and a kit, never the tree: the way down to it is a stand-in
holding only the names the rules list (`reads`, `settles`, their settings).
**A block is made again only if what it's handed changed** (`blocks.ts`; the owner: changes are minimized, but correct): it keeps a digest of
that (`data.handed`: its shape, sides, relief, what's declared above it and in it). **Anything new a block's rules are to know must be
handed to it, and be in the digest.** Its streets' names, numbers
and ids aren't (only its lots' addresses use them): where only those moved, the page gives its lots their addresses again (`readdressed`).
**Blocks are made several at once** (`makers.ts`): `generateIter` yields them as a `Batch` of plain data, each block to go through every
stage's rule for blocks in one go, and is handed them back made. `makeBlocks` is the one way they're made: in place for tests, scripts and fewer than 60, else shared among up
to 8 workers (`maker.ts`; a setting can say how many), 40 at a time. So a stage's rule for blocks can't follow a later stage's rule for the site, and nothing a rule keeps in a module may
carry from one block to the next. If a worker fails or can't load, the generation worker makes the batch itself. Seed 1 in Chrome: 20 s in place, 11 s with 4 workers,
9.5 s with 8; 12 gain nothing.
What a piece draws comes from its own stream, never from how many were made before it.
**An edit has one path**: `rework` (`editor/history.ts`) says which rules run again (`Run`, `run.ts`: the site's from a stage, the blocks' from a stage) and on which edits' account; `ask` (`edit.ts`) sends only what that needs, and `put` puts back what's made. Everything else stays the
very same object, which `changedPieces` relies on: **never change a tree in place on the page**.
(Don't key stored objects by ids: thousands with keys of their own made copying a whole city twice as slow. A list.) Seed 1: a block's zone 0.03 s, a sub-district's
heights 1.2 s, a value the streets are cut by 2–3 s. Sliders generate once they rest.
**Each piece tells how it went** (`data.report`, `reports.ts`): each block, and the site for the stages that make the whole of it, keeps what each
stage counted and how users' values fared. The city's (`countsOf`) is the sum, over blocks kept and made alike, so a partial run judges a value
as a whole one does. The user is told only of what misses more than it did (`told`).
**What gives up at a stage's boundary is logged, never kept** (`gaveUp.ts`, `GenerateResult.gaveUp`; the owner, 2026-12-29): refusals don't
cross stages, so a stage must not hand down what the next can't make. The page logs what a run gave up on to the console;
`npx tsx scripts/gave-up.ts [seed] [word]` lists a whole city's by kind, and in full those with the word. **Run it when a stage's rules change,
and tell the owner what it shows**; `buildings/stage.test.ts` lists the kinds known. An empty lot isn't one: it's a fine fallback
(perhaps a pocket park or a monument one day).
**A user's value moves only what it makes impossible** (the owner, 2026-12-27): a lot or building users declared
something on is first derived without it (`withoutUsers`, on its usual stream), then with it, keeping what it drew
(`BuildInput.keep`): a value that still fits stays, a number moves to its nearest step, a choice is drawn again from
the decision's own stream. So it never depends on the order of edits, and undo is exact. `data.drawn` holds a lot's
layout as drawn, where that differs, so its buildings keep to theirs (matched by role: a garage renumbers them).
After a run the selection is found again by `editor/reselect.ts` (a click on a wall lies outside the footprint).
**Any edit is tested against making the whole city again** (`anyEdit.ts`; `VITE_EDITS=<n> npx vitest run src/pipeline/anyEdit` tries other
pieces and values): every decision in the catalog, by the page's own route (`edit.ts`: what's sent, and how what comes back is put in), then
undone. A value that holds nowhere is removed, and what it reached made once more without it.
`overrides.ts` re-attaches each override to the region under its anchor point, or drops
it with a toast message. Generation runs in a **Web Worker** (`worker.ts`/`client.ts`),
with latest-wins tickets so stale results are never applied.
