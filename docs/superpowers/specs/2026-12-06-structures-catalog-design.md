# Lots, layouts, buildings: three city stages and the decisions between them — design

Draft for the owner, 2026-12-06; revised 2026-12-08 with the owner's answers and corrections; approved
2026-12-08 ("I want to see it happen"). Step 1 is built: see As built.

The owner (2026-12-06): "we will probably have to come up with the full list of buildings we will need to
specify, because that's a contract between the stages." And (2026-12-08): "there should be three *stages*:

1. The lot stage decided the parameters of the lot, the size and shape.
2. The lot layout stage decides the structures on the lot, and their footprints: the building(s), the
   barriers, the paths and drives, the parking lots, the lawns and gardens.
3. The building stage decides the specifics of the buildings, using the finer version of the shape
   grammar."

Then: "I don't think the layouts should have a 'form' at all. I think these should be *decisions*. We
don't specify a row house at all: we merely mandate that the houses have party walls in a certain
orientation, and other specifications. And 'pad' or 'detached' can be other decisions made at the block or
other level, such as mandated parking. We may not even need to separate building or tower, those are
perhaps building styles."

So **the contract between the stages is a list of decisions, not a list of buildings**. This replaces
part 2 of `2026-12-06-lot-layout-design.md`, whose `lot` level is in fact the layout. Part 1 (compound
footprints) stands.

## The owner's answers (2026-12-08)

1. **Decisions specify use**, and the use decision says how the stories are split (shops below,
   apartments above).
2. **Townhouses are decided at the block level**: the block mandates party walls, setback and building
   depth; the layout puts the building's sides on the lot lines.
3. **Only R, C and O for now** (every zone the blocks stage has). Civic buildings, gas stations, industry,
   parks and farms are parked.
4. **The lot layout is its own stage.** Walking through a city whose buildings aren't fleshed out yet, you
   see the layouts' buildings as massing boxes.
5. **No forms.** A row house, a pad, a detached house aren't kinds; they're what certain decisions
   produce.
6. **Only H zones can be rows**: HC, HCR and HCO blocks mostly (not all), HO and HR some.
7. **Store things consistently**: the layout's output is regions, as every stage's is.

## The stages

```
blocks    divides sub-districts into blocks; decides each block's zone, and the layout
          decisions its lots must agree on (party walls, setback, building depth, parking)
lots      divides blocks into lots of the right size and shape (exists)
layout    divides each lot into its pieces: building footprints, yards and gardens, drives,
          paths, parking, barriers                                                    (new)
buildings derives each building on its footprint                                      (new)
```

Each stage divides what the one before produced. **The grammar spans them**: a decision is named for the
level that uses it (`layout.setback` is used by the layout) and made by default where its pieces must
agree, but any stage above may make it, and a decision made above always wins. The blocks stage deciding
`layout.setback` is the mandate mechanism the levels already have (`givenFrom`, `src/levels/given.ts`),
now from a real city stage.

**Townhouses, step by step** (the owner's example):

1. *Blocks*: a block of HCR. Rows need every lot to agree, so the block decides `layout.party-wall: both`,
   `layout.setback` and `layout.building-depth` once, from the block's stream.
2. *Lots*: the block is split into lots of HCR's size (16 × 30 m). The lots stage reads
   `layout.building-depth`, so a lot is deep enough for the building and what's behind it.
3. *Layout*: the lot is split into a building at the setback, the building depth deep, across the lot's
   whole width. Its sides facing a neighbor are party walls; a corner lot's street side is an ordinary
   wall. Then the layout decides its own things: a garden behind or not, a path from a rear entrance to an
   alley.
4. *Buildings*: the building gets its footprint and context (the street at the setback, its party walls,
   its doors) and derives stories, walls and a roof.

A lot that can't take what's mandated refuses, and **its layout falls back to empty** (the last fallback,
and what a vacant lot mandates), counted in the stats.

## The layout stage

One level, `layout` (today's `lot` level, renamed and without its forms). What a lot looks like comes from
its decisions; each takes candidates that fit the lot, its zone and what was mandated:

| decision | values | what it does | usually made by |
|---|---|---|---|
| `layout.empty` | no, yes | nothing on the lot | the lot (vacant) |
| `layout.party-wall` | none, left, right, both | the building's sides on those lot lines, as party walls where they face a neighbor (left or right alone: a semi-detached pair) | the block; H zones only |
| `layout.setback` | meters | the building's distance from the front line | the block for rows, else the layout |
| `layout.building-depth` | meters | how deep the building is | the block for rows, else the layout |
| `layout.height` | meters | the building's volume, for the buildings stage to divide | the block for rows (one roofline), else the layout |
| `layout.parking` | none, drive, front, side, rear | where cars go: none (street parking), a house's drive, or a parking lot before, beside or behind the building. A parking lot in front is what a "pad" was | the block (LC, LO, MC, MO), else the layout |
| `layout.side-yard` | meters | free sides' distance from the lot line | the layout |
| `layout.plan` | rectangle, L, T | the building's footprint as one part or wings | the layout |
| `layout.garage` | in the building, detached, none | | the layout, with `drive` |
| `layout.fence` | none, back, back and sides | | the layout |
| `layout.garden` | no, yes | a garden behind the building | the layout |
| `layout.rear-path` | no, yes | a path from a rear entrance to the back line (an alley) | the layout |

**Rows by zone (answer 6).** The block decides `layout.party-wall` for all its lots. Only H zones may have
party walls at all:

| zone | blocks with party walls |
|---|---|
| HC, HCR, HCO | mostly (0.85) |
| HO, HR | some (0.3) |
| every other | never (`none` is the only candidate) |

The shares are settings of the blocks stage.

**Uses (answer 1).** The lot's zone gives its uses from the ground up (HCR: shops, then apartments). The
layout hands them to the building in its context; the building decides how the stories are shared out
(below).

**Stored as regions (answer 7).** The layout's pieces become child regions of the lot, as every stage's
output does: building footprints are slabs from the ground to `layout.height`, yards, gardens, drives,
paths and parking are slabs open to the sky, barriers thin slabs. The subtractive invariant, picking and
the inspector work as for every stage. The decisions are attributes on the lot (`layout.setback` and so
on), so the inspector shows them and can pin them, as a zone or a step is pinned today. About 25,000 lots at
10 km make roughly 150–200k regions; that's measured first.

Each lot draws from its own stream (a hash of its id), so a layout stays local to its lot.

**How it looks.** Each building footprint is a massing box to its height (answer 4), standing on the
stretched ground at real heights, the plinth down to the lowest ground under it, tinted by use. Ground
pieces are painted through the cascade like streets (drives and paths gray, parking darker, gardens
green). The boxes are one merged mesh: about 10 triangles each, 250–500k in all, measured first and
chunked by area if needed.

## The buildings stage

One starting level, `building`, for everything. **Buildings and towers are styles** (`building.style`),
as are the house styles (colonial, craftsman, second empire, southwestern): the style's candidates come
from the uses, the volume and what's mandated, and the style table narrows everything below it, as
`house.style` does now. So today's `house` levels become the house styles' branch of `building`, and a
townhouse is a house-style building with party walls on opposite sides (the house refuses only adjacent
party walls).

`building` decides `building.stories`, `building.story-height` and `building.ground-stories`, and splits
the stories into bands by use (answer 1): shops, offices, apartments, each a box until it has levels.
Story candidates by density: L 1–2, H 2–4, M 3–6, U 8–40, weighted low.

**Stored consistently too**: each building is the footprint region the layout made, its decisions as
attributes; its model is derived from them when drawn. The finer pieces (stories, walls, bays) stay in the
derivation tree, not in the city document: at around a hundred pieces a building they'd be millions of
regions. Until the buildings stage runs, a city shows the layout's boxes.

## Build order

1. **The layout stage, as boxes**: the `lot` level becomes `layout` with the decisions above; the blocks
   stage decides `layout.party-wall`, `layout.setback`, `layout.building-depth`, `layout.height` and
   `layout.parking` where its lots must agree; lots read the building depth; the stage, its renderer,
   the walk.
2. **The buildings stage**: `building` with its styles, the house styles on one-part footprints, the rest
   as bands by use.
3. **Wings**: houses on compound footprints (part 1 of the lot-layout spec).

## Parked (answer 3)

Civic buildings, gas stations, industry, parks, farms and farmsteads, office parks and malls with several
buildings, courtyards.

## Questions for the owner

1. **The decision list**: anything missing or wrong? In particular `layout.parking` as the one decision
   that makes a pad (parking in front), a house's drive, or nothing (street parking).
2. **Buildings' storage**: the footprint region with the building's decisions on it, the finer pieces
   derived when drawn. Is that consistent enough, or should the city document hold more of a building?
3. **One `building` level** with the house styles as a branch of `building.style`?

## As built: step 1, the layout stage (2026-12-08)

- `levels/layout.ts` replaces `lot.ts`: one level, no forms. Decisions as listed above, plus `layout.empty`
  (first, so a refusal goes to empty), `layout.front`, `layout.zone` and `layout.drive` (the lane's side).
  `layout.parking` is decided by the layout from zone weights (`profileOf`), not yet mandated by blocks.
- A town-core store (H zones, not houses) may fill its lot to the back line (no back yard minimum), or
  storefront rows refused on most end lots.
- **Buildings are regions open to the sky**, with their box height as an attribute, not slabs to
  `layout.height`: the partition check needs every height band covered, and the column above a building
  belongs to it. Ground pieces are merged per kind per lot (one `yard`, one `path`, …) to keep the region
  count down: about 100k at 10 km.
- The lots stage doesn't read `layout.building-depth` yet: lot depths come from the zone as before. About
  4% of row lots can't take their block's row (end lots too shallow for its depth) and end empty.
- The save grows from 14 to 48 MB at 10 km (seed 1), and the stage takes about 5 s. The fallback stands:
  rebuild the pieces from `data.layout` on load, if the size matters.
- Massing boxes: about 330k triangles; a mixed-use building shows its ground floor's use in a 4.5 m band.
