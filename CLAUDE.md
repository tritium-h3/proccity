# proccity — procedural 3D cities in the browser

A standalone project (own repo, own service, own ports) linked from the `pages` gallery.
Conventions follow `~/.claude/CLAUDE.md`; this file covers what's specific here.

## What it is

A **shape grammar** for cities, built in stages (terrain → districts → arterials → blocks →
lots → lot sections → building parts). Each stage **divides** the regions the previous one
produced, never adds. The design is `docs/superpowers/specs/2026-11-20-foundation-design.md`.
Stages so far: **terrain**, now v2 (`docs/superpowers/specs/2026-11-21-terrain-v2-design.md`;
v1's height-grid design is superseded; its heights are `2026-12-30-terrain-grades-design.md`'s), and **districts**
(`docs/superpowers/specs/2026-11-23-districts-design.md`; the owner's zoning notes are in
`docs/notes/zoningBlocks.md`), **arterials**
(`docs/superpowers/specs/2026-11-23-arterials-design.md`), **sub-districts**
(`docs/superpowers/specs/2026-11-27-subdistricts-design.md`), **blocks**
(`docs/superpowers/specs/2026-11-25-blocks-design.md`), **lots**
(`docs/superpowers/specs/2026-11-27-lots-design.md`) and **lot layout**
(`docs/superpowers/specs/2026-12-06-structures-catalog-design.md`) and **buildings**
(`docs/superpowers/specs/2026-12-12-buildings-stage-design.md`) and **streets**
(`docs/superpowers/specs/2026-12-27-streetscape-design.md`, built in five steps: cross-sections, junctions, curbs and bridges, and **street furniture** in two parts). **One grammar, site to window**
(`docs/superpowers/specs/2026-12-13-one-grammar-design.md`, steps 1–4 done) brought the stages under the
levels' decisions model: one library of levels, stages as passes, refusals stopping at a stage. Its last
step is `2026-12-27-decisions-inspector-design.md` (built: every value a decision, and the inspector). Each real stage is designed with the
owner one at a time.

**Defaults (2026-11-25, the owner's numbers):** sites are **10 km** (the slider runs 5–60 km),
with regions of 2,500 ha, flats 3 cells deep, 200 ha ponds, 600 ha districts and gateways
1,500 m apart (the spacing was measured: 2,000 m crowded gateways on 600 ha districts). Cells stay
1.8 km, so hills are rare at 10 km (about 30 cells); 1.2 km cells bring them back at twice the
slivers. A 10 km city generates in under a second. Tests of the 30 km scale pin its old defaults
(`LARGE_SCALE`, `stages/testing.ts`).

**Scale (2026-11-24, `docs/superpowers/specs/2026-11-24-city-scale-design.md`):** sites were
**30 km** by default until 2026-11-25. Layout sizes grew ×15 from the original 2 km
(1.8 km terrain cells, ~4,500 ha regions, ~1,800 ha districts, 900 ha ponds), and the
structure stayed the same: about the same numbers of cells, regions, districts and
triangles. Relief (the highest land may climb) is 600 m, rivers 150 m wide, roads 25 m wide, and arterials about 2 km
apart. **No layout distance is hard-coded in metres:** each derives from a setting (cell
size, river width, district size, spacing, site size), giving the old values at the old
settings. Physical things don't scale: road width, max grade, vertical tolerances, park
width. Tests written at 2 km pass `SMALL_SCALE` (`stages/testing.ts`), and 30 km tests check
that the structure holds. A saved city keeps its own settings and site size.

**Towards buildings (2026-12-04; a guide, not a contract: "a voyage of exploration"):** 1. structures
and the bench (`docs/superpowers/specs/2026-12-04-templates-bench-design.md`, done); 1b. the
**building grammar** (`docs/superpowers/specs/2026-12-05-building-grammar-design.md`, done; refined
by `2026-12-06-grammar-refinements-design.md`: attributes, choices, the derivation bench; by
`2026-12-06-decisions-design.md`: one channel, decisions made at the lowest level; and by
`2026-12-06-levels-design.md`: **no templates, one library of levels**, all done): levels are rules
that subdivide a structure's volume, each piece narrowing the context (what each side faces and how
far; entrances in meters) down to stories, walls and bays; 2. lot layout as more levels of the same
grammar (main structure, outbuildings, yard, decorations), as boxes; 3. other zones; 4. the buildings
stage in the city; 5. more levels. Back in the city: structure footprints first, then buildings.
**Decisions span the whole grammar** (the owner, 2026-12-06): a decision is named for the level that
uses it and made by default at the lowest level whose pieces must agree on it, but **any level above may
make it instead**. The owner (2026-12-27) refined "a decision made above always wins": rules narrow what's
declared above them, a user may override it (`docs/architecture.md`). A dense block decides that its lots are
townhomes, with their setback, height, roof form and pitch; a suburban subdivision mandates
`building.style`. A mandate that doesn't fit makes the piece refuse, and **refusals climb**: each level
retries its own decisions, and **an empty lot is the last fallback**.
**We're exploring: saved data is never kept compatible** (the owner, 2026-12-06). Change formats
freely and regenerate; no versions or migrations.
**A saved thing is a starting level plus its decisions, never a seed** (the owner); a city may store such a
description instead of resolved geometry, as long as it rebuilds deterministically. Generating the
city lazily, by area, is a door kept open: keep layout and building local to a lot.

## Design principle

**When something new doesn't fit, adjusting the architecture is much preferred to an exception** (the owner,
2026-12-28): this is a framework for generating things. But it's a preference, not a law. Where an exception makes
sense, the architecture isn't reworked for one case.

**Before fixing one case, ask what general question it's an instance of** (the owner, 2026-12-28), and answer that first; then
decide how much to build. Recalculation is the example: asking "which stages can run for one lot?" took three mechanisms, where
"what is each piece handed?" needs one (`docs/superpowers/specs/2026-12-28-handed-down-design.md`).

## Architecture (`src/`)

**`docs/architecture.md` is how it works, overall**: the definitions (piece, level, rule, decision,
declare, undeclared, default, restriction, option, settle, give way), how a decision is settled, the
principles, and **where the code still departs**. Use its words. The owner (2026-12-06): get there by
rearchitecting as we go, not by a rewrite. When you rework a stage, move it towards the principles and
update the document's list of departures.

- **`doc/`: the city document.** `CityDoc` (format `'proccity/1'`) holds a tree of
  `RegionNode`s with **resolved geometry**, so a saved city never needs the generator to
  be reproduced. Every region is a **slab**: a footprint multipolygon plus a height range in
  metres *above ground* (`high: null` = open to the sky). Node ids are paths
  (`site/flat:1`). `validate.ts` refuses anything not `proccity/1`.
  Regions can carry bulky `data` (`ground`, `course`, `profile`, `stats`), tagged in
  `dataStage` by the stage that wrote it, so pruning that stage removes it.
  **`data.ground` is a region's own triangulated surface: absolute elevations (m above sea
  level). Slab heights stay above-ground.** `doc/ground.ts` queries it, including
  `groundHeightAt`. (`heightfield` is v1-only, decoded just so old saves validate.)
- **`grammar/`: pure geometry.** `split` (along x, z or y; sizes in metres or `'1r'`
  weights), `cut`, `inset`, `band`, plus polygon helpers. `clipper.ts` is the **only** file
  importing the polygon library (`clipper2-ts`; `clipper2-js` was tried and is broken,
  see its header). `checkPartition` enforces the **subtractive invariant**: children
  partition their parent volume, checked band by band in height. The worker runs it in
  dev builds and logs violations.
- **`stages/`: the stage contract** (`types.ts`). A stage declares a settings schema (the
  editor builds UI from it) and optional per-kind `overridable` local settings, and its
  `run()` (or a block's rule, `pipeline/` below) attaches children to leaves and may annotate existing regions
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
  `scene/renderers/`. A stage inserted mid-pipeline steps older saved cities back to just before it
  (`editor/normalize.ts`), since `generatedThrough` is an index.
- **`stages/terrain/` (v2, all polygons):**
  - `water.ts`: the sea and river carve the site, with a gentle coast. The river falls
    0.2% (`RIVER_FALL`), and lies lower where the sea is nearer than its own mouth.
  - `cells.ts`: irregular cells. Random variable-density seeds become Voronoi cells
    (`d3-delaunay`). Close corners snap together (boundary-aware, memoised). A share of cells,
    set by `irregularity`, is cut by straight lines into wedges and triangles, with each cut
    point mirrored into the neighbour so there are no T-junctions (Clipper preserves in-line
    points). Each cell gets a neighbour graph with shared edge lengths, corner adjacency,
    hop distance and nearest water.
  - `rules.ts`: `TERRAIN_RULES`, a declarative weighted rule table (a stochastic grammar),
    then smoothing (votes weighted by shared edge length), flat subtypes (coastal, river,
    shelf), ponds (seeded, then grown to about `pondSize` hectares; no contact at all, not even
    a corner, with sea, river, another pond or the site edge), and merging same-kind cells,
    ponds included, into regions (later cut down to size by `split.ts`). Flats are likelier near water,
    slopes and hills away from it (`near water`, by hops).
  - `ponds.ts`: rounded pond shorelines, made before elevations. Shoreline edges are
    subdivided, then their vertices Gaussian-smoothed. Each vertex moves in every ring that
    holds it, so the partition stays exact. Moves that would fold or cross a cell are refused.
  - `elevation.ts`, `climb.ts`: **a region's kind is a range of grades** (the owner, 2026-12-30: "flat" and "slope" felt
    arbitrary): flat up to 2% (usually 0.2–0.5), slope 3–10% (4–9), hills over 10%. A point's height is the least climb to it
    from the water (Dijkstra over cells' corners, middles and points along their edges, `Ways`), each cell at its region's grade; ponds are level. So land
    is never steeper than its kind, but for what crosses a cell between those points. Relief is a cap: grades ease to fit under it. **Land that can't be as
    steep as its kind becomes the kind it is** (`kindOf`, with some leeway), and its neighbors climb from it, until settled. The user's
    `region.grade` (any land) and `region.elevation` (flats) come after, on the land as it would be: theirs keeps its kind.
    Long cell edges are bent where the climb leaves the straight line (`bent`).
  - `split.ts`: once levels are settled, flat, slope and hills regions over 1.5 × `regionSize`
    are cut at their necks: the cut along cell edges with the lowest cut length / sqrt(smaller
    piece's area), with each piece ≥ 0.4 × the target. Candidates come from a spectral
    (Fiedler) sweep plus a graph-distance sweep. It's repeated until nothing is oversized, and
    a group with no legal cut is final. Small regions and slivers are never cut or merged, and
    water is never split. The pieces share their grade, and what a user sets on one (`levelGroup`).
  - `ground.ts`: constrained Delaunay surfaces (`delaunator` + `constrainautor`, with an
    `earcut` fallback).
  - `decimate.ts`: every region's finished surface is simplified. Interior vertices are
    removed while the surface stays within 0.25 m on land and 0.5 m on beds. The tolerance
    is checked at removed points and between vertices. Boundary vertices always stay, so
    regions still meet exactly.
  - `stage.ts`: assembly. About 3,400 stored triangles at the old 2 km scale. At 30 km it's
    about 4,000–4,300, the extra going to the riverbed: bed points space at 0.625 × river
    width, and the 30 km river is relatively longer. About 200 ms in Node.

  **Polygon budget: terrain draws about 6,000 triangles (ground plus water surfaces), so later
  stages get the budget.** It's slightly over at 30 km because of the riverbed. Check new
  terrain detail against it. Arterials, sub-districts, blocks and lots add none (painted); bridge decks are the only road geometry.
  The layout stage's massing boxes are about 330k triangles at 10 km (seed 1).

  **Fine detail is cosmetic, in the renderer's shader. Never add it to the geometry.**
- **`stages/districts/`:** each terrain land region is cut into districts (hills stay whole,
  water gets none), and each district gets a type, which later limits its blocks' zones.
  There's no height cap; height is per block.
  - `rules.ts`: the eight types, the owner's **neighbour table** (the source of truth),
    terrain rules (hills Undeveloped; slopes at most Town core) and Growth budgets.
  - `cut.ts`: seeded, Lloyd-relaxed Voronoi, cut sequentially so the pieces tile the region.
  - `graph.ts`: touching districts (≥ 3 m shared) and travel costs (slopes ×2, hills ×4,
    water ×5 within 1.5 river widths).
  - `fill.ts`: the puzzle fill. Anchors go first: the main centre (type set by Growth), minor
    Town cores, Rural anchors far from every centre, the user's pins, and hills. Then the rest
    fills nearest first: the table, terrain and budgets limit the choice, and it's weighted by
    expected density (falling 200 + 500·Growth m per rank). **A narrow Undeveloped patch
    doesn't hide a jump**; only hills or wide patches (over ~100 m) separate districts. If
    nothing fits there's a budget overflow or a repair, both counted in the site's stats.
    `assignStable` wraps it: the unpinned fill first, then each pin applied as is when it obeys
    the rules, with a refill only when it doesn't. So changing one district's type doesn't
    reroll the map.
  - Partition tests allow 1 mm per metre of district outline, since Clipper's millimetre
    rounding where cuts cross long region edges exceeds the default 1e-6.
- **`stages/arterials/`:** planned over **districts, by gateways**
  (`docs/superpowers/specs/2026-11-23-arterial-gateways-design.md`): links districts (every
  developed one reachable, a few loops) and divides them (superblocks). **No dead ends.**
  Density does **not** add roads. **Loops go through at least 3 districts**, whatever their
  size (`2026-11-24-arterial-loops-design.md`; the owner: no rings around one district border).
  - `links.ts`: over the district graph:
    1. the cheapest spanning tree, without Undeveloped districts it merely hangs off;
    2. the exits;
    3. **no leaves**: a developed district with one link gets another. Ordinary links come
       first, then exits, then spares (borders too short for the usual margins);
    4. the Redundancy share of loops.

    An Undeveloped district ends with zero links or two or more, never one. A developed
    district with only one possible neighbour (an enclave) gets **no** link (`leaves`). A
    dropped link is banned from coming back (the clean-up oscillated).
  - `gateways.ts`: `sharedBorder` (the boundary two footprints share) and `placeOnBorder`. A
    gateway sits a Usable width from the border's ends, off bends, preferring flat ground and
    at least the spacing from its districts' other gateways (else `crowded`).
  - `inside.ts`: pairs a district's gateways.
    - Perimeter neighbours may become **border roads** (the Border roads share, only where
      every corner takes a Curve-radius curve and the border never runs along water or the edge).
    - The rest pair across, most opposite first: **through roads**.
    - An odd one is a **tee** to the nearest road of any district (one limited to its own
      district's roads crossed a neighbour's road to reach it, closing a small ring). A road
      that ends at the tee's own gateway doesn't count: joining it closes a ring back through
      the gateway.
    - A gateway that already has a road in the district (two gateways can coincide) isn't used
      again: the pair's other gateway becomes a tee, so the road forks rather than running
      beside the first.
    - Town centres and lone gateways go to a central junction (**star**). Later spokes join
      the centre or any road already in the district, and the first spoke is cut back to its
      last joint (routed separately, spokes lay on top of each other for kilometres).
  - `grid.ts`: a cost raster with cells of spacing/35, but at most ~300 cells across (100 m at
    30 km). Grade along the heading costs steeply past **Max grade**, but it's soft, never
    infinite. District borders are cheap corridors (×0.75), with a penalty for running parallel
    beside them out to the Usable width. Running along a placed road costs up to ×4 beside it
    and ×9 on top of it; crossing is free. Shorelines are **not** borders. Undeveloped land costs
    ×3 to cross (and links touching it ×3 in the tree). Sea and ponds are blocked. The river
    costs ×30, more when not crossing square. Placed roads repel parallel neighbours.
  - `route.ts`: A\* with heading in the state: 16 directions and a turn cost. `maxTurn`
    sectors per step comes from the Curve radius (one at the defaults; two made 90° Vs).
    Options: `allow`, `goalHeading` (arrive square into a stub) and `maxCost`.
  - `smooth.ts`: simplify, then true circular arcs of the Curve radius (capped where segments
    are short; counted).
  - `loops.ts`: the network's loops (holes in the union of road bands), the districts each takes
    in (a usable piece left after an inward offset of half the Usable width, so a strip a road
    strays into doesn't count), junctions along a road, and cutting a piece out of one.
  - `space.ts`: slivers (narrower than the Usable width, or tinier than its square).
  - `stage.ts`:
    - Builds the graph: border links, river links (the shortest bridge between facing banks, within 45° of square to both: on the inside of a bend the shortest way over water led back to the same bank)
      and exit links.
    - Places gateways as links are chosen.
    - Lays bridges, then each district's roads. Through roads leave and enter square, along
      an exact stub that isn't smoothed. The stub shortens where its aim point is off usable
      ground (a pond behind a bridge's bank). With no square approach at all (a gateway by
      the edge among hills) the road arrives at an angle (`askew`), not left out. So does one
      whose square route is over twice the straight distance (a district too tight to turn
      in: it swung round in a C), when arriving at an angle from either end is at least a
      quarter shorter. Never at a bridge end or an exit.
    - A through road that meets a neighbour's road head-on at a gateway but runs beside it on
      the way (within two Usable widths for more than one) joins it where they come close,
      and the neighbour's stretch beyond the junction is cut (`merged`; the grid is re-marked,
      `remarkRoads`). The end with the longer run is merged. The owner: no parallel arterials. They stay within the district plus a Usable width
      (confined to the district, they couldn't follow the contours).
    - Every route is rejected if it loops (more than 270°), crosses itself, or makes a single
      turn over 120° (also judged on the line as laid, simplified: a route curling round over a few
      grid steps became one 134° hairpin); the next, freer try is taken.
    - Gateways too close for two stubs are joined **directly** (straight over land, else
      along the border).
    - Then each district's roads are joined up inside it (`joins`, tagged `join`): the tree
      only links districts. Pieces already linked through a neighbour's road count as joined,
      and a join may end on that road. Touching is tested on the lines, not on grid cells (a
      slanted crossing slips between cells), so a join never closes a needless triangle.
    - Then loops taking in fewer than 3 districts are **opened**: one piece of road between
      junctions along the loop's edge is removed (joins first, then tees, …, through roads
      last), extended through a gateway where two roads only meet end to end. Never a bridge or
      an exit's piece at the edge, and never if it leaves a dead end, splits the network or
      leaves a district without a road. What can't be opened is counted (`localLoops`; usually a
      loop closed by a bridge).
    - A gateway's inward direction is the shared border's normal, its side tested 5 m out (a
      longer probe near a corner pointed both districts' stubs the same way). Coincident
      gateways merge. A border road mostly on an existing road lays only the stretches that
      aren't (skipping it whole left a dead end where the neighbour's stopped short), but not a
      stretch staying within a Curve radius of a road (the road rounds the border's sharp corner;
      laying the corner made a tiny duplicate), and one partly on it is routed across instead.
    - Last, any dead end left over is cut back to its last junction (`trimmed`), whole roads
      included, never a bridge, and never if it leaves a district with no road (one it runs
      along counts), splits the network or leaves another road's end dangling. Rules that each
      did the right thing left ends hanging between them. A dead end the trim must leave (its
      district's only road) carries on to the nearest other road (`extended`, tagged
      `extension`), straight on first, then free to turn, never crossing itself or making a
      hairpin. That always closes a loop, often a small one: the owner (2026-11-25) prefers rare
      small loops to dead ends. The grid is re-marked first (removed pieces were still on it).
    - Then **roads that would run beside another share it** (`beside.ts`, `2026-12-29-roads-beside-design.md`), whatever laid
      them: the lesser gives up the stretch and meets the other at the Junction angle (`shared`; `beside` counts what's left).
      Special cases caught only border and through roads; spokes, joins and tees made wedges along borders in 1 city of 7.
    - Path points along a border snap onto it, unless a road already runs there. Simplifying pulled them 10–30 m off again, so a road running beside a
      border is laid onto it last, before its corners are rounded (`ontoBorders`): both sides face it, with no strip between. Road ids come from a counter. Bands have round
      ends. Roads are cut out of districts (`arterial` + `superblock`) and the river (`bridge`
      + `water`). `data.roads` keeps the centrelines (with `how`, for diagnosis); the stats count compromises (`deadEnds`
      should be 0).
- **`stages/subdistricts/`:** density within districts. The owner wants gradients (density
  spreading out over an area, stepping partway at an edge) and open land appearing as the city
  thins, but **no core-to-edge gradient and no rings**: density comes from neighbouring districts
  only. Each developed superblock over 1.5 × Sub-district size (150 ha) is cut (the districts'
  Voronoi, `districts/cut.ts`) into sub-districts, each with a density **step** or Undeveloped.
  - `rules.ts`: the **ladder**, steps 1 (sparsest) to 9 (densest), one scale for every type; each
    type covers a few (its levels, level 1 densest: Financial 9–8, Rural 1 only). Codes are the
    type's letter and the step (**F9**; **U0** is an Undeveloped piece of an Urban district), names
    the type and a level word (**Financial High**). A step sets **spacing only** (block size,
    collector spacing, and later lot size together with the zone); buildings follow the zone.
  - `field.ts`: the implied density field. Each district's nominal density (mid-range; Undeveloped
    0), blurred over half a district's width, normalised over land (water and the site edge don't
    thin it: that would bring back a ring), plus noise (Variation).
  - `assign.ts`: a step is the type's nominal plus 1.5 × the piece's difference from its
    **district's mean** field (on the raw field the densest type, whose neighbours are always
    sparser, never reached its top level). Undeveloped is likelier where the raw field is low and
    in sparser types (`OPEN`; never Financial unpinned), refused if it cuts a developed piece off
    from the arterials or empties a district. Steps a user set (`subdistrict.step`, on the piece or
    above it, through the kernel's `given`) apply first; the Undeveloped draw is each piece's own stream.
  - `borders.ts`: **the streets along the borders are this stage's** (`2026-12-28-streets-in-the-tree-design.md`), laid by the rule that makes the borders, before
    anything divides what's between them: a collector for each pair of developed neighbors, or a whole one on a dense piece's side of Undeveloped land (`edge`). One piece (`collector:<n>`, a child of
    the superblock, its centerline in `data.along`), or half in each superblock along a district's border. A sub-district no wider than its street is all street, and isn't made.
    **Where an arterial runs beside a border with no room between, it's the border's street**: the collector turns to meet it and stops. **A street's end at an arterial meets it** (`met`): on its
    centerline, turned to 60° where it came at under 45°, on whoever's land that is; a stub from an arterial to nowhere isn't laid (`stub`). Land left between such a turn and the arterial is the
    street's, and the blocks stage is handed it (`Handed.verge`): a street ending there carries on over it to the roadway (`toRoadway`). An
    outline's edges are divided where what's beyond them changes (`cornersOf`): judged whole, a long edge got a second street over the first.
    Named here, before the streets the blocks stage lays, which take the name of one they line up with. A stage reading a setting an earlier one lists has it in `Stage.uses` (`subdistrict.collector-width`).
  - Attrs `subdistrict.step` (a string: the pipeline writes choice overrides straight into attrs), `code`,
    `label` (the type is its district's: `heldBy`). Site data `subdistrictStats`.
- **`stages/blocks/`:** each developed **sub-district** is divided by collectors, then local
  roads, by recursive cuts, into blocks, and each block gets a zone. The zone tables, district
  zones, road facing and use weights are in `rules.ts`, copied from the owner's notes
  (`docs/notes/zoningBlocks.md` is the source of truth). Undeveloped sub-districts and
  superblocks are left alone.
  - `edges.ts`: an outline as runs, by what lies beyond. A sub-district meets a road (an arterial, or a street along its
    border, laid by the sub-districts stage: every block must face a road; beside Undeveloped land a dense type has a whole
    collector on its side, "big lots, then across the street nothing") or **open** land (water, Undeveloped land,
    the site edge). Blocks meet open land
    with a rough edge; the owner wants rough outskirts and no shore or park-edge roads.
  - **The principle (the owner, 2026-11-27): a road carries on as far as it can, and the bigger
    the road, the wider the spacing of the junctions along it** (arterials met rarely, collectors
    about once a block length, local roads branching freely). `junctions.ts` measures it (the
    stats count junctions closer than the spacing, by category); as a score it was tried and
    dropped (more blocks, no fewer arterial junctions).
  - `crossings.ts`: **where streets may carry on between sub-districts**, placed on the roads between them before either is divided; each sub-district is handed those on its
    outline (`Offer`: a point, a heading shared by both sides, `major` or not). An offer: a side that can't use one leaves the other's street ending there.
  - `divide.ts`: **each sub-district is divided on its own** (`subdistrict.ts`, by `divideAll`), from what it's handed, so what one does never depends on the next. Cuts from its crossings are tried first (`fromOffers`), and
    a cut ending elsewhere on a road that has some costs (`MISS_COST`). Largest piece first, cut across its long side while it's long, then
    along it while it's deep, positioned so blocks come out near the target size. **A cut that
    meets a collector or local road carries on** into the queued piece beyond (`carryOn`), judged
    by that piece's own rules, in line (within half the road's width, turning under 30°), and so
    on until a piece refuses; across arterials only as a collector, and never into a piece already
    block-sized. Segments of one street share a `route` (in `data.streets`, the first segment's
    id): the seam for street names. **Crossroad favouritism** (`withCrossroads`, `snapEnds`): a
    candidate whose end meets a road within half a block depth of a street ending across it is
    tried first moved to line up, whatever either road's category; a whole depth was measured
    worse. **Local roads keep off arterials** unless the piece can be cut
    no other way and is over two target blocks or two target lengths (`ARTERIAL_FALLBACK`,
    `ARTERIAL_LONG`: long strips between arterials stayed kilometre-long blocks; the owner's notes disfavour
    but allow it). Block depth, length and
    collector spacing come from a table per step (`STEP_BLOCKS`, `subdistricts/rules.ts`;
    `2026-12-04-density-contrast-design.md`), each step's numbers also settings (`depth5`…, folded
    per step in the panel by the field's `group`), all × Block size (`spacing`). Town cores (steps
    4–5) get the smallest blocks (8–12 storefronts), suburbs short blocks of few large lots, rural
    land ~12 ha blocks; a block must hold one lot of its district's smallest zone (`smallestLot`, from the lots stage's table).
    The family (sparse: Suburban and Rural) only decides how cuts follow the terrain. A collector while the piece is longer than the
    collector spacing and both halves hold two rows of blocks, else a local road. A road meets a
    road at one end at least; the other may end on open land. Candidates: each planned line (every
    stretch across an odd shape), traced along the field, then straight, then square off the
    piece's road edges. **The local Max grade is a preference** (`gradeCost`, the owner, after
    slope Town cores stayed as 100 ha blocks): metres over it cost, and only past 3× it is a road
    refused. Rejected: a line leaving its land anywhere but at its ends (`onLand`: it's drawn along its line, and stubs bent out over the water), kinks over 120°, self-crossing, a side under a lot (`smallestLot`), a side
    narrow enough not to be cut lengthwise again (`rectWidth`, from area and outline: curved
    strips fooled the box) that isn't a lot deep throughout (`solidity`: erode, dilate; no worse
    than its parent will do), and, the owner's ask, wedges: a final block fills 70% of its box,
    and a road end meets at 50°+ (a slanted traced end gets a square stub, if not too steep).
  - `field.ts` / `trace.ts`: dense cuts keep the plan's direction; sparse ones follow the
    contours. Over the Max grade a line bends towards the contour up to 30°, else snaps to the
    contour grid (along, or straight up: square blocks, short steep streets); past the 3× ceiling
    it runs on the diagonal at the ceiling. `height.ts` rasterises the terrain's
    triangles once (`groundHeightAt` per query was far too slow); slope **and the grade check**
    use it smoothed over 200 m (the terrain's facets kinked every streamline).
  - `sides.ts`: **a block's sides** (`data.sides`; `2026-12-28-handed-down-design.md`): what each stretch of its outline faces, by category,
    with the road's route and its rank among the block's own. Written once the streets are laid and named, so nothing below a block looks for a road.
  - `relief.ts`: how the ground lies under a block (`data.relief`), from its lowest point; none where it's level. Raising a flat hands its blocks the same.
  - `zones.ts`: a block's zone is a weighted pick among its district's zones whose lots may face
    one of them, decided by the kernel from the block's own stream. **Roads direct it** (the owner, 2026-12-30;
    `2026-12-30-lots-blocks-zones-design.md`): a zone without homes is usual only with a collector or arterial along the block (`needsOf`), so
    quiet blocks have homes; HC, MC and MO lots face only those (a mall doesn't belong in a neighborhood but at its border), and HC needs its road along a
    quarter of the block (`LINED`). Shops and offices weigh 1.5× more in dense districts only (`GATHER`; the owner: fewer in residential settings, not too far).
    **What's declared on the block itself steers its zone** (`keeps.ts`): one that can't keep it is drawn again among those that can, found by
    building on a usual lot of each, so there's no table. Not what's declared above. A user's zone (`block.zone`, on the
    block or above it) holds only where the generator could have chosen it.
  - **A scrap has no zone** (`isScrap`; the owner, 2026-12-30: empty space is always our fallback): a block too small for any lot of its district, left where an
    arterial weaves along a border (0–3 a city), unless a user zones it. The lots stage makes any block with no zone open ground.
  - Site data: `streets` (centrelines) and `blockStats` (its own key: the arterials own `stats`). Zones are counted in the blocks' reports.
- **`stages/lots/`:** every zoned block is cut into lots (and open ground), each lot facing at
  least one road its zone allows; other sides may face anything. Lot size comes from the zone
  (`rules.ts`: H zones 14–16 m storefronts, M and U fixed); only the L zones grow with the step,
  from 15 × 30 m at the town core's edge to 90 × 130 m in rural land (the owner, 2026-12-04: tight
  town cores, large suburban lots, very large rural ones). Big-lot zones: every M and U zone (the owner, 2026-12-08; square 75 × 75 m in low urban, urban and
  financial districts, a couple to a block) take a
  block-sized target, so most of their blocks stay one lot.
  The blocks stage's `smallestLot` reads the same table.
  **Declared** (`lots/settings.ts`, listed by the blocks stage): `block.lot-size` (×), `block.lot-frontage`, `.lot-depth`, `.lot-count`. `fit.ts` cuts again until the lots
  come out as declared, or the nearest. A sub-district's blocks follow (`lotScale`): their depth goes with the lots' depth, their length with the frontage, unless
  declared themselves. On one block, its streets stay.
  - **Roads have a total order** (`2026-11-29-lot-fronts-design.md`; the owner: lots favour fronting
    the same road, larger always beating lesser): category, then the longer route, then the route
    id. It drives both the cutting and the front.
  - `cut.ts` (the owner's approach C): a spine cut along the block where it's deeper than 1.4 lot
    depths and each row fronts along half the spine at least (repeated spines made strips fronting
    only on the block's ends). Where a piece faces roads of different rank and reaches beyond 1.4
    lot depths from the highest, a **row** a lot deep is cut along that road first (cutting square
    to it first made deep strips running away from it). Then cuts square to the frontage road,
    trying runs highest rank first, at whole numbers of
    frontages. **The target frontage is a minimum** (the owner: lots were far too skinny): lots
    stretch to 1–2 frontages rather than narrow, and none is more than 2.5 times deeper than its
    frontage (`ASPECT`: deep lots get wider). Every cut leaves each piece on an allowed road, a minimum lot, and squareness as
    blocks. Cuts are straight, a hair-thin kerf merged into one side (exact partition). **Open
    ground** is the land more than twice the lot depth (once in rural land, `openReach`, so rural
    blocks keep fields behind the roadside lots) from an allowed road (the owner chose this
    over rear lots with access strips); measured from every edge, far sides on roads the zone
    can't face became lots with no frontage. The allowed test and the rank come from the block's sides (`sideAt`).
  - `faces.ts` (from the block's sides; an edge on none was made by a cut): `edges`, one character per outline edge (`A` `C` `L`, `-` another lot, `o` open
    land), for buildings to read; `front` (and the address's road), the highest-ranked allowed road
    the lot runs along for half its zone's target frontage, else the one it runs along furthest,
    sampled along the whole outline. Stats count fronts by category (`front:A`…).
  - **Vacant lots** (the owner: empty lots within a block): each lot is `lot.empty: true` (a mandate on the layout's `lot` start) with its
    type's chance (Rural vacancy 0.4, Suburban vacancy 0.08, else 0), decided per lot by the kernel from the lot's own
    stream. Still a lot (address, front); painted field green; buildings skip them.
  - `scripts/density-report.ts` measures blocks and lots by type and step (`npx tsx`).
  - Its counts are in the blocks' reports (`countsOf(tree, 'lots')`). About 17–29k lots in a 10 km city and 10–17 MB saved: the owner's call
    to store them resolved for now ("a question for future us").
- **`stages/layout/`: lot layout** (`2026-12-06-structures-catalog-design.md`; the owner, 2026-12-08:
  three city stages, lots (size and shape), layout (what stands on a lot and where), buildings (the
  finer grammar), with **no forms, only decisions**: a row house is mandated party walls, a "pad" mandated
  parking, a tower a building style). Every zoned lot runs the grammar's `layout` level (`levels/layout.ts`)
  through the bridge (`lotFromCity`); its pieces become the lot's children: `building` (footprint, open to
  the sky, with `height` and `role` main or garage: the column above belongs to it), `barrier`, `parking`,
  `drive`, `path`, `garden`, `plaza`, and `yard` taking what's left (each piece is clipped to the lot and to the ones
  before it, so they partition it exactly). The layout's decisions are stored on the lot (`data.layout`),
  and `layLot(…, stored)` rebuilds the same pieces from them. Given from above: the city's front
  (`layout.front`) and everything declared on the way down to it (`kernel.declaredOn`): the
  block's zone (`block.zone`), `lot.empty` on a vacant lot, its block's row (`data.row`). Each lot draws from its own stream (a hash of its id).
  - **Rows are the block's level, run first in the layout stage** (`layout/rows.ts`, step 4 of the one
    grammar): only H zones may have party walls; HC, HCR and HCO blocks are rows by the Row blocks: shops
    share (0.85), HR and HO by the other (0.3), both layout settings (`block.row-*`). A row decides, through
    the kernel from the block's own stream, `layout.party-wall: both`, `layout.setback`,
    `layout.building-depth`, `layout.height` and how alike its buildings are (`building.row`, style,
    colors); a user may set `layout.party-wall` (Rows) on a block or above. **It decides only what its lots must agree on** (`2026-12-29-rows-design.md`):
    how deep the buildings are is one sum over all its lots, fitting the shallowest, unless something declared depends on each lot's own depth
    (a back yard, coverage, floor area ratio, `OWN_DEPTH`): then each lot settles it, and fronts and roofs still line up. **A lot that can't take the row is built
    without it** (`LEFT_OUT` in its `data.gaveWay`: the walk down to it, `declared.ts`, skips the row); a drawn row goes only where fewer than half its lots
    could be in it. Its look comes last (`rowLook`), once its
    buildings' shapes are known: never a house style where one of them can't take it. The row is stored
    on the block (`data.row`, the layout stage's) and found from there by its lots and
    buildings. Seed 1: 0.3% of lots end empty, 1 of 1,316 row blocks gives up its row, and 31 lots are left out of theirs.
  - **Fences** (`layout/fences.ts`; the owner, 2026-12-30): each stands on its lot line, its strip (0.6 m) the room kept clear before it; strips are mitered (`stripsAlong`), so they meet at
    corners. A side's starts beside the building's front, and a path out of the back goes through. **Where two lots fence the same line there's one, the taller**: the block's to
    settle, since both lots must agree (half of all fenced length was doubled). `data.barrier.strips` keeps each stretch; what it's like is the lot's (`barrier.kind`, `.height`, `.wood`).
  - Seed 1: 23.8k lots, about 8 s, about 100k regions; the save grows from 14 to
    48 MB. If that's too much, the pieces can be rebuilt from `data.layout` on load instead.
    `scripts/layout-report.ts` (by zone, why empty) and `scripts/layout-stage-check.ts` (partition, regions,
    triangles, size).
  - Renderer (`scene/renderers/layout.ts`): the lots view with pieces painted (yards and gardens green,
    drives and paths pale, parking dark) and each building a massing box on the drawn ground (ground floor
    at the highest point, plinth to the lowest, real height), colored by use; a mixed-use building shows its
    ground floor's use in a 4.5 m band.
- **`stages/buildings/`: buildings** (`2026-12-12-buildings-stage-design.md`; the owner: decisions made at
  generation, models derived when drawn, detail by view). Adds **no regions**: each building region gets
  `data.building = { origin, shape, decisions }`, its description (the shape and doors as the layout
  made them, in the lot's frame; `describe.ts` adds what's found on the way down to it). Per lot the layout is rebuilt from
  `data.layout`, the first main building derived first (**decide-only**, `draw: false`), and the lot's other
  buildings given its `LOT_DECISIONS` (style, wall and roof color: a garage looks like its house; stored on the lot, `data.alike`; a building whose
  own style a user set is freed from them). A row
  block decides `building.row` (uniform, one style, eclectic) and so the style and colors for its lots. A
  building refusing everything keeps no description (drawn as the layout's box). Plinths from the block's
  relief, asked all along a building's sides and inside (`groundUnder`, when drawn too): at its corners alone, long ones floated over dips. Seed 1: all 21.7k buildings described, about 8 s; the save grows
  to 62 MB (6.9 MB gzipped). A stage adding no regions shows the newest
  regions before it (`view.ts`). Drawn by `scene/renderers/buildings.ts`: the layout's painted lots, and the
  buildings in 200 m chunks (`scene/buildings/detail.ts`), each boxes colored from the decisions
  (`appearance()`), coarse (walls as facade panels whose windows a shader draws) or full, by how large 10 m
  looks (55 px full, 5 px coarse), derived in a worker pool (`scene/buildings/worker.ts`); the map view is
  boxes only. Fences are derived and drawn in the same chunks (`FenceItem`), and not at all from afar.
  `Rendered.live` carries what follows the camera to the frame loop. `scripts/chunk-report.ts`
  measures chunks (a chunk of towers in full is 184k triangles, 2.5 s: lighten them first).
- **`stages/furniture/`: street furniture**, the last stage (its own rule, `curbside`, and stage: the owner). An overlay on
  the streets. The piece is a **block side** (`sides.ts`: one side of a street between junctions, or a median), not a region:
  known by its street's piece and a path (`block:3/side:left`, in `Override.piece`); a value may also be set on the whole street block (`block:3`). Tree shape, lights and power lines are drawn on the
  **district**, whether it's tree-lined and the lines' side on the **route**; `data.furniture`, on the district, sub-district or street piece it's drawn for, holds those and, `inside` a street's by path, only what a user made
  different on a block side (`furnitureOf` gathers them). `place.ts` works out where things stand when drawn, most important first, clear of driveways, crosswalks and
  bridges. The owner: **mostly boulevards are tree-lined**, suburbs too
  (`LINED`: by street category and district type, never by name). Bus shelters, benches and trash cans are drawn the same way
  (`ALONG`), sparingly (the owner: judicious with props); hydrants on the district, its sub-districts on wells
  apart. Signals and stop signs follow `junction.control` (`Placer.at`). `scene/furniture/`: `models.ts`, and
  `detail.ts`, which makes 200 m chunks near the camera, one instanced mesh a model (a light is a post, stretched, and a head at its own size: never stretch what isn't upright).
- **`stages/streets/`: streets**, before it (`2026-12-27-streetscape-design.md`; the owner's rules for sidewalks,
  junctions and crosswalks are there). Road widths are fixed and the parts fitted into them. Adds no regions: the
  streets' pieces hold their answers (`data.sections`: the roads of the piece one cross-section holds along,
  and its decisions: `street.lanes`, `.lane-width`, `.sidewalk`, `.median`, `.parking`, `.planting`,
  `.sidewalk-width`, `.planting-width`, `.median-width`, `.parking-width`); parts are worked out by `section()` (`section.ts`, with the candidates by category and
  district). There's no piece for a whole street, so what's drawn for one is on each of its pieces. `stretches.ts`: a local road never changes, a collector or arterial only at a junction with another
  and for 400 m / 1 km (seed 1: 13 changes on 1,296 streets). A route may go from a collector to a local road: each
  category has its own width and sections. `settle.ts` (`2026-12-30-street-width-design.md`): **the parts are one sum across the road** (`levels/sum.ts`), each decision drawn among what the rest
  can still go with, so what's settled last goes first: parking, then lawn strips, the median; **never sidewalks**, which only far rural (R1) roads lack.
  Usual parts and widths first, then unusual ones (`TIERS`). Lanes are settled for all of a street's stretches together. **A street is one piece in each place it runs
  through** (`joinStreets`, `declared.ts`; `data.along`: the roads it's made of, each with its share of the footprint). What its pieces share (`isShared`: lanes, their width,
  the median and its width, the power lines' side, and the name) is set for the whole street from any of them (`onRoute`); the rest holds on the piece it's set on. Along a
  district's border a road has land in two pieces: what's set on either holds along it, and its blocks and junctions are the first one's (`Road.home`). 0.12 s for seed 1, 0.4 MB saved.
  **Junctions**: the blocks stage, having laid the last street, notes what each road's ends run onto (`meetsOf`, `data.meets` on the
  street's piece); `network.ts` works out the junctions from that (three arms or more; two are a bend), by fixed roadway widths, so a street's lanes never renumber them;
  `junction.ts` settles `junction.control`, `.crosswalks`, `.collector-crosswalks`, `.corner-radius` and works out the
  shape (`shapeOf`). Only the answers are stored, by path, on the piece the junction belongs to (`data.junctions`).
  `pieces.ts`: each junction is a piece of the larger street there (`junction:2`), and may hold values of its own, over the streets'. `naming/streetParts.ts` names
  what's inside a street (blocks, sides, junctions) for the inspector. The owner's rules: lights where collectors and
  arterials meet each other, stop signs where locals meet, nothing where a local meets a larger road; crosswalks only
  between sidewalks, never local to local, over an arterial only at a light.
  **Raised near the camera** (`scene/streets/`): `curbs.ts` makes 80 m chunks within 150 m, one a frame; `raised.ts` (pure)
  the surface, 15 cm at the curb sloping to 0 at the lots' edge so nothing on a lot moves, lowered at curb cuts;
  `drape.ts` cuts it along the drawn ground's triangles; it wears the ground's own material, which looks paint up by
  x and z. `deck.ts`: bridges, meeting both banks. `Rendered.raisedAt` and `decks[].topAt` are what a walker stands on.
  **It comes after the last of the blocks' rules, and that's enough**: a site's rule never reads what's in the blocks, so an edit to a
  street runs this stage and the next alone, and edits to lots and buildings skip them (`pipeline/run.ts`). Painted by `scene/streets/paint.ts` (pure): bands in passes over the whole city, so roadways win
  where streets meet; an edit paints over only what differs (`since`). Thin lines carry `upTo`, the coarsest pixel
  they're painted at.
- **`naming/`: names** (`docs/superpowers/specs/2026-11-29-naming-design.md`). Each stage names
  its own output from a **separate random stream** (`StageInput.naming`, `namingRng`; each name on its own, `namer.on(key)`), so naming
  never moves geometry (a seed-1 city hashes the same with and without it).
  - `words.ts`: word lists. North American, and **surnames span North America's diversity** (the
    owner: not an Anglo list). `namer.ts`: a city's 12 **stems** (`doc.site.stems`, editable chips at
    the Site stage; older cities draw them from the seed, `site.ts`), **Familiarity** (how often a
    name borrows a related or city stem; default 0.35, about half unrelated), invented words, and
    **no duplicate full names** (a clash redraws, then real words, then invented; Smith Street and
    Smith Avenue may coexist, the owner's Union Ave and Union Park). `lastStem` is the stem a name
    used; stages store it (`nameStem`) for later names to borrow.
  - `forms.ts`: forms by kind (terrain kind, district type, road category and district style).
  - Who names what: terrain (`terrain/names.ts`: river, ponds, then land largest first, borrowing
    from neighbours; not the sea) → `regionName`; districts (`districts/names.ts`, compass prefixes
    for neighbours sharing a stem) → `districtName`; arterials (`naming/routes.ts` chains pieces
    into **routes**: straight on under 40°, and through any lone corner, the owner: names carry on
    through turns; `arterials/names.ts` names each after where it leads, one name end to end) →
    `data.roads[].route/name`, strips' `roadName`; streets (the blocks stage chains a cut's carried-on
    segments plus streets lined up across a junction, up to an arterial plus a local road's width
    apart, turning up to 60° and jogging up to 25 m, a lot's width, or turning a lone corner at any angle (the owner, 2026-12-04: names go as long as possible;
    `scripts/name-breaks.ts` counts where they still stop): crossroad favouritism lines them up but cuts them
    separately, and names stopped there; `blocks/names.ts`, one name per `route`, numbered or lettered series in dense districts) → `data.streets[].name`,
    strips' `roadName`; lots (`lots/address.ts` with `naming/addresses.ts`) → `address` on the route
    the lot fronts (`frontOf` returns it): up from the end nearer the main centre, odd left, even
    right, 100 a stretch between cross streets in town (another every 400 m where none crosses), about one per 5 m on
    country roads, never repeated: each side of a block is handed its street's name and a range of numbers that overlaps
    no other's (`blocks/numbers.ts`), and its lots number themselves in it.
  - **Every piece has a name** (`naming/nameOf.ts`, `pieceNames(doc)`), worked out when shown and never stored: up to
    the nearest stored name, a step for each piece on the way (`123 Main St › garage`, `400 block of Main St, odd
    side`, `north Downtown`), numbered by position. Inside buildings `levels/parts.ts` (`floor 2 › front wall ›
    window 3`, stored with a value as `story:2/wall:front/window-bay:3`).
  - **Renames** are `text` overrides with key `name` (`NAME_FIELD`, `display: true`):
    `runBetween` ignores display-only overrides, naming reads only generated names, so a rename
    never spreads (cascading is deferred). A road rename covers its route (`renameFor`, and
    `overrideScope` by route); `overrideScope` takes the override's keys, so a split flat's pieces
    share a level but not a name. **A lot's name sits alongside its address.** The inspector shows the
    name (or the lot's name above its address) and the rename field. **Anything else showing names reads
    them through `naming/display.ts`** (`displayNames(doc)`, passed in `ViewState.names`): renames applied,
    a road's to its whole route and to addresses on it.
  - Saves of older cities stay unnamed until regenerated. Naming adds 2–4% to generation and about
    0.6 MB to a 10 km save.
- **`levels/`: the grammar** (pure, no Three.js; `2026-12-06-levels-design.md`). **There are no
  templates**: one library of **levels** (`library.ts`: `LEVELS`, each name defined once; `STARTS`, the
  levels a structure may start from, with the bench's sample lot and ranges). A tree uses the levels its
  rules reach; the library holds more (later `storefront`, `awning`). A description is `{start,
  footprint, context, height, decisions}` (`descriptions.ts` checks and builds it): the **top-level
  context** (what lot layout and above decided: the starting level, footprint, total volume, sides) plus
  the decisions the derivation made, never a seed. Footprints are quads with 85–95°
  corners and are the structure's **envelope** (nothing outside, eaves and steps included). The
  **context** gives each side a facing (`open`, `neighbor`, `street-A`/`-C`/`-L`; a party wall is a
  `neighbor` at distance 0) and a distance, and lists **entrances** (side, left and right in meters
  along it, low and high, kind pedestrian/vehicle/service, main or not; any number may be main; no
  required front). `plinth` (how far the ground falls) is a build input, not stored.
  - `stories.ts`: **a building's height and stories are one sum** (`2026-12-28-reconciling-design.md`): any of the height, the
    story counts by use (`stack.shop-stories`, `.office-stories`, `.home-stories`, or `body.stories`) and the story heights may be
    declared, and the rules fit the rest: stories fill the height, stretched to the roof, and `airspace` (a piece, not a decision)
    takes what's left. `kit.declared(name)` tells a rule what's declared, not by whom; what's drawn or stored isn't. The layout
    settles a height that holds the stories declared (`heightNeeds`, `withStories`), so they're held on the lot, and never
    plans one too low for a story and its roof. A user's
    may override what's declared above on a linked decision (`LINKED`, `givingWay`; noted as `RULED`).
  - `types.ts`: a **`Shape`** is a convex polygon, a height range and a `Side` per edge (facing,
    distance, its entrances in the side's own meters; `inside` where it meets a sibling). The volume
    (`height`) is an input, and **every level divides the fixed volume it's given** (it may leave voids:
    a roof needn't fill its space). A **level's rule** gets its shape and a kit: it either `add`s
    children (level name, shape, **attributes** it sets on them) or draws into `m`, never both; `void` is
    the empty piece. `attr(name)` reads an attribute: set on the piece, else the nearest ancestor's.
    **One channel**: no global parameters; **a decision is an attribute**. **Names are `level.value`, for
    the level that uses it** (`roof.pitch`, `body.story-height`, `wall.color`); computed attributes follow
    the same names (`house.setback`) but aren't stored. **Where it's made is separate**: by default the
    lowest level whose pieces must agree on it (`wall.color` and `roof.ridge` at the body), or any level
    above. `kit.decide(name, candidates)`: the rule proposes candidates computed from its context (a
    weighted list, or a range on steps) and **never picks**; `kit.left(name, value)` records one that's what others left; `kit.refuse(reason)` throws a `Refusal`
    naming the level. A **choice level** is `{ choose(shape, kit), forms }`: it decides `<level>.form`
    and the chosen form's rule divides the shape as the level's own, so the forms' decisions are the
    level's (`roof.pitch` for a gable or a hip).
    **Context is handed down, not only narrowed**: a rule may add to its pieces' context what it
    decides (an inside entrance; two pieces that must match agree through their parent). Geometry
    still tiles. **Nothing assumes four sides** (the owner, 2026-12-06: structures will have wings
    and flat corners): per-side values are arrays as long as the shape's sides, a footprint is a list
    of corners, and each start checks its own footprint (`Start.check`): the house still asks for four
    corners of 85–95° (`checkFootprint`), a lot any convex polygon (`checkConvexFootprint`).
  - **Shapes stay convex; a compound is several convex parts** (`compound.ts`,
    `2026-12-06-lot-layout-design.md`; general concave shapes were a dead end,
    `2026-12-06-shapes-design.md`). Lot layout cuts with the convex operations, then `group`s pieces
    into one footprint: parts sharing a whole side merge where that stays convex, and where another
    part meets a side is a span on it (`Side.joins`; met along its whole length, the side faces
    `inside`). A compound has `parts` and an empty `poly`; `partsOf(s)`, `volume`, `isEmpty` and
    `splitHeight` take one, every cutting operation refuses one (take it apart first). Each part of a building is a
    wing. Stored corners are rounded, so parts meet within `STORED`.
  - **Wings** (`wings.ts`, `roofs.ts`, `solids.ts`; `2026-12-30-wings-design.md`): the body divides a house into wings, the main one the widest across its
    ridge, so its roof runs straight through (a bar is cut where a wide stem does: `cutThrough`). **The seam is the main wing's eaves line**, and no wing reaches over it: past it,
    the main wing's `join`s (in its walls, foundation and roof) draw what of the smaller wing falls in their space. One mechanism draws every join: the wing's solids
    carried on past the seam, cut to the piece (`Recorder.into`). The wings know each other only by the plan the body hands down (`WingPlan`).
    **The space in front of a wall is the wall's own** (`wallsOf`, `story.depth`; the owner: balconies, lintels and corbels will want it): a story reaches its wing's outline.
  - `shape.ts`: the operations, each tiling its input and narrowing the context: `splitHeight`
    (a piece keeps entrances starting in it, **and those starting at its top**: reached across it,
    which is how a foundation knows where steps go), `splitAlong` (square to a side; a cut never falls
    inside an entrance), `shell` (mitered walls round an `inside` core), `setback` (the same ring, but
    the core keeps the facings, farther, with entrances carried across), `inset`, `clip` (the
    edge-tagging Sutherland–Hodgman under them all), `prism`, `overlap`.
  - `derive.ts`: the interpreter, `derive(start, input, levels = LEVELS)` (`input.shape` may stand for the
    footprint and context: a compound from lot layout; `draw: false` decides only, skipping the levels in
    `QUIET_LEVELS` that never decide or refuse: 7× faster for tall buildings); keeps the **derivation
    tree** (level, shape, attributes, decisions, parent, triangle range, attempts). `decide` takes, in
    order: **a decision made above** (an ancestor's attribute of that name: used as is, and the piece
    **refuses** if it isn't a candidate; never adjusted), the value already made by a piece of the same
    level (one value per name per tree), the stored value if it fits, else the **nearest candidate**
    (marked adjusted), else a draw from `input.rng` (the caller's stream), else the fallback (heaviest, or
    the range's `fallback`/middle). **Refuse and retry**: when a piece below refuses, a piece rolls back
    (drawing, decisions) and tries its own decisions again, the first decision moving fastest, each
    decision's options fixed once (the first, then the rest by weight or drawn without repeats; a range
    at 6 values), at most `MAX_ATTEMPTS` (12) configurations; with none left it refuses in turn, so
    refusals climb until a level finds one that works (overall capped by `MAX_WORK`). Only decisions
    actually reached are returned and stored (a hip stores no mansard pitches); a mandate is stored by
    its maker. **General decisions high, refined lower** (the owner): `building.style` narrows the candidates
    of everything below it through a **style table** (`STYLES` in `house.ts`).
  - `compact.ts`: what's drawn. Terminals draw closed pieces, so most faces are hidden: a face lying
    on opposite opaque faces in its plane is dropped, the rest merge by plane, way, colour and
    material into their outline, and a corner goes only where every face using it runs straight
    (no new T-junctions; earcut drops collinear corners, so simple outlines use our own ear
    clipping). A default house: 1,168 triangles derived, 520 drawn (windows are 400 of them),
    about 2.5 ms. `derive` returns `model` (compacted) and `raw` (what the tree's ranges index; the
    shell tests run on it); a test casts rays at both and they must look the same.
  - Tests check determinism, **closed shells with outward faces** (directed edges matched, positive
    volume per piece), everything within the footprint and `height`, **tiling** of every node's
    children, **every terminal drawing within its own shape**, and **fingerprints**
    (`fingerprints.ts`, per starting level): output that changes for the same decisions is recorded
    on purpose (`PRINT_FINGERPRINTS=1 npx vitest run src/levels`). **Replay**: generating with a stream
    and rebuilding from the recorded decisions give the same model. Mandates and retries are tested on
    small made-up libraries (a subdivision mandating `building.style`, a block mandating `roof.pitch`).
  - **The bridge** from the city: `BuildInput.given`, decisions made above the structure, held like any
    made above (not stored in the description: the city provides them, as the ground the plinth).
    Each name's is an answer, or every declaration on the way down (`Declaration`: value, by whom, how deep, on
    which inner `piece`). The city's levels are known names too (`levels/city.ts`: site, region, district,
    superblock, subdistrict, block), so `district.type`, `subdistrict.step` and `block.zone` reach every
    structure; on the bench the start stands in for the levels above it and may make their decisions.
  - Levels by file: `massing.ts` (`massing`, decides `massing.color`; the layout's buildings until the
    buildings stage), `building.ts` (**the start for every building**: `block.zone` and `building.role`,
    **fixed** decisions (what the piece is: never drawn, never retried), then `building.style`: a house style
    for a main building or garage in an LR or HR zone where one stands (`standsIn`), L and T plans included, else brick, stucco,
    concrete or glass weighted by density and use; those go to **`stack`**: a base, then stories in bands by
    use from the ground up (C shops at every story; CR and CO shops below; COR shops, offices, apartments;
    `stack.shop-height` 4–5 m, `.office-height` 3.5–4, `.home-height` 2.8–3.2, `stack.shop-stories`,
    `stack.office-stories`, `stack.home-stories`), then the roof (form `flat`: a deck and a parapet, `roof.parapet`); compounds
    stack part by part, walls where parts meet void or windowless; a shop story's street walls are
    storefronts), `house.ts` (`house`, in the style the building decided (colonial, craftsman, second empire,
    southwestern; a garage one story), decides `house.overhang`, → `base`/`body`; **the body holds
    the roof space** (so the gable ends take its wall color) and decides `roof.ridge` (across any party
    wall; made here because the stories need the roof's room), `body.stories`, `body.story-height`
    (2.6–3.6 m), `wall.color` and `wall.window-style`, then divides into `wing`s, each split by height into its stories and its roof.
    `wing.stories` is a smaller wing's: as many as the house (`body.stories`), or in 3 of 10 with room for it fewer, its ridge under the main eaves; a user may set it on one wing.
    The body sets back by the eaves, or by steps on sides with a ground-floor door on falling ground, and
    not at all against a party wall; two adjacent party walls refuse; `story` → `shell`; `wall` → bays
    by facing (no windows within 1 m of a neighbor, half within 2.5 m) with door bays at its entrances;
    **`roof` a choice level** (decides `roof.color`, and `roof.form` among the style's forms that fit):
    gable (slabs, knee walls, gable ends), hip or mansard (closed solids from the eaves: soffit, fascia,
    slopes; a mansard's break kept low enough to leave an upper roof), `roof.pitch` (or the mansard's
    `roof.lower-pitch`, `roof.break`, `roof.upper-pitch`) within the style's range and capped to fit,
    all within the footprint), `barrier.ts` (`barrier`, decides `barrier.kind`, `.height`, `.wood`;
    fence or hedge along a strip's outer side, drawn in closed bays so that it can follow the ground, `bentTo`), `layout.ts` (**lot
    layout**; no forms, only decisions. The start is `lot`, deciding only `lot.empty`, the fallback that always works
    and what a vacant lot mandates: the `layout` level below retries its own decisions first, and only its
    refusal, once they're spent, leaves the lot empty. `layout` decides `layout.front`, `block.zone` (given by the city), `layout.party-wall`
    (none, left, right, both; H zones only), `layout.parking` (none, drive, front, side, rear), `layout.drive-side`
    (the lane's side), the footprint's six parts (below), `layout.plan`
    (rectangle, L, T; houses), `layout.height`, `layout.garage`, `layout.fence`, `layout.garden`,
    `layout.rear-path`, `layout.grounds` (lawn or plaza, M and U zones), each among candidates the zone
    (`profileOf`: by density, and whether it's houses) and the lot allow, so it rarely refuses. **A lot's footprint
    is two sums** (`2026-12-28-lot-footprint-design.md`): width = `layout.left-yard` + `.building-width` + `.right-yard`, depth =
    `layout.setback` + `.building-depth` + `.back-yard`. **Each is the real distance** (no minimums, no placement; **the width is the lot's across the building, wherever it
    stands**, so the depth is settled first: a curved road's pieces are one street, and a lot may open out behind a narrow front), and a yard holds the
    drive or parking standing in it. `sum.ts` (`settle`) draws each among what the others can still go with, and **the last nobody
    declared an answer for isn't drawn or stored: it's what's left** (`kit.left`; the inspector says so). A **table** (`rows` in the
    rule) offers parking, garage and drive side only where both sums still work with all that's declared. Usually (the owner,
    2026-12-08: layouts crowded the front) a building stands back by a share of the depth it has to spare (`front`), and its preferred depth
    is a share of its width (`square`: towers square); a row lines up on its block's setback. **How much is built** (`2026-12-29-how-much-is-built-design.md`,
    `amounts.ts`): `layout.coverage` and `layout.floor-area-ratio` are what comes out, unless declared: then they narrow the depth, width and stories, on M lots
    too. `layout.parking-spaces` (28 m² each) follows the real floor area, so **the lot settles its buildings' story counts** and hands
    them down (`storiesFor`). Where cars don't fit, the building is smaller in L and M zones, the parking in H. `links.ts` (`LINKED`): which decisions
    settle each other, so a user's may override a row's. **M zones fill their lots**
    (`fill`, `2026-12-12-m-zone-fills-design.md`): `layout.fill` among `perimeter` (a U round a courtyard,
    open at the back), `bars` (2–4 slabs, `layout.building-spacing` by height), `strip` (a low strip mall at the back,
    parking in front, up to 2 pads at the street corners), `box` (35–60% of the lot, centered) and
    `campus` (a grid of 2, 3, 4 or 6), weighted by zone. **Several buildings are the same two sums**
    (`2026-12-30-shared-lots-design.md`): `layout.building-count` main buildings (a strip mall's are the mall and its pads), each of
    `layout.building-width` × `.building-depth`, `layout.building-spacing` apart (`Part.times` in `sum.ts`); a courtyard has its
    `layout.courtyard-depth`. **What's declared picks the scheme** (`SCHEMES`, `fitting`): it's drawn only among those that can keep it.
    `SHARED_PARTS` is all that settle each other there. Buildings are rectangles in the lot's frame and the
    lot is cut on every line they make, row by row, ground labeled around them; parking always reaches
    the street (driveways through the front strip, a drive lane down the side to parking behind). **Parking,
    paths and gardens** (the owner, 2026-12-12): a lot's parking is as much as its building needs, not a band across the lot, and reaches the street itself or by the
    drive (a corner lot's parking behind its building is reached from the side street, with no drive running
    along it; the stage gives slivers of yard under 0.9 m wide, where the layout's straightened corners leave
    a gap at a bending street, to the ground piece beside them; `scripts/parking-check.ts` finds parking
    cut off); a rear path only where the lot backs onto a street or open land; a garden (`layout.garden`) is a
    small plot by the back door beside a path, or a square on its own in the back yard (`layout.garden-size`,
    perhaps `layout.garden-path` to it), never the whole back yard. **What's declared to stand in the
    back yard (a garden, a rear path) is room it must have** (`roomBehind`), before the depth is settled. Paths joining across lots are deferred. Seed 1: M lots 21–44% covered
    on average by fill. Otherwise it cuts fence strips along lot lines, parking across the front
    or back, then bands across the lot (side yards, the building's, a drive's or side parking's) by depth
    from the front line; a party-walled side has no yard, the building runs to the lot line. The building is
    a compound facing what lies beyond the yards (`faced`: a ray to the lot line) with a main door where the
    path meets it, a garage door where the drive does, a back door for a rear path or rear parking. Buildings
    are `massing` boxes (attribute `layout.role`) until the buildings stage. Ground pieces `yard`, `garden`,
    `drive`, `path`, `parking`, `plaza` draw nothing: `groundOf(tree)` lists them for painting).
  - **The bridge's lot side** (`fromCity.ts`): `lotFromCity(ring, edges, front)` reverses a city ring
    (interior on the left) into a footprint, each edge's character a facing at distance 0, corners under
    3° straightened, and a concave lot laid out on its largest convex part facing a street
    (Hertel–Mehlhorn over `earcut`). `scripts/layout-report.ts` runs every zoned lot of a city through
    it: seed 1, 22.9k lots, 1.8% empty (too narrow or shallow) without the block's rows, 0.2 ms a lot.
- **`bench/`: the bench**, a **dev tool** (the owner, 2026-12-05): `bench.html`, deliberately
  not linked from the city (the user's editor will be the inspector, showing only what they may change). One structure, from a starting level, on a sample
  lot drawn from its context (streets of their category at their distance, lot lines, a neighbor's
  block against a party wall, entrances marked on the ground; for the Lot layout start, lot lines and its
  ground pieces tinted; its zone under Made above), the lot (width, depth, skew, height,
  plinth, within the starting level's ranges), a **context editor** (facing and distance per side, entrances) with presets
  (suburban, corner lot, town-core row, rural). On the right the **derivation tree** (`Derivation.tsx`:
  every node, collapsible, choices marked with what they chose, subtree triangles; hover outlines a
  shape, click selects it), hung under a **lot** row. On the left, the selection: the lot is the
  top-level context, **Made above** (decisions given as the city would, among the candidates the tree
  reached; URL `given`) and a table of every decision (where it was made, if not at the level it's named
  for; a click goes to the piece that made it; Draw everything, Fallbacks); any node, the root
  included, shows its piece, sides and entrances, attributes (set here or inherited from which level)
  and **the decisions it made**, each editable among its candidates (a stored value that no longer fits
  shows as adjusted), those made above shown with a link to their maker, how many configurations it
  tried, with **Draw again** and **Variants of this** (its subtree). A refusal that reached the top
  shows the level and why. A grid of 12 variants (the bench's own random stream, of everything or one
  node's subtree; levels never see randomness), triangle count and build time. **All state is in the
  URL** (`start`, `dec`, …): use it to screenshot a structure. `scene/look.ts` holds the lights and model materials the city and the
  bench share.
- **`pipeline/`** (`2026-12-28-own-rules-design.md`; parts 1–3 built): `generate.ts` takes away what's to be made again and runs the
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
- **`editor/`:** `history.ts` (undo/redo of the editable state; `rework` says what
  a change makes again) and `useCityEditor.ts` (all editor state and actions).
  Components: Toolbar, StagePanel (the parameters, by stage), Inspector, Toasts.
  **The inspector** (`decisions.ts` is its pure model; `Variable.tsx` one variable): **raw variables, by their own
  names and stored values, each listed once where it's set** (the owner, 2026-12-27; labels only in the details):
  Set here, Set above (all that each place above holds, `allAbove`; `there`: this piece can't hold it; its pencil changes it on the nearest that can, `holderOf`, or, ticked, where it was set, `setWhere`), what's inside, and what isn't set, folded by level. A building shows its levels
  as the grammar has them (`levelsIn`, `rowsByLevel`), wrappers like `body` included, whose values are held on the
  building. A variable's details open with its **information box** (`about.ts`: what it means, its level, what it can be, where it's set, who reads it), all from the catalog, in code, never in the JSON;
  a new decision needs its `help`, a new level its line in `LEVEL_IS`. Options come from `stages/options.ts` for city pieces, a derivation's candidates for lots and
  buildings; **Override** opens a control to what's above it. Pieces are outlined in the view (`setPart`). `declare` is the one action: a new value clears
  the user's own below it that it newly goes against, with an offer to keep them (`newlyConflicting`). `tell.ts`
  words toasts. `scripts/city-fingerprint.ts [seed]` shows whether a refactor left a city as it was.
- **`storage/`:** IndexedDB (`proccity` db), debounced autosave (written in slices of a few ms, `jsonPieces`, one save at a time), download/open; cities are stored and
  downloaded as gzipped JSON (`pack.ts`: seed 1, 62 MB → 6.8 MB), and Open takes plain JSON too.
  **Loading a saved city shows its stored tree and does not regenerate.**
- **`scene/`: three views** (`docs/superpowers/specs/2026-11-28-views-design.md`), each with its
  own camera and controls in `scene/controls/`; the toolbar switches them. The orbit camera is gone
  (its zoom stalled near an invisible pivot that panning left floating or buried).
  - **Map** (`map.ts`): orthographic, straight down, north up; drag pans, the wheel zooms about the
    cursor by a fixed factor (20 m to 1.2 × the site across). No fog (it's by depth, and the camera
    sits two site-widths up).
  - **Fly** (`fly.ts`, the default): right drag looks, left drag moves with the grabbed point under
    the cursor, the wheel moves 15% of the way to the ground point under the cursor, WASD and Q/E
    at a speed growing with height. Never below `BuiltView.floorAt` + 2 m (the ground, a bridge deck,
    or the water surface: the riverbed let the camera dive under water).
  - **Walk** (`walk.ts`): first person, 1.7 m up, 2 m/s (Shift 8), pointer lock to look, F back to
    fly. **Only for a city generated through the last stage** (the owner: there must be something
    to walk through). Choosing Walk waits for a click on the ground; the walker drops onto the
    nearest road, facing along it the way with more room (dropped near a road's end, facing off it,
    forward went nowhere). Always at **1× height** (App renders at 1× and locks the slider), with a
    sky gradient (`scene.backgroundNode`) and fog to 3 km in the horizon's colour. Changing the city
    or stage while walking returns to fly. **Where you may walk is `walk/network.ts`** (road strips
    and bridges), kept apart from movement so it can be loosened later (paths, open ground): `move`
    slides along a road's edge, `nearest`, `room`. No picking or hover while walking. A place card shows
    where you are like an address (`walk/locate.ts`): the nearest lot fronting the road underfoot (its
    number counts as you walk; else the road's name), then district and city.
  - **Map labels** (`labels/`), styled after a modern map app (the owner: a guide, not a clone): a 2D
    canvas over the map view. `sources.ts` gathers, per city view, district names (at a point well inside
    each) and road names along their centrelines by route, only for stages up to the one shown.
    `layout.ts` places them each frame the map moves: road classes appear as you zoom in (`SHOW_BELOW`:
    arterials under 8 m/px, collectors 2.2, locals 1), along the road and upright, repeated along long
    roads, only where the road is straight enough, never overlapping (rotated boxes). Districts lead
    zoomed out, streets zoomed in. Candidates are spaced in ground metres, so labels hold still while
    panning. Under 3 ms a frame at 10 km.
  - **Near the camera, the paint is drawn for each view** (`cascade/sharp.ts`): a texture's pixel there covers 5–11 of
    the screen's, however large the textures. The worker turns the footprints in a window (400 m walking, more with
    height) into triangles in paint order (`paint/mesh.ts`), and whenever the view changes they're drawn with the
    camera's own projection, lying on a level plane near the ground, into a texture 1.5× as fine as the screen. The
    ground shader looks a point up by its x and z on that plane, so it's exact on uneven ground. The cascade shows
    beyond the window and until it's ready. (Its material needs `forceSinglePass`: two-pass double-sided drawing
    breaks the paint order.)
  - **The cascade** (`cascade/`): painted stages are sharp from far off down to eye level. Up to 8
    textures of 1024² centred on the camera's ground focus, the innermost 0.1 m a pixel (mipmapped, anisotropic), each twice
    the one inside it, snapped to an eighth of their size; the site-wide texture stays outermost.
    `tintedTerrain` hands its footprints to it; the **paint worker** (`paint/worker.ts`, polygons
    indexed by box in `paint/index.ts`) repaints levels as the focus moves, newest view and placement
    win, and the ground shader layers levels coarse to fine, fading over each one's outer eighth.
    Levels are painted **3×3 supersampled** (colours averaged by alpha, so edges blend without a dark
    fringe and shared edges leave no seam): 0.1 m pixels showed as stair-steps at eye level. The
    innermost repaints in about 90 ms at 10 km; `rasterise` fills spans as 32-bit words, which made
    painting 3–6× faster. Levels much finer than a screen pixel are skipped in map and fly; walking
    paints them all.

  `cityScene.ts` (renderer, cameras, modes, picking, outlines), `view.ts`
  (**`setView` draws again only what looks otherwise**, whatever the edit; only the land itself changing (or another stage
  or height shown) draws it all. `changedPieces` tells which pieces differ, are new or are gone, and `declaredAnew` where
  users declare something else (a building may look otherwise though nothing stored on it differs). What's painted is a
  `Picture` (`paint/picture.ts`), keyed by what it's of (a piece, a road, a junction): keys whose paint differs are
  swapped, in the page and in the paint worker, and what overlaps is painted in an order that comes from the keys, never
  from when it was made. **A renderer says what one piece paints** (`Paints`), and the same rule draws and updates. The
  worker repaints the site texture's squares that were touched (`paint/tiles.ts`). Buildings' 200 m chunks are made again
  where one looks otherwise, old detail staying until the new is derived. An updated view must be the very one drawn from
  nothing: `update*.test.ts` compare them for real edits (paint, boxes, bridges, curbs, furniture), going on to a stage, rerolling and clearing, and their undoing. **Whatever the view remembers can go stale: a new way for the city to change gets a test there**;
  a stage's first pieces make another view (`stageShown`: the page shows a stage before it's made); a cascade level painted before an edit and now too fine to repaint is hidden;
  shows the site plus the current stage's regions; `groundHeightAt`; outlines drape over
  the ground), `slabMesh.ts` (merged mesh with a face → node lookup). The terrain renderer
  merges every region's `ground` into one mesh, then smooths it at draw time
  (`scene/smoothMesh.ts`, pure and tested). Normals are Laplacian-smoothed. Edges are split
  and curved (Phong) by up to 1.25 m × √(site/2 km), about 4.8 m at 30 km, but **only where
  curving moves the surface at least 0.3 m × the same factor** (`CURVE_MIN`), never at water.
  The curve scales because 1.8 km triangles curved by 1.25 m still looked faceted; the owner
  approved the look. Outlines drape on the ground as drawn (`BuiltView.groundAt`,
  `heightSampler`), not on the stored surface, or the curve buries them. Triangles are cut to match their split edges, so
  there are no cracks. Water surfaces are drawn from their outlines alone. It renders with a
  **TSL node material** (`three/tsl`). Per-pixel noise is read from a baked seamless tile
  (`scene/noiseTile.ts`, four channels):
  - kind colours blended by two-octave jittered weights, for ragged edges;
  - colour variation, and a ragged wet-sand band at sea level.

  The bump stays procedural (one noise per pixel): a bump read from the tile showed a regular
  cross-hatch. Noise displacement is ≤ 0.75 m, added to the drawn positions (not in the shader), so what stands on the ground stands on it as drawn. (At 2 km, with the curve, that's the 2 m cosmetic budget;
  the curve's share grows with the site, above.) There's also animated water. It picks by ground point (`nodeIdAt`)
  rather than by face. The sun's shadow box follows the view (`updateShadowBox`): 300 m across up to the whole site by the
  camera's distance to what it looks at, snapped (powers of √2, centres to an eighth), redrawn only when it
  steps or for a second after the city changes (`shadow.autoUpdate = false`), with biases in meters: depth
  bias as a share of the box's depth range (a fixed share of ~2 km detached shadows from their objects), normal
  bias about the filter's reach (`scene/softShadow.ts`, a smooth 5×5); a site-wide box left massing boxes' walls streaked. No shadows in the map view. The pixel ratio is capped at 1.5. Stage renderers live in
  `scene/renderers/`, **not on the stage**,
  so the worker never bundles Three.js. The current stage's regions cover the site
  completely, so the site ground isn't drawn under them; drawing both z-fights. The districts
  renderer reuses the terrain renderer (`buildTerrain` with a tint) and colours it from a
  texture baked from the district footprints (`scene/rasterise.ts`, shared via
  `renderers/tint.ts`), so **districts add no triangles**. Arterials tint superblocks with their
  district's colour and paint road strips near-black. Sub-districts tint the same way, paler as the
  step falls. Blocks tint zones and streets; lots tint like blocks, each lot's colour nudged ±6% so
  neighbours read apart, open ground muted green. Every tinted stage uses a 4096 px site texture
  (2.4 m a pixel at 10 km) plus the cascade. **Roads are painted, not geometry:** arterial ribbons
  (draped every site/300) were dropped once the cascade made painted strips sharp, since at eye
  level they floated over or sank into the curved ground. **Bridge decks** stay geometry
  (`addBridges`), and their heights feed `BuiltView.surfaceAt`.
  **Height exaggeration** (the toolbar's Height ×, 1–4, default 1 (the owner, 2026-12-29), kept in localStorage, not in
  the city; drawn once the slider rests, since it draws the whole city again) stretches only the drawn ground and water (`RenderContext.exaggeration`). Anything
  built on the ground (bridge decks, outlines, later buildings) sits on the stretched
  ground at its real height above it, so structures are deliberately out of scale. That's the
  owner's call. Generation always uses real heights.
  The cameras' depth ranges, zoom limits, shadow depth range and bias, and the shader's noise
  frequencies all follow the site size. **No hover work runs while a mouse button is held,**
  and the hover outline is rebuilt only when the hovered region changes. Rebuilding it every
  frame of a drag made moving the camera crawl at 30 km.
- `server.ts`: **the only listener.** Express serves the built frontend from `dist/`
  (`server/web.ts`: dotfiles ignored, nothing outside `dist/`, a 503 "Building…" page while
  `index.html` is missing) plus the placeholder `/api/health`, over HTTPS (`server/tls.ts`, pages' cert and key;
  a bad cert falls back to plain HTTP rather than a crash loop), with a 301 redirect from
  HTTP (`server/redirect.ts`). `config.ts`: hosts, ports and TLS paths. **Never expose
  `vite dev`:** after the 2026-11-22 cryptominer incident in pages (source, `/@fs/` and the
  transform pipeline were public), proccity serves a build. Design:
  `docs/superpowers/specs/2026-11-22-production-serving-design.md`.
- `server/requestLog.ts`: one journal line per finished request, in the fixed format the
  `telescreen` daily security review (`~/projects/telescreen`) parses:
  `[req] <socket-ip> <METHOD> <status> <path> <bytes> <ms>`. No query string, control
  characters escaped, path capped at 300 chars, successful `/assets/*` hits skipped. A
  deliberate copy of pages' module; keep the format stable or update telescreen with it.

## Three.js notes

- **Import from `three/webgpu`, not `three`.** `WebGPURenderer` uses WebGPU where available
  and falls back to WebGL 2 by itself. Vite aliases bare `three` to `three/webgpu` so
  addons (`three/addons/...`, none in use now) share the same copy. The UI shows which backend is active.
- Three changes API between releases. Check the installed source in `node_modules/three`
  before relying on memory (e.g. `PCFSoftShadowMap` was removed in r186).
- `WebGPURenderer` doesn't support `LineLoop`. Use a `Line` with the first point repeated.
- **A blank canvas with "WebGPU" in the panel means the GPU device was lost.** Seen
  2026-11-20 on the owner's laptop (Chrome/Linux, hybrid NVIDIA 3050 Ti, experimental
  WebGPU flags on): `VK_ERROR_OUT_OF_DEVICE_MEMORY` even for a raw WebGPU clear with no
  Three.js. That's an environment problem, not ours. The owner turned the flags off
  rather than have us add a device-loss → WebGL fallback. Don't re-propose it unprompted.
- Headless Chrome: default flags give WebGL 2 only. `--enable-unsafe-webgpu
  --enable-features=Vulkan` gives a SwiftShader WebGPU adapter whose device is lost
  immediately, even for raw WebGPU, so it **can't test WebGPU rendering**.
  `--virtual-time-budget` stalls async GPU init, so drive Chrome in real time over CDP
  (`--remote-debugging-port`) when you need console output from GPU code, or to click
  through the editor (React range inputs need the native value setter plus `input`/`change`
  events). Use a persistent `--user-data-dir` to test IndexedDB across reloads.

## Dev

**Git:** agents manage the repo. Feature work goes on a branch with a commit per task;
`main` takes merged work. Pushing to GitHub needs the owner's OK.

Runs as the systemd user service **`proccity`**. `npm run dev` runs `vite build --watch` and
`tsx watch ./src/server.ts` via `concurrently`:
- HTTPS (app + API) **5281**, HTTP→HTTPS redirect **5280**. The router maps external **444 → 5281**
  and **81 → 5280** (`PUBLIC_PORTS`, pages' 443/80 pattern one up), so the public URL is
  `https://samarkand.hopto.org:444` and the redirect points there. 5282 is retired but stays
  reserved.
- `npm run dev:restart`, `systemctl --user status proccity`, `journalctl --user -u proccity -f`
- `npm test`, `npm run typecheck` (TypeScript 7), `npm run lint` (**oxlint**:
  typescript-eslint doesn't support TS 7 yet; oxlint is silent when clean),
  `npm run build` (the ~1 MB chunk warning is Three.js and expected).

**Save, then refresh.** There's no hot reload. A save rebuilds `dist/` in well under a second
(`[web] built in …` in the journal). The service runs a **production** build (`npm run dev` sets
`NODE_ENV=production` on `vite build --watch`: the unit's environment says development, and `--mode`
alone doesn't change React's build or `import.meta.env.DEV`), so the
`import.meta.env.DEV` aids (the worker's partition check, the terrain mesh timing log) are
off there. Tests still cover the partition invariant. The source isn't served, so if the
browser doesn't match the source, check the journal for a build error or compare
`dist/assets` timestamps; `npm run dev:restart` rebuilds from scratch.

**A change to `vite.config.ts` needs `npm run dev:restart`:** the watch build keeps the config it
started with (a new page entry was dropped until the restart).

**Screenshot check:** the bench renders blank under `--virtual-time-budget` (async GPU init); drive
Chrome in real time over CDP instead (`Emulation.setDeviceMetricsOverride`, `Page.navigate`, wait,
`Page.captureScreenshot`). Headless Chrome's capture is 87px taller than the page viewport, so
a dark strip along the bottom is an artefact, not a layout bug. Pass a window height
87px larger than the viewport you want:
`google-chrome --headless=new --no-sandbox --ignore-certificate-errors --hide-scrollbars
--enable-unsafe-swiftshader --window-size=1200,907 --virtual-time-budget=12000
--screenshot=<out>.png https://localhost:5281/`
