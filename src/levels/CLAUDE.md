# The building grammar

**`levels/`: the grammar** (pure, no Three.js; `2026-12-06-levels-design.md`). **There are no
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
- `density.ts`: what a special zone's buildings are built as (`builtAs`: civic as MO, utilities as LO, a farmhouse as LR), and **how thickly a zone is built by its density step** (`thickness`, 0–1): the part of a zone's usual heights used (`thickened`), how wide a tower
  is, how much of its lot a big box takes, and whether an M lot is built round a courtyard or spread out. A usual range narrows; what a user may declare doesn't.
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
  on opposite opaque faces in its plane is dropped, the rest merge by plane, way, color and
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
- Levels by file: `massing.ts` (`massing`, decides `massing.color`: how the layout level stands for its buildings, which the buildings stage
  derives), `building.ts` (**the start for every building**: `block.zone` and `building.role`,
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
  are `massing` pieces (attribute `layout.role`), derived in full by the buildings stage. Ground pieces `yard`, `garden`,
  `drive`, `path`, `parking`, `plaza` draw nothing: `groundOf(tree)` lists them for painting).
- **The bridge's lot side** (`fromCity.ts`): `lotFromCity(ring, edges, front)` reverses a city ring
  (interior on the left) into a footprint, each edge's character a facing at distance 0, corners under
  3° straightened, and a concave lot laid out on its largest convex part facing a street
  (Hertel–Mehlhorn over `earcut`). `scripts/layout-report.ts` runs every zoned lot of a city through
  it: seed 1, 22.9k lots, 1.8% empty (too narrow or shallow) without the block's rows, 0.2 ms a lot.
