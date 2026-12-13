# The buildings stage — design

Draft for the owner, 2026-12-12; approved 2026-12-13 as "a first swag". Steps 1 and 2 are built: see As built. Step 2 of `2026-12-06-structures-catalog-design.md`'s build order: each
building the layout made is derived with the finer grammar. That spec's section "The buildings stage" is
the starting point; this one supersedes it where they differ.

## Given (the owner, 2026-12-12)

**Decisions are made at generation.** The stage derives every building once, decide-only, and stores its
decisions on the building's region: a description, never a seed. Geometry is derived from them when drawn.

**Drawing is by view.**

- **Map**: massing boxes for everything (no derivation), each box's top in its roof's color.
- **Fly** and **walk**: detail by on-screen size, per chunk of the site. Each chunk shows one of:
  - the full model, near;
  - walls and roofs, with windows drawn by the shader, in the middle distance;
  - boxes, far.

  Fly high and nearly everything is boxes. Meshes are built in workers as the camera moves and cached,
  and boxes stand in until a chunk is ready.

**Storage.** Decisions only for buildings: about 15–25 values each. Saves get compressed (gzip, the
browser's `CompressionStream`; seed 1's JSON is 10:1). Whether the layout's pieces stop being stored and are
rebuilt from `data.layout` on load (about 5 s for seed 1; map mode paints them site-wide, so not lazily) is
decided after this stage, on the measured size.

## Measured (seed 1, 2026-12-12)

| what | number |
|---|---|
| buildings | 21,669 (20,967 main, 702 garages) |
| house derive, drawn and compacted | 3.2 ms |
| the same, drawing switched off (≈ decide-only) | 0.46 ms, so about 10 s for the city on one thread |
| save | 44.7 MB, 4.9 MB gzipped |

Lots by what stands on them:

| | lots |
|---|---|
| H stores, offices, mixed use (HC, HCR, HCO, HO) | about 13,400 |
| houses (LR, HR), rectangles | 3,100 |
| houses, L or T plans (compound footprints) | 1,600 |
| M fills (perimeter, bars, strip, box, campus) | about 1,060 |
| U towers | about 980 |
| L commercial and office | about 400 |

The town core dominates: what H buildings look like is most of what the city looks like.

## Open questions

Asked one at a time; answers recorded here.

1. **What the first step builds: everything, coarse.** One `building` level for every building: stories
   and bands by use for all, flat roofs and window bands for buildings that aren't houses, today's house
   styles on rectangular houses. L and T houses stay boxes until wings (step 3). This builds the whole
   path end to end (the stage, storage, detail by chunk), then each kind is refined.

Follows from the grammar, not asked: `layout.height` is the building's volume and `building` divides it
(every level divides the fixed volume it's given). Stories and story height are chosen to fit beneath it,
and a row's mandated height gives its block one roofline.

2. **A lot's buildings match.** The lot decides `building.style` and the colors once, and mandates them to
   every building on it: a garage looks like its house, and a campus reads as one development.
3. **Rows are mixed by block.** A row block decides `building.row` (a decision of its own), with three
   values:
   - uniform: the block mandates style and colors, one terrace;
   - one style: the block mandates the style, and each house picks its colors;
   - eclectic: each house decides everything within the mandated height and setback.

   So some streets read as one developer's terrace and others as grown lot by lot.
4. **A building that isn't a house shows stories, walls and bays.** It uses the house's story → wall → bay
   levels: windows spaced by facing (none on party walls), doors at the layout's entrances, a storefront
   on a shop's ground floor and a flat roof with a parapet. Cornices, awnings and tower podiums come later.

## The design

### The `building` level

One start, `building`, replaces `house` as the entry. It decides `building.style` from the building's
**role** (main or garage), its **uses** (from the zone), its volume and what was mandated. The style
table (today's `STYLES`, extended) narrows everything below it.

- **House styles** (colonial, craftsman, second empire, southwestern): for main buildings in R zones of
  density L and H, on one-part footprints. Below the style it's today's levels: `house.overhang`, base,
  body, stories, walls, bays, roof.
- **Other styles**, for everything else:

  | style | walls | windows | where |
  |---|---|---|---|
  | `brick` | brick reds and browns | narrow punched | H and M |
  | `stucco` | pale | wide punched | L, H, M |
  | `concrete` | grays | wide, in rows | M and U |
  | `glass` | dark glass, light frames | full width | U, some M offices |

  Weights by density and use, in the style table. They're settings to tune, not fixed numbers.
- **Garages** take their lot's style (answer 2), with one story and the style's roof. The style's story
  range doesn't apply to them.

**Bands by use.** The zone's uses run from the ground up:

| uses | stories, from the ground |
|---|---|
| C | shops (all stories) |
| R, O | apartments or offices |
| CR, CO | shops on the ground floor, then apartments or offices |
| COR | shops, then offices, then apartments |

`building.ground-stories` decides how many shop stories there are (1, sometimes 2) and
`building.office-stories` the office share in COR. Story heights are per use:

| use | story height |
|---|---|
| shops | 4–5 m |
| offices | 3.5–4 m |
| apartments | 2.8–3.2 m |

These are decided as `body.story-height` per band. Stories fill the volume from the ground; what's left
under `layout.height` is the roof's.

**The pieces.** For a building that isn't a house:

1. `building` splits off a base where the ground falls (as the house does), then the body.
2. The body splits by height into bands by use, then stories.
3. Each story is a shell of walls.
4. Each wall is bays by facing:
   - a shop story's street walls are a **storefront**: glass between piers, with the doors at its
     entrances;
   - other walls take the style's windows.
5. The roof is `flat`, a new form of the `roof` choice level: a parapet round the edge and the roof
   surface. Only the new styles offer it.

**Compound footprints.** A building that isn't a house derives each part as its own body. Where parts meet,
the walls face `inside` and have no windows. Flat roofs meet cleanly, so a perimeter block's U or an L reads
as one building. A house on an L or T plan stays a massing box until wings (step 3), since its roofs would
have to join.

### Who decides what

| decision | values | made by |
|---|---|---|
| `building.style` | the table above | the lot (answer 2); a uniform or one-style row block |
| `wall.color`, `roof.color` | per style | the lot; a uniform row block |
| `building.row` | uniform, one style, eclectic | a row block (answer 3) |
| `building.ground-stories`, `building.office-stories` | stories | the building |
| `body.stories`, `body.story-height` | per band | the building |
| `wall.window-style` | per style | the building, else the lot's main building |
| roof form and pitch | per style | the building |

**Lot matching, in practice.** Each building is its own derivation: two buildings in one tree would have to
share every decision, even stories, which a garage can't. So the stage derives a lot's main building first,
and hands its `building.style`, `wall.color` and `roof.color` to the lot's other buildings as given
(decisions made above). Those three are stored once, on the lot, and every building on the lot reads them
from there. A lot whose garage can't take the style keeps the garage a massing box (counted), rather than
changing the house.

**Rows.** `blocks/layout.ts` decides `building.row` on a row block from its own stream. Then:
- **uniform**: it also decides the style and colors on the block;
- **one style**: it decides only the style;
- **eclectic**: it decides nothing more.

`givenFrom` passes whatever the block decided to every building on it.

### The stage

`buildings` comes after `layout`. For each lot with a building:

1. Rebuild the layout's pieces from `data.layout` (`layLot(…, stored)`, about 0.2 ms). This gives each
   building's shape and context: what each side faces and how far, and its entrances.
2. Derive each building **decide-only**: a kit flag that skips drawing and compacting (0.46 ms against
   3.2 ms for a house).
3. Store each building's description on its region (`data.building`):
   - its context (sides and entrances, about 200 bytes);
   - `layout.height`;
   - its decisions.

   The footprint is the region itself. Together these are the description `{start, footprint, context,
   height, decisions}`, so drawing never needs the layout again.
4. A building that refuses every configuration stays a massing box (counted by reason in
   `buildingStats`). The lot isn't emptied: its layout stands.

Buildings get no child regions: stories and walls stay in the derivation tree (the 2026-12-08 answer). The
stage adds about 10–15 MB raw to seed 1's save, about 1–2 MB gzipped. It runs on one thread first, with a
target of under 15 s for seed 1. If it's over, it's split across workers.

### Drawing

`scene/renderers/buildings.ts`, with three levels of detail:

- **Box** (map, far): today's massing boxes, now colored from the decisions: walls in `wall.color`, the top
  in `roof.color`, a shop band in the storefront's color. No derivation; it's built once for the site.
- **Coarse** (fly and walk, middle distance): derived with `detail: 'coarse'`. Walls stop at the story and
  draw as plain panels, and a facade material's shader draws the window grid. The panels carry the window
  layout (bay spacing, glass width, sill and head, storefront or not) as vertex attributes. Roofs are drawn
  in full: they're few triangles and carry the silhouette.
- **Full** (near): the whole derivation, compacted.

The site is cut into **chunks** of about 200 m. Each frame, a chunk's level comes from its on-screen size
(its bounding sphere's projected radius), with a margin so it doesn't flicker between two levels. Chunks
are built in a pool of workers (the derivation is pure), newest view first, and cached by chunk and
level, with the box mesh standing in until they're ready. In map view only boxes are drawn. Walk's
nearby ring is full.

**Budget**: about 1–2 million triangles on screen. Measured at seed 1:
- a town-core street in walk;
- fly at 300 m;
- fly at 2 km.

### Saves

Saves are gzip-compressed (IndexedDB and downloads), and opening takes either form. With no legacy data to
keep, plain JSON downloads need not open, but it costs nothing to accept them.

## Build order

1. **The `building` level**, on the bench:
   - `building` replaces `house` as the start;
   - the non-house styles, bands by use, storefronts and the flat roof;
   - garages, and compounds as parts;
   - decide-only and coarse detail.

   Fingerprints recorded.
2. **The stage**:
   - per lot, main building first, the lot's decisions handed to the rest;
   - rows by block (`building.row`);
   - descriptions stored, stats and timing.
3. **Box rendering from decisions**, which covers map view.
4. **Chunked detail in fly and walk**, with the worker pool and the three levels.
5. **Compressed saves**, then measure: save size, generation time, triangles and frame time. Then decide
   whether the layout's pieces stop being stored.

## As built: steps 1 and 2 (2026-12-13)

- **`levels/building.ts`**: the start `building`. `building.zone` and `building.role` are **fixed** decisions
  (a new `fixed` flag on candidates: what the piece is, never drawn and never retried, so a refusal below
  can't turn a house into a store). House styles need a residential L or H zone, one part and four corners
  near square (`checkFootprint`: the house's roofs assume it); a five-sided house lot takes stucco or brick.
  `house` no longer decides the style: `building.style` replaces `house.style`.
- **`stack`** decides `stack.shop-height`, `stack.office-height`, `stack.home-height` (one per use: a name
  has one value per tree, so per band it can't be `body.story-height`), `stack.shop-stories` and
  `stack.office-stories`; the stories fill the volume from the ground and what's left is the roof's.
  `roof.parapet` belongs to the new `flat` form. Its pieces reuse the house's `story`, `wall`, bays and
  `base`; a wall facing `inside` (where parts meet) is void, and a wall keeps windows off its joins.
- **Garages** are 5.4 m tall (were 3.2: too low for a story under any house roof).
- **Decide-only** (`draw: false`) draws nothing and doesn't expand `QUIET_LEVELS` (story, base, foundation,
  steps: they never decide or refuse). Expanding them took the stage from 7 s to 48 s.
- **`stages/buildings/`**: rebuilds each lot's layout from `data.layout` for its buildings' shapes and doors,
  derives the first main building, then the rest given its `LOT_DECISIONS` (style, wall color, roof color),
  each from its own stream, the plinth from a 5 m ground raster. `data.building` holds `{ origin, shape,
  given, decisions }`: the city's givens are stored with the description, so drawing needs nothing else. A
  stage that adds no regions shows the newest regions before it (`view.ts`), through the layout's renderer
  until step 3.
- **Row blocks** decide `building.row` (uniform 0.3, one style 0.4, eclectic 0.3) and, by it, the style and
  colors (`blocks/layout.ts`, four more draws from the block's stream).
- **Seed 1**: 21,669 buildings, 20,308 described. 1,361 refused: 1,244 at `building` (mostly L and T houses
  waiting for wings), 117 in `stack`. Styles: brick 8.1k, stucco 5.6k, concrete 2.2k, craftsman 1.8k,
  southwestern 1.3k, colonial 0.6k, glass 0.5k, second empire 0.3k. The stage takes 7 s; the whole city
  26 s. The save grows from 44.7 to 62.2 MB (6.9 MB gzipped, from 4.9).

## As built: steps 3 and 4 (2026-12-13)

- **`scene/renderers/buildings.ts`**: the layout's painted lots (`paintLayout`, shared with the layout
  renderer) and the buildings in **chunks of 200 m** (`scene/buildings/detail.ts`). Each chunk's box mesh is
  built at once and colored from `appearance()` (`levels/building.ts`): walls in the wall color, a shop
  story in glass, the top in the roof color. A building without a description keeps the layout's colors by
  use. The box meshes also do the picking, hidden or not.
- **Levels by on-screen size**: 10 m seen larger than 55 px is full, larger than 5 px coarse, else boxes,
  20% easier to stay at a level than to reach it. At most 120 chunks in detail, nearest first. The map
  view passes no camera, so every chunk is boxes there.
- **Workers** (`scene/buildings/worker.ts`, `build.ts`): one pool for the page, up to 4, each job numbered
  so a reply for a chunk that has moved on is dropped. A chunk derives its buildings from their descriptions
  on the ground as drawn (floor at the highest point under the footprint, plinth to the lowest); a building
  that won't derive there is drawn as a massing box. Out come three batches: solid, glass, facade panels.
- **Coarse walls** are facade panels (`ModelBuilder.facade`) carrying their window row as vertex attributes
  (along, up, wall length, story height; windows, glass width, sill, head); the facade material draws glass
  in a light frame. Where a window cell narrows under a few pixels it blends to the wall's average (its share
  of glass): procedural windows have no mipmaps and shimmered into speckle.
- `Rendered.live` (`update(camera | null, height)`, `onChange`) carries anything that follows the camera
  through `BuiltView` to the frame loop; a change redraws the shadows.
- Seen in headless Chrome (WebGL 2, SwiftShader) in fly over the dense core and in walk in a suburb. Frame
  time and triangles on a real GPU are still to measure (step 5).

## As built: step 5 (2026-12-13)

- **Saves are gzipped JSON** (`storage/pack.ts`), in IndexedDB (`{ id, gz }`; a document stored whole still
  loads) and as downloads (`.proccity.json.gz`); Open takes either. Seed 1 in Node: 62 MB of JSON, 6.8 MB
  gzipped. Saving is stringify 0.3 s plus gzip 0.57 s (a stream), where IndexedDB's structured clone of the
  document took 0.9 s; loading is gunzip 0.14 s plus parse 0.43 s. A city generated in Chrome took 8 MB of
  IndexedDB and came back on reload without regenerating.
- **The layout's pieces stay stored**: at 8 MB, rebuilding them on load isn't worth it yet.
- **Chunks** (`scripts/chunk-report.ts`, seed 1): 1,152 chunks, median 8 buildings, at most 75. Coarse is
  about 120 triangles and 1 ms a building (the densest chunk 8.9k triangles, 0.1 s). Full is about 500
  triangles a building for houses and mid-rises (the densest chunk 35k, 0.25 s), but **towers are heavy**:
  a chunk of 6 is 184k triangles and 2.5 s, nearly all curtain-wall windows. Full only reaches chunks within
  about 140 m (10 m over 55 px), so a view holds a handful; at most 120 coarse chunks is about 1M
  triangles. Towers in full are the first thing to lighten when the buildings are refined.
- Frame time on a real GPU is still unmeasured: headless Chrome renders in software.
