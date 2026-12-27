# One grammar, site to window (design, draft 2026-12-13)

The city's stages and the structures' levels follow one model (`docs/architecture.md`, principles 2–6):
one library of levels from the site down to a window, one kernel for decisions, names `level.value`,
values set from anywhere above, and refusals that climb. Today the two halves follow it to different
degrees, and the city barely: its decisions are bare attributes (`type`, `step`, `zone`), its settings
are global sliders, its pins follow their own rules. This is the pass that brings them together, before
streetscape adds another layer. It reverses the architecture's "no stage is reworked only for this".

## Given (the owner, 2026-12-13)

- **One contract.** A single derivation from site to window is "theoretically the goal", but a single
  contract between stages leaves more freedom within each stage.
- **No split between the city and its structures.** There is no line at the lot: the levels above it and
  below it are levels of one grammar. What differs between levels (the geometry they divide, whether
  their pieces are stored resolved or as a description) is each level's own choice.
- **Refusals never cross a stage.** A stage's end is where a person can look at what's there, adjust it
  and approve it; a later stage doesn't reconsider an earlier one's decisions.
- **A user's value that no longer fits is dropped, with a toast**: "the best balance between user
  freedom and model conformity".
- **Users have power**: anything may be set at any level at or above where it's used. Block size for one
  district, `building.style` for one sub-district, no rows in one block.
- **One pass of work, in two parts**: this refactor, then, before streetscape, the inspector showing
  decisions as the bench does and facings carried through cuts.

## Levels and stages

**A level** is a kind of piece and the rule that divides it. The library holds every level from `site` to
`window-bay`, each defined once, each declaring the names it **uses** (with their candidates) and the names
it **makes**. **A stage** is a pass: it runs some levels' rules over the whole site, and its end is a
stopping point (the editor steps through stages, a person approves one before the next).

| stage | runs the levels | dividing | into |
|---|---|---|---|
| terrain | `site` | the site | regions, water |
| districts | `region` | flat, slope and hills regions | districts |
| arterials | `district` | districts | superblocks, roads |
| sub-districts | `superblock` | superblocks | sub-districts |
| blocks | `subdistrict` | sub-districts | blocks, streets |
| lots | `block` | blocks | lots, open ground |
| layout | `lot`, `layout` (and the block's rows, below) | lots | buildings, yards, … |
| buildings | `building` and everything below it | buildings | parts, stories, walls, … |

**A rule may coordinate the pieces below it** (principle 7): the district puzzle is a rule at the site
deciding every district's type, the blocks' one queue for the whole site divides every sub-district
together, the arterial network is planned across districts. That's a rule's freedom, not a different
kind of level. Likewise what's stored: the city's regions are stored resolved (cheaper to keep than to
rebuild), a building as its description; each level chooses (principle 8). And the geometry: regions are
multipolygons, a building's pieces convex shapes; an operation refuses what it can't cut, as the cutting
operations already refuse compounds.

## Names

The convention the levels follow, everywhere: **a decision is named for the level that uses it**.

- **What a piece is**, named for the piece: `region.elevation`, `district.type`, `subdistrict.step`,
  `block.zone`, `lot.empty`, `building.zone`. Fixed once made: the piece's own rule never retries it. The
  city's vacancy becomes a value of `lot.empty` set by the lots stage, so the empty lot is one decision
  however it comes about.
- **How a piece is divided**, named for the piece being divided, as `body.story-height` is the body's:
  `region.district-size`, `district.curve-radius`, `district.max-grade`, `superblock.subdistrict-size`,
  `subdistrict.block-size`, `subdistrict.max-grade`, `block.lot-size`. The arterial and local Max grades
  stop sharing a word.

Settings that can only be site-wide (cell size, river width) are `site.*`. Every setting is renamed in the
appendix. Display attributes (`districtName`, `roadName`, `address`) and computed ones (`front`, `edges`,
`route`) aren't decisions and keep their names.

With every name known to the library, the bridge (`givenFrom`) needs no list of which names cross: every
`level.value` above a piece reaches it, and the layout's hand copy of the zone into `layout.zone` goes
(the layout reads `block.zone`).

## The kernel

One module, `levels/decide.ts`, holding what `derive` does today when a rule calls `kit.decide`, used by
every level's rule, whichever stage runs it. Given a piece, a name and candidates, in order:

1. **A value set on the piece or above it**, by a user or by a rule above: used as is if it's a candidate.
   If a user's value isn't, it's **dropped with a toast** (what, where, why) and the decision is made as
   if it hadn't been set; if a rule's value isn't, the piece **refuses**.
2. **A stored value** (a description being rebuilt): used if it fits, else the nearest candidate, marked
   adjusted. This is the generator replaying itself, not a user's choice, so it adjusts rather than drops.
3. **A draw** from the piece's own stream: a hash of the stage's seed, the piece's id and the name. A
   value set on one piece then never moves another's draws.
4. **The fallback**: the heaviest candidate, or the range's default.

So the line that matters is **who set a value** (a user's is dropped when it doesn't fit, the generator's
adjusts), not which level it's on.

What was decided is kept on the piece: the value as an attribute, as now, and for the inspector the
candidates and where the value came from (made here, set by a user, made above by which level), as the
derivation tree keeps them for a building.

## Values set anywhere

A user's value is `{ level, anchor, values }`: any names some level uses, set on a piece of a level at
or above where they're used, found by the anchor (the ground point where it was made) as pins are found
today. It lands when the stage making that level's pieces runs, and changing it regenerates from the
earliest stage that **uses** a name in it. So:

- `subdistrict.block-size` on a district lands when the districts stage runs and regenerates from the
  blocks stage;
- `building.style` on a sub-district regenerates only the buildings stage, reaching every building below;
- `district.type` on a district is checked by the site's puzzle when it decides that district.

**The stage panel's settings are values set on the site**, shown by stage as now. A name nobody set
takes its default. Renames stay display-only values (`name`).

A value finding no piece of its level under its anchor, or a value that's not a candidate, is dropped
with a toast. Several on one piece for one name: the newest holds.

Inside a building the same holds, with the anchor a point in the building (a wall, a story); that comes
with the inspector, part two.

## Refusals

A refusal climbs through levels **within its stage** and stops at the stage's start. Every stage's lowest
level has a fallback that always works: undeveloped land, an empty lot, a building drawn as its box.

**Rows** are the first case. Today the blocks stage decides that a block is a row (party walls, setback,
depth, height) and about 4% of row lots can't take it and end empty: the lot refuses and nothing above it
in its stage can retry. Rows are about layout, so the row decisions move to the **layout stage**, as the
block's level running first: per block, decide the row, lay out its lots, and if lots refuse, retry the
row (a shallower setback, a shallower depth, no row) before any lot falls back to empty. The blocks
stage's zones and shapes are untouched. The decisions are stored on the block, as now.

## Build order

1. **One library of names**: every level declares what it uses and makes; every setting renamed; levels
   read through `attr(piece, name)`, never a stage-wide `settings`, so a value set below takes effect;
   `regenerateFrom` by the earliest user of a name; `givenFrom` takes every known name.
2. **Values set anywhere**: `{ level, anchor, values }`, the panel's settings as values on the site,
   dropped with a toast when they find nothing or don't fit.
3. **The kernel**: `levels/decide.ts`, out of `derive`, then adopted level by level from the bottom of
   the city up: `lot.empty`, `block.zone`, `subdistrict.step`, `district.type` (through the puzzle),
   `region.elevation`. Per-piece streams.
4. **Rows in the layout stage**, retried before a lot goes empty.
5. (Designed in `2026-12-27-decisions-inspector-design.md`.) Then, before streetscape: **the inspector** (decisions as the bench shows them, set anything at or
   above where it's used, inside buildings too) and **facings carried through cuts**.

Every step changes the generated city: no legacy data, so regenerate. Each step updates
`docs/architecture.md`, whose "two halves" become one grammar in several stages.

## Open

- **Per-step tables.** Block depth, length and collector spacing come from a table by step (`STEP_BLOCKS`),
  scaled by Block size. Proposal: the table is the fallback, computed from the piece's step, and a value
  set anywhere above overrides it for the pieces below. The panel's per-step sliders become site values
  named by step (`subdistrict.block-depth-5`) until there's a better way to say "for step 5".
- **One value per name per tree.** Inside a building, a name has one value (`made`): what the owner's
  mixed-use building (a commercial part and a residential part, each its own style) can't have. Values
  found by where they were made point the way; fixed when that building is built.
- **Continuous choices** (Voronoi seeds, cut positions) stay draws from the stage's stream, not decisions:
  the regions are stored resolved.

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
| blocks | rowStorefront, rowOther | `block.row-shops`, `block.row-other` (used by the block's rows in the layout stage) |
| blocks | zone (pin) | `block.zone` |
| lots | lotSize | `block.lot-size` |
| lots | ruralVacancy, suburbanVacancy | `block.vacancy` (one name; its default by district type) |

## As built: step 1 (2026-12-13)

- **Settings** go by the appendix's names. Each stage keeps its code's field names and maps them
  (`TERRAIN_NAMES`, …, `BLOCKS_NAMES` with the per-step table) at its boundary: `settingsFrom` throws on
  a name the stage doesn't use, which found every test still on an old name; `byName` maps the other way
  for tests. A saved city's stale names are dropped on load (`editor/normalize.ts`), never in generation.
  Vacancy kept two names (`block.vacancy-rural`, `block.vacancy-suburban`): one name with a default by
  district type waits for values read per piece (step 2).
- **What a piece is**: `district.type` (also on the sub-districts, blocks and streets that copied it as
  `district`), `subdistrict.step`, `block.zone`, `region.elevation` (the flat's level and its pin), and a
  vacant lot's `lot.empty: 'yes'`. Pins use the names as their keys.
- **Known names**: the city's levels (`levels/city.ts`) are known to `derive`, `givenFrom` and the bench.
  The zone is one decision, `block.zone`, in the layout and building levels alike (both took it by hand
  as `layout.zone` and `building.zone`); on the bench the start stands in for the levels above it. A
  building stores only what it took from above (`data.building.given`), not all its ancestry carries.
- Every test passes unchanged in what it checks; the building fingerprints didn't move. A fresh city
  generated through every stage in Chrome.

## As built: step 2 (2026-12-13)

- **The layer.** A user's value is an override like a pin (`{ stage, kind, anchor, settings }`, made on
  the piece's own stage), its keys setting names. `resolveOverrides` sorts what lands: a key in the
  stage's `overridable` is a pin and goes into the piece's attributes as before; a setting goes into a
  **value layer** beside the tree (`ValueLayer`, `stages/settings.ts`), never into attributes, so a
  saved tree holds only what the generator made. The layer is landed afresh on every generate: the
  values of the stages before the one regenerating, then each stage's as it runs. `resolveAttr` reads a
  piece's own attributes, then the layer on it, then each ancestor's (attributes, then layer), then the
  stage's setting.
- **Where a value may be set** (`stages/values.ts`): on a piece of the setting's level or above, never on
  the site (the panel is the site's). The city's kinds map to levels (`flat`, `slope`, `hills` are
  regions; roads, water and a lot's ground pieces have none, and take only pins). A setting a stage
  reads higher than its name's level says so with `setAt`: `subdistrict.collector-width` and the
  arterials' routing (`district.spacing`, `.junction-angle`, `.curve-radius`, `.max-grade`,
  `.usable-width`) are site-wide (`setAt: 'site'`), since one road crosses many districts; the row
  shares (`block.row-*`) are read per sub-district. Terrain's are all `site.*`.
- **Read per piece**: each stage reads its settings at the piece it divides (`settingsAt(attr, NAMES,
  site)`): district size per region, border roads per district, sub-district size and open land per
  superblock, every blocks setting but the site-wide ones per sub-district (the traced fields are
  cached per family and grade), lot size and vacancy per block.
- **Regenerating**: a value regenerates from the stage that uses its name (`settingNamed`), not the
  stage of the piece it's on; a pin from its own stage.
- **The inspector** lists under **Set here** every setting the selected piece may take, by stage and
  folded by group, each showing its value here, inherited from the nearest piece above that sets it, or
  the site's; set here it's marked, with Remove. In Chrome: Block size ×2 on one district doubled its
  blocks and left the others alone.
- Not yet: vacancy stays two names (one name, with a default by district type, comes with the kernel's
  candidates); a value that's no candidate is dropped only by range (the kernel's step 3).

## As built: step 3 (2026-12-13)

- **The kernel** is `levels/decide.ts`: `choose(rule, name, candidates, { set, stored, rng })` in the
  spec's order (a value set on the piece or above it: a rule's refuses if it isn't a candidate, a user's
  is dropped and the decision made without it; stored, else the nearest candidate; drawn; the fallback),
  with `fits`, `nearest`, `draw` (a weight of 0 is never drawn but may be set), `options` and
  `pieceStream(seed, id, name)`. `derive` uses it for each decision and keeps its retries on top (the
  value chosen is a piece's first option); the building fingerprints didn't move.
- **The city's binding** is `stages/kernel.ts` (`StageInput.kernel`, and `seed` for the streams;
  `kernelOf(input)` makes one for a stage run alone in a test). `given(piece, name, candidates)` finds a
  value set on the piece by its anchor among the stage's overrides (the piece is being made, so it isn't
  in the tree), else on the nearest piece above it: a user's in the layer, a rule's in the attributes.
  `decide` adds the piece's own stream and the fallback. It counts, per user's value, the pieces it held
  on and missed (the last time each piece was asked: terrain asks for levels several times), with why.
- **A stage's decisions are fields** (`Stage.decisions`), settable like settings (`values.ts`;
  `SettingField.on` limits one to some kinds at its level: an elevation only on a flat):
  `region.elevation` (terrain), `district.type` (districts), `subdistrict.step` (sub-districts),
  `block.zone` (blocks), `lot.empty` (lots). Their pins and `validateOverride` are gone: the kernel
  decides what fits (a flat's elevation within its minimum and 400 m, a district's type among those its
  terrain allows, a step among its type's or Undeveloped, a zone among its district's that face a road it
  borders, an empty lot always). The puzzle and the steps' assignment still coordinate (principle 7):
  they take the given values as pins (`given`) and fill the rest with their own rules.
- **Telling the user**: a value on a piece that can't take it is dropped, with why (`block.zone: HC
  (here: UO, UCO, UCOR)`); one set above that some pieces below can't take stays, with a toast
  (`"block.zone: HC" on a district doesn't hold on 475 of 475 blocks (here: …)`, `not-held`).
- **Streams**: a zone, an empty lot and a sub-district's Undeveloped draw are each the piece's own. The
  districts' fill keeps its one seed (a coordinating rule, replayed for each refill). The stage streams
  that cut geometry are untouched, so cuts didn't move; zones, empty lots and Undeveloped sub-districts
  were drawn again (seed 1: 5 Undeveloped sub-districts instead of 10, 4,240 blocks instead of 3,811; the
  zone mix is the same).
- **The inspector**'s Set here lists decisions with the settings; a choice nobody set shows "—" (left
  to the generator), and picking "—" removes the value set here.
- **Found on the way**: `fromTree` (`clipper.ts`) gave a hole to an island inside it (the smallest outer
  around its probe), so the island came out negative, was filtered out, and the hole was lost: a campus
  lot's parking covered its two buildings. A hole's home is now bigger than it, and its probe tries the
  longest edges.
- Not yet: what the kernel decided isn't stored with its source and candidates (the inspector, step 5,
  needs it); the structures' decisions (`building.style`, `layout.*`) aren't fields yet, so a user can't
  set them on a sub-district (step 5); vacancy stays two settings (the owner has concerns, for later).

## As built: step 4 (2026-12-13)

- **Rows moved to the layout stage** as the block's level (`stages/layout/rows.ts`, `blockRow`): the
  blocks stage decides zones and shapes only (it still draws the rows' old seed, so its cuts didn't
  move). Per block the layout stage decides the row through the kernel (each decision from the block's
  own stream), lays out its lots under it, and while a lot that the row made refuse would end empty (laid
  without the row it builds), tries again: the shallowest building, then the shallowest setback too, then
  no row. A row a user set (`layout.party-wall`, "Rows", a decision of the layout stage settable on a
  block or above, `setAt: 'block'`) isn't retried away. The Row blocks shares are the layout stage's
  settings now (`block.row-shops`, `block.row-other`).
- The row is stored on the block as the layout stage's data (`data.row`, pruned with the stage), and a
  lot is given it with everything named above it (`givenAt`), in the layout and buildings stages alike.
- The kernel's `given` looks at the piece itself when it's already in the tree (a block, when its row is
  decided a stage after it was made).
- Seed 1: empty lots 701 → 188 (2.9% → 0.8%); 1,181 row blocks, 304 retries, 40 rows given up. Seed 2:
  280 → 43. The layout stage takes about 8% longer (a lot left empty is laid again without the row, to
  tell whether the row was why).
