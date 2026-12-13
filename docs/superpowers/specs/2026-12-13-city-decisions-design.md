# City decisions: one contract between stages (design, draft 2026-12-13)

The city stages adopt the decisions model the levels already follow (`docs/architecture.md`, principles
2–6): names `level.value`, decisions made through one kernel, mandates from anywhere above, and refusals
that climb. This reverses the architecture's "no stage is reworked only for this": now is the time,
before streetscape adds another layer.

## Given (the owner, 2026-12-13)

- **A shared kernel.** A single derivation from site to window is "theoretically the goal", but a single
  contract between stages leaves more freedom within each stage. Stages keep their coordinating rules
  (the district puzzle, the arterial network, divisions that carry roads across pieces). What changes is
  how they name, make, take and store decisions.
- **Pins that no longer fit are dropped, with a toast**: "the best balance between user freedom and model
  conformity". Not adjusted to the nearest candidate, as the levels adjust stored values.
- **Users should have power**: anything may be overridden or defined at any level, at or above where it's
  needed. Block size for one district, `building.style` for one sub-district, no rows in one block.
- **One pass, in two parts.** First the refactor below. Then, before streetscape, the inspector showing
  decisions as the bench does, and facings carried through cuts.

## The city's levels

A city level is a **kind of piece**, and its rule is the stage that divides it. The levels' convention
carries over unchanged: a decision is named for the level that uses it.

| level | pieces | divided by (stage) | into |
|---|---|---|---|
| `site` | the site | terrain | regions, water |
| `region` | flat, slope, hills (terrain land) | districts | districts |
| `district` | district | arterials | superblocks, roads |
| `superblock` | superblock | sub-districts | sub-districts |
| `subdistrict` | sub-district | blocks | blocks, streets |
| `block` | block | lots | lots, open ground |
| `lot` | lot | layout (the grammar's `lot` start) | yards, buildings, … |

The city's `lot` *is* the grammar's `lot` start: the two halves meet there, and `lot.empty` is one
decision for both.

Two kinds of name follow from it:
- **What a piece is**, named for the piece: `region.kind`, `region.elevation`, `district.type`,
  `subdistrict.step`, `block.zone`, `lot.empty` (vacancy becomes a mandate of `lot.empty`, made by the
  lots stage). Like `building.zone`, these are fixed once made: the piece's own rules never retry them.
- **How a piece is divided**, named for the piece being divided, as `body.story-height` is the body's:
  `region.district-size`, `district.curve-radius`, `district.max-grade`, `superblock.subdistrict-size`,
  `subdistrict.block-size`, `subdistrict.max-grade`, `block.lot-size`. The two Max grades, arterial and
  local, stop sharing a word.

Settings that only make sense site-wide stay at `site` (`site.cell-size`, `site.relief`,
`site.river-width`, `site.growth`, `site.redundancy`). Every current setting gets a name; the table is in
the appendix. Display attributes (`districtName`, `roadName`, `address`) and computed ones (`front`,
`edges`, `route`) aren't decisions and keep their names.

## The contract

A stage declares, in place of `settings` and `overridable`:

- **`uses`**: every name its rules read, each with its candidates as today's schema field gives them
  (number range, choice, boolean) and the level that uses it. That's what the panel and the inspector
  offer, where a value may be set (at or above that level), and which stage regenerates when it changes:
  the earliest stage using it, not the stage that made the region it's set on.
- **`makes`**: the names it decides about its own pieces (`district.type`), with how the rule proposes
  candidates for each piece.

`resolveAttr` stays the one channel: own, then ancestors. **The stage panel's settings become values set
on the site**: a mandate at the top, held in the document like any other. The panel shows them by stage as
now. A setting nobody set takes its schema default: the fallback, never drawn.

## The kernel

`stages/decide.ts`, beside the levels' `decide` and with its semantics. A stage calls
`decide(piece, name, candidates)` for a piece it has made (its footprint and its parent known); the
kernel returns, in order:

1. **A value set on the piece or above it** (a user's pin or a mandate): used as is if it's a candidate.
   If it isn't, it's **dropped with a toast** naming the piece, the value and why (the owner's call), and
   the decision is made as if it hadn't been set. A coordinating rule may make a piece's decision for it
   (the puzzle makes each `district.type`): that's a value made above, from the rule's point of view.
2. **A draw**, from a stream of the piece's own: a hash of the stage's seed, the piece's id and the name.
   A pin on one piece then never moves another piece's draws (today's `assignStable` works hard for
   that: the districts' puzzle still needs it, since a pin changes its neighbors' candidates).
3. **The fallback**: the heaviest candidate, or the range's default.

Pins are found by **anchor**, as now: a user's value is stored with the ground point where it was made
and the kind of piece it was set on, and the kernel finds the piece of that kind under it. So a value set
on a district reaches the district, whatever stage made it. A pin that finds no piece of its kind is
dropped with a toast, as now. Several values for one name on one piece: the newest holds.

What a stage decided is stored on the piece as an attribute (as now), plus, for the inspector, the
candidates it chose among and where the value came from (`made here`, `set by the user`, `made above by
…`), in `data.decided`. Kept small: names and candidates, not geometry.

## Values set anywhere

An override today is `{ stage, kind, anchor, settings }`, held only by the stage that made the kind and
only for keys that stage listed. It becomes `{ kind, anchor, values }`: any name some stage uses, on a
piece of any kind at or above that name's level. `stage` is dropped: the pipeline knows which stage made
each kind, so it attaches the value when that stage runs (where it lands), and regenerates from the
earliest stage that uses the name (what it changes). So:

- `subdistrict.block-size` set on a district lands when the districts stage runs and regenerates from the
  blocks stage;
- `building.style` set on a sub-district regenerates only the buildings stage, and reaches every
  building below it through `givenFrom`;
- `district.type` set on a district is a pin the districts stage's kernel checks.

Renames stay display-only values (`name`), as now.

## Refusals that climb

Within a stage the kernel offers `refuse`, as the levels do. Across stages, a refusal can't climb back up
the pipeline (the stage above has finished). Instead **a stage may run rules at a level above its leaves**,
annotating the pieces there: the coordination lives where it must (principle 7), at the time it can.

The first case: **rows**. A row block mandates its lots' party walls, setback, depth and height (today in
the blocks stage), and about 4% of row lots can't take it and end empty. The row decisions move to the
**layout stage, as a block-level rule**: per block, decide the row, lay out its lots, and if lots refuse,
retry the block's row decisions (a shallower setback, a shallower depth, no row) before any lot falls
back to empty. The decisions are stored on the block as now (`layout.*` and `building.row` attributes).
The buildings stage already runs per lot above its leaves; it keeps doing so.

Higher up, repairs and counts stay (a district refusing costs whole subtrees): the districts' budget
overflows and repairs, the arterials' compromises. They're the coordinating rules' own business.

## Build order

1. **Names and the contract**: `uses` and `makes` for every stage, every setting renamed, the panel's
   settings stored as values on the site, `regenerateFrom` by the earliest user of a name. Stages read
   through `attr(piece, name)` rather than the stage-wide `settings`, so a value set below takes effect.
   The bridge drops its hand copy of the zone (`layout.zone` reads `block.zone` given from above).
2. **Values set anywhere**: the new override, landing by anchor and kind, dropped with a toast when it
   finds nothing or isn't a candidate.
3. **The kernel**, adopted stage by stage, bottom up: lots (`lot.empty`), blocks (`block.zone`),
   sub-districts (`subdistrict.step`), districts (`district.type`, through the puzzle), terrain
   (`region.elevation`). Per-piece streams. `data.decided`.
4. **Rows in the layout stage**, retrying before a lot goes empty.
5. Then, before streetscape: **the inspector** showing decisions as the bench does (candidates, where
   each was made, what's set above, set anything at or above where it's used), and **facings carried
   through cuts**.

Every step changes the generated city (new names, new streams): no legacy data, so regenerate. Each step
updates `docs/architecture.md`'s departures.

## Open

- **Per-step tables.** Block depth, length and collector spacing come from a table by step (`depth5`,
  …, `STEP_BLOCKS`), scaled by Block size. Proposal: the table stays the fallback, computed from the
  piece's step, and `subdistrict.block-depth` (…) set anywhere above overrides it for the pieces below.
  The panel's per-step sliders become values on the site named by step (`subdistrict.block-depth-5`)
  until there's a better way to say "for step 5".
- **Which settings are only site-wide.** Some can't sensibly differ by piece (cell size, river width,
  site size). They're `site.*` and can be set only on the site.
- **Continuous choices** (Voronoi seeds, cut positions) stay draws from the stage's stream, not
  decisions: the city stores its regions resolved.

## Appendix: settings renamed

| stage | today | name |
|---|---|---|
| terrain | cellSize, regionSize, relief, hilliness, irregularity, flatWidth, river, riverWidth, shore, ponds, pondSize | `site.cell-size`, `site.region-size`, `site.relief`, `site.hilliness`, `site.irregularity`, `site.flat-width`, `site.river`, `site.river-width`, `site.shore`, `site.ponds`, `site.pond-size` |
| terrain | elevation (pin) | `region.elevation` |
| districts | districtSize | `region.district-size` |
| districts | growth, settlements | `site.growth`, `site.settlements` |
| districts | type (pin) | `district.type` |
| arterials | spacing, curveRadius, maxGrade, usableWidth, junctionAngle, borderRoads | `district.spacing`, `district.curve-radius`, `district.max-grade`, `district.usable-width`, `district.junction-angle`, `district.border-roads` |
| arterials | roadWidth, exits, redundancy | `site.road-width`, `site.exits`, `site.redundancy` |
| sub-districts | subdistrictSize, openLand, variation | `superblock.subdistrict-size`, `superblock.open-land`, `site.variation` |
| sub-districts | step (pin) | `subdistrict.step` |
| blocks | blockSize, localGrade, collectorWidth, localWidth | `subdistrict.block-size`, `subdistrict.max-grade`, `subdistrict.collector-width`, `subdistrict.local-width` |
| blocks | depthN, lengthN, collectorsN | `subdistrict.block-depth-N`, `subdistrict.block-length-N`, `subdistrict.collector-spacing-N` |
| blocks | rowStorefront, rowOther | `block.row-shops`, `block.row-other` (used by the layout stage's block rule, step 4) |
| blocks | zone (pin) | `block.zone` |
| lots | lotSize | `block.lot-size` |
| lots | ruralVacancy, suburbanVacancy | `block.vacancy` (one name; its default by district type) |
