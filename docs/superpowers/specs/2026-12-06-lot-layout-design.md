# Lot layout and compound footprints — design

Approved by the owner 2026-12-06 ("This design makes sense to me"). Step 2 towards buildings: lot layout
as more levels of the same grammar.

## Build order (the owner: "build the massing boxes first, and then integrate the buildings quickly")

1. **Lot layout with boxes.** Compound shapes inside the derivation (`group`, joins), the `lot` level, and
   every structure drawn by `massing`: a T house is a box per wing. The Lot start on the bench, and the
   test against a city's LR lots. A lot's own footprint stays one convex polygon: a concave city lot
   is laid out on its largest convex part, and the rest stays lot ground (the spec makes other parts yard
   anyway).
2. **Into the city.** A buildings stage that lays out each lot from a description and draws the boxes,
   with ground cover painted. Its design is settled with the owner when phase 1 is in.
3. **Real houses.** `house` replaces `massing` for the main building: wings, the joint and the valley.

## Why

The plan (CLAUDE.md, "Towards buildings"): lot layout is the grammar one level up. A lot is divided into
the main structure's footprint, outbuildings, a driveway, a path, yards and fences, Manor Lords' order,
and each footprint is handed its context. The owner's model for the result is **City-State Metropolis**:
a lot, then footprints within it, then the structures.

The owner (2026-12-06) asked for a T-shaped house in its lot, with a driveway coming from the wing past
the T's other arm. That set three wishes against each other:

1. lot layout hands over only convex pieces (what the grammar divides);
2. the house is a single footprint (one node that makes the house's decisions);
3. the lot owns the ground in the T's notch (the driveway is the lot's, not the house's).

Any two can hold:

- **1 + 2**: the footprint is the T's bounding rectangle, so the notch is inside the house. The building
  does site work.
- **1 + 3**: the lot hands over several house pieces beside the driveway. The house's shared decisions
  (style, pitch, color, the valley where the roofs meet) move up into lot layout, and no node is the
  house.
- **2 + 3**: the footprint is a T, which isn't convex.

The separation the owner pictured is **lot layout owns the ground; the building owns one footprint**,
so convexity is the one to give up, and as little as possible. General concave shapes were drafted and
set aside as a dead end (`2026-12-06-shapes-design.md`). This spec gives convexity up only where lot
layout hands a footprint to a structure.

## Part 1: compound footprints

### The model

- **A footprint is one or more convex parts.** A rectangle is one part, an L or a T two, a cross three.
  Parts are quads for houses (corners of 85–95°, as now). A lot's parts are any convex polygons.
- **Parts meet edge to edge.** Two parts share all or part of a side (the T's stem meets part of the
  bar's front side). They never overlap, and their union is one piece with no holes.
- **Each part is a wing.** The structure's first level hands each part on as a convex shape. From there
  down, every piece is what the grammar handles today.
- **Where another part meets a side is a span on that side**, like an entrance: `Side.joins`, a list of
  `{left, right}` in meters along the side. The rest of the side keeps its facing. A wing's walls skip
  their joins (the wings open into each other), and its roof is told what meets it there. Context is
  handed down: the structure works the joins out once, from the parts, and gives each wing its own.
- **The context's sides follow each part's sides**, entrances included, with joins worked out from the
  geometry. A side wholly against another part faces `inside`.

### How lot layout makes one

Lot layout cuts the lot with the convex operations it has (`splitAlong`, `inset`). It then **groups**
some of the pieces into one child: "these parts are one footprint, handed to `house`". `group(shapes)`
checks that they meet edge to edge and returns the compound with its joins. Lot layout needs no new
geometry beyond that.

For the owner's T, with its bar across the back and a driveway beside the stem: cut by depth into front
yard | middle band | bar band | back yard, cut the middle band into side yard | stem | driveway, and cut
the bar band into side gap | bar | side gap. Then group stem and bar. The driveway ends on the bar's
front side, so the bar gets a vehicle entrance there (a garage door, which the walls already draw).

### How the house uses one

- **Wings.** The house decides which wing is the main one (by default the widest). The house still makes
  its decisions once for all wings: style, overhang, `roof.ridge`, stories, story height, colors. One value
  per name per tree, so the wings match without asking.
- **The joint.** The body sets back from the footprint by the eaves. Where a wing joins another, its
  walls must reach the other's wall line, so the strip of eave room across the join goes to the joining
  wing (the strip and the wing are one convex quad). The house works this out across the footprint
  before handing out wings, using the computed `house.wall-line` it has now.
- **The valley.** A gable wing joining another's side runs its roof on until it dies into the other's
  slope. That extension lies inside the main wing's roof volume (over its walls, within its footprint,
  under its ridge), so the main wing's roof draws it, as it would a dormer. The joining wing's roof stops
  at the shared plane. The join on the main roof's side carries what the main roof needs: the joining
  wing's ridge height and width (the pitch is shared).
- **What refuses.** A joining wing wider than the wing it joins (its ridge would rise above the other's)
  refuses, and the house picks another main wing or plan. Mansards on compound plans refuse for now.
  Hips with valleys come later; until then `roof.form` on a compound plan is gable. Two parts meeting end
  to end in a straight line are one wing, so `group` merges them.

### What doesn't change

- A one-part footprint derives exactly as today, so **the fingerprints don't change**.
- The operations under the wings, and the drawing, stay convex.
- Concave city lots (6% of them, `scripts/shape-report.ts`) become compound at the bridge: triangulated,
  then triangles merged while they stay convex (Hertel–Mehlhorn). That's a handful of parts at most.

### Parked

- A lower wing (one story against two) needs its own name (`wing.stories`), since one value per name per
  tree is still the rule: the same scoping question as the mixed-use building.
- Courtyards (a footprint around a hole): parts with holes between them are refused for now.

## Part 2: lot layout for houses

**Revised 2026-12-08:** the owner split the city side into three stages, lots (size and shape), layout (the
pieces on a lot) and buildings; see `2026-12-06-structures-catalog-design.md`. What follows becomes the
layout stage's `layout` level, without forms (the owner: decisions, not forms), its decisions renamed `layout.*`.

### The `lot` level

A **starting level**, like `house`, so a lot is described like any structure: `{start: 'lot',
footprint, context, height, decisions}`. The footprint is the lot (its parts), the context is what each
lot side faces (`street-*`, `neighbor`, `open`, at distance 0: the lot line), the height is the zone's
cap. One description holds the whole lot's decisions, the house's included. In the city that's what a
lot will store (step 4).

`lot` is a **choice level**. Its forms:

- **`house`**: a single-family lot (this spec).
- **`empty`**: nothing built, the yard over the whole lot. **This is the fallback that always works**:
  it comes last in the order, so refusals climbing to the lot end here when nothing else fits. The
  city's vacant lots will mandate it (`lot.form: empty`).

Later forms: townhouse, storefront, apartment and so on (step 3).

### The pieces, and their levels

| piece | level | draws |
|---|---|---|
| the main building | `house` | the house, on a compound footprint |
| a detached garage or shed | `massing` (a box), until it has its own levels | a box |
| fences and hedges along lot lines | `barrier` | as now |
| the driveway | `drive` | nothing in the model: ground cover |
| the path from the street to the main door | `path` | ground cover |
| front, side and back yards | `yard` | ground cover |

**Ground cover is painted, not geometry** (principle 9). The lot's ground isn't flat, so a flat drive
would float or sink. `drive`, `path` and `yard` draw nothing into the model and are listed as ground
pieces with their outlines: the city will paint them like roads, and the bench tints its flat ground
with them. Yards are named now so trees and gardens have a level to go in later.

### Decisions

Named for the level that uses them. The lot makes them by default, since its pieces must agree on them,
and a block may mandate any of them (the owner's townhomes: setback, height, roof form and pitch).

| name | what | candidates |
|---|---|---|
| `lot.form` | what the lot holds | house, then empty |
| `lot.front` | which street side is the front | the street sides, highest category first, then longest; the city's `front` will mandate it |
| `lot.setback` | front yard depth | 3 m up to about a third of the lot's depth (30 m at most), more likely shallow on small lots |
| `lot.side-yard` | the least gap to a side lot line | 1.2–4 m |
| `lot.plan` | the house's plan | rectangle, L, T, only those that fit; weighted to rectangle |
| `lot.drive` | where the driveway runs | left, right or none (none only where a street other than the front's reaches the lot, or on narrow town lots) |
| `lot.garage` | where cars go | in the house (a vehicle entrance on the wing the drive reaches), detached (a box at the drive's end), or none |
| `lot.fence` | which lot lines get barriers | none, back, back and sides |

The house's own decisions (`house.style` and down) stay with the house. A lot that's too small for any
plan at its setbacks refuses through its decisions, and in the end becomes `empty`.

### Layout

All cuts are the convex operations, on the lot's main part (its largest). Any other parts are yard.

1. **Barriers**: strips 0.6 m wide inset along the lot lines `lot.fence` names (thin strips, as the
   barrier level asks).
2. **Front yard**: inset from the front side by `lot.setback`.
3. **Across the lot** (square to the front): side yard | building band | driveway band | side yard, the
   drive on its side.
4. **The building band by depth**: the house's footprint, then the back yard. The plan cuts the
   footprint's band into parts (the T's stem and bar, the L's two wings) and the notches become yard, or
   driveway where the drive passes them.
5. **The driveway band by depth**: the drive, then a detached garage at its end (or yard). With
   `lot.garage: house`, the drive ends at the house and the wing it reaches gets a vehicle entrance.
6. **The path**: a strip from the front lot line to the main door, cut out of the front yard. Where it
   meets the house is the house's main pedestrian entrance.

The house's context comes from the cuts: each side's facing (the front street, a neighbor or open land
beyond the yards), its distance (the yard's depth), and the entrances where the path and drive meet it.
That's the "context handed down" the grammar already has.

### Determinism and locality

A lot's layout depends only on its description and, when generated, a stream derived from the lot
itself (CLAUDE.md: "keep layout and building local to a lot"). The city can then lay out a lot on
demand and get the same result every time.

### The bench

- **Lot** joins the starts, with presets (suburban interior, corner, rural, town-core edge) and a sample
  lot of 24 × 40 m (sliders over LR's range, 12–100 × 25–140 m, height 6–20 m).
- Ground pieces are tinted on the bench's ground (drive gray, path pale, yards green), and the
  derivation tree shows lot → yards, drive, house → wings → ….
- The house start gets plan presets (rectangle, L, T) so wings can be looked at alone.

### Testing

- Compound footprints: `group` (joins, merging collinear parts, refusing overlaps and holes), wings
  tiling the footprint, closed shells across wings, the valley within the main roof's volume, a
  one-part footprint unchanged (fingerprints), and new fingerprints for L and T houses.
- Lot layout: pieces tile the lot, every piece within its lot, the house's context matching its cuts
  (distances equal to yard depths, entrances where the path and drive meet it), `empty` reached when
  nothing fits, mandates (`lot.form: empty`, `lot.setback`, `house.style` from a block) holding.
- **Against the city**: every LR lot from a sample of a default city becomes a lot description (the
  bridge's conversion: `edges` and `front` to a context, concave lots to compound footprints) and
  derives without throwing. The share that ends `empty` is reported, and should be small.

## Not in this

- The buildings stage in the city (step 4): storing lot descriptions, painting ground pieces, drawing
  houses near the camera.
- Other zones (step 3), townhouses and rows.
- Trees, gardens and decorations in the yards.

## Looking ahead: rows

The owner (2026-12-06): "We'll probably have to move the metaphor up sooner rather than later; rowhouses
for example will require coordination amongst lots." By principle 7, a row's coordination belongs to the
block. The block becomes a level whose rule mandates its lots' decisions (`lot.form: townhouse`,
`lot.setback`, `house.style`, `roof.pitch`), and the lots' shared sides become party walls (a `neighbor`
at distance 0, which the house already handles). That's the first city stage to adopt the kit (path B),
and it's why the lot is a level now rather than code inside a stage.

## Questions for the owner

1. **The decision list**: is it the right first cut? In particular `lot.garage` (an attached garage as a
   vehicle entrance on a wing, a detached box, or none) and fences on back and side lot lines only.
2. **Outbuildings as `massing` boxes** for now, matching "as boxes" in the original step plan, while the
   house is fully modeled?
3. **Corner lots**: the drive from the side street is the obvious next variation. In this spec, or later?

## As built: phase 1 (2026-12-06)

- `compound.ts`: `group` (merges parts sharing a whole side where that stays convex, records `joins`,
  marks a side met along its whole length `inside`, refuses pieces that don't all meet), `openSpans`,
  `convex`. `Shape.parts`; `partsOf`, `volume`, `isEmpty` and `splitHeight` take a compound, the cutting
  operations refuse one. `Start.check`: each start checks its own footprint (`checkConvexFootprint` for
  the lot). `hexa` takes any convex ring.
- `lot.ts`: the `lot` start and choice level, as the spec, with `lot.height` (the main building's volume,
  5–10 m) added. The front is ranked by street category; the setback, side yard, drive, plan, garage and
  fences are each offered only where they fit (a detached garage only where its box fits whole behind
  the house), so the lot rarely refuses, and a refusal moves `lot.form` to `empty` straight away (the
  form is its first decision, and the first decision moves fastest). Cuts are `clip`s in absolute
  coordinates: bands across the lot, strips by depth from the front line. Fence strips are trimmed
  square for the barrier. The house's sides face what a ray from the middle of each open stretch meets
  at the lot line, at that distance; the main door goes where the path meets it, a garage door where the
  drive does. `massing` draws a box per part.
- `fromCity.ts`: `lotFromCity`. Concave lots: the largest convex part facing a street (two equal halves
  of an L-shaped lot picked the one away from the street).
- The bench: Lot among the starts; lot lines instead of party-wall blocks, and ground pieces tinted.
- `scripts/lot-layout-report.ts`, seed 1: 2,813 LR lots, 190 vacant, 2,585 houses, 38 empty (too narrow
  21, too narrow at the middle 5, too shallow 5, no street left on the part laid out 6), none threw,
  0.8 ms a lot. Plans: 1,854 rectangles, 364 L, 367 T.
