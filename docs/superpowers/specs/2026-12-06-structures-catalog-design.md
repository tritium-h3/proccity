# Lots, layouts, buildings: three city stages and the catalog between them — design

Draft for the owner, 2026-12-06; revised 2026-12-08 with the owner's answers and their correction.

The owner (2026-12-06): "we will probably have to come up with the full list of buildings we will need to
specify, because that's a contract between the stages." And (2026-12-08): "there should be three *stages*:

1. The lot stage decided the parameters of the lot, the size and shape.
2. The lot layout stage decides the structures on the lot, and their footprints: the building(s), the
   barriers, the paths and drives, the parking lots, the lawns and gardens.
3. The building stage decides the specifics of the buildings, using the finer version of the shape
   grammar."

This replaces part 2 of `2026-12-06-lot-layout-design.md`, whose `lot` level is in fact the layout. Part 1
(compound footprints) stands.

## The owner's answers (2026-12-08)

1. **Decisions specify use**, and the use decision says how the stories are split (shops below,
   apartments above).
2. **Townhouses are decided at the block level**, laid out at the lot layout stage with the buildings'
   sides on the lot lines and the setback as specified, if any.
3. **Only R, C and O for now** (every zone the blocks stage has). Civic buildings, gas stations, industry,
   parks and farms are parked.
4. **The lot layout is its own stage.** Walking through a city whose buildings aren't fleshed out yet, you
   see the layouts' buildings as massing boxes.

## The stages

```
blocks    divides sub-districts into blocks; decides each block's zone, and the layout
          decisions its lots must agree on (layout.party-wall, layout.setback, layout.building-depth)
lots      divides blocks into lots of the right size and shape (exists)
layout    divides each lot into its pieces: building footprints, yards and gardens, drives,
          paths, parking, barriers                                                    (new)
buildings derives each building on its footprint: stories by use, walls, roofs        (new)
```

Each stage divides what the one before produced, as every city stage does. **The grammar spans them**:
decisions are named for the level that uses them (`layout.setback` is used by the layout), and any stage
above may make them; a decision made above always wins. So the blocks stage deciding `layout.setback` is
the existing mandate mechanism (`givenFrom`, `src/levels/given.ts`), now from a real city stage.

**Townhouses, step by step** (the owner's example):

1. *Blocks*: a block of HCR. Its lots must form a row, so the block decides `layout.party-wall: yes`,
   `layout.setback` and `layout.building-depth` once, from the block's stream.
2. *Lots*: the block is split into lots of the right size (HCR's 16 × 30 m). The lots stage reads
   `layout.building-depth` so a lot is deep enough for the building and what goes behind it.
3. *Layout*: each lot is split into a building at the setback, the building depth deep and the lot's full
   width (party walls where the sides face a neighbor; a corner lot's street side is a wall), then decides
   its own things: a garden behind or not, a path from a rear entrance to an alley.
4. *Buildings*: the building gets its footprint and context (street in front at the setback, party walls,
   doors) and derives stories, walls and a roof.

A lot that can't take what's mandated refuses, and **its layout falls back to empty** (the last fallback),
counted in the stats.

## The layout stage

It runs the layout grammar on every R, C and O lot: today's `lot` level, renamed `layout` (its decisions
`layout.*`), and grown to every zone. It's a choice level whose forms are layouts, so decisions keep one
name across forms and the block can mandate them without knowing the form:

| form | what it does | zones |
|---|---|---|
| `detached` | building inside the lot: front, side and back yards, drive and garage for houses (today's house lot) | LR, HR houses, MR in a garden |
| `row` | building from side line to side line, at the setback, `layout.building-depth` deep; a yard, garden or service yard behind | HR townhouses, HC, HO, HCR, HCO, MCR, the U zones (as podiums, until towers) |
| `pad` | building set back behind its parking | LC, LO, MC, MO |
| `empty` | nothing: the fallback, and what a vacant lot mandates | every zone |

Decisions (each among candidates that fit, as today):

| decision | used by | may be made by |
|---|---|---|
| `layout.form` | the layout | the block (`row` when `layout.party-wall`) |
| `layout.party-wall` | `row` | the block |
| `layout.setback` | all | the block |
| `layout.building-depth` | `row`, `pad` | the block |
| `layout.height` | all (the building's volume) | the block (a row's height) |
| `layout.side-yard`, `layout.drive`, `layout.plan`, `layout.garage` | `detached` | |
| `layout.fence`, `layout.garden`, `layout.rear-path` | `detached`, `row` | |
| `layout.parking` | `pad` | |

**Uses (answer 1).** The lot carries its zone; its use is the zone's uses from the ground up (HCR: shops,
then apartments), handed to the building in its context. The building decides how many stories go to each
(`building.ground-stories`), so the use decision is how the stories are split.

**What it stores.** The layout's decisions per lot, as attributes on the lot (a description, rebuilt
deterministically), **and** its pieces as child regions of the lot: footprints are slabs from the ground
to `layout.height`, yards, drives, paths and parking are slabs open to the sky. Regions keep the city's
subtractive invariant, picking and the inspector working as they do for every stage. About 25,000 lots
at 10 km make 150–200k pieces; if the save grows too much, the pieces are rebuilt from the decisions on
load instead (the door CLAUDE.md keeps open). Each lot draws from its own stream (a hash of its id), so
layouts stay local.

**How it looks.** Each building footprint is a massing box to its height (answer 4), standing on the
stretched ground at real heights, the plinth down to the lowest ground under it; tinted by use. Ground
pieces are painted through the cascade like streets (drives and paths gray, parking darker, gardens
green). Boxes are one merged mesh: about 10 triangles each once compacted, 250–500k in all, measured
before anything else and chunked by area if needed.

## The buildings stage

It derives each footprint with the building levels, given everything decided above (the block's and
layout's decisions, the zone's uses):

| level | for | state |
|---|---|---|
| `house` | R in `detached` and `row`. **A townhouse is a house with party walls on opposite sides**: no level of its own (the house refuses only adjacent party walls) | exists; wings in phase 3 |
| `building` | everything else: decides `building.stories`, `building.story-height`, `building.ground-stories`, and splits the stories into bands by use (`shops`, `offices`, `apartments`), each a box until it has levels | new |
| `garage` | outbuildings | massing |

Story counts by density, as `building.stories` candidates: L 1–2, H 2–4, M 3–6, U 8–40 (weighted low).
Until the buildings stage runs, a city shows the layout's boxes; after it, the derived buildings.

## Build order

1. **The layout stage, as boxes**: rename the level to `layout`, add `row`, `pad` and the block's
   decisions; the blocks stage decides `layout.party-wall`, `layout.setback`, `layout.building-depth`
   for the blocks that need them; lots read the building depth; the stage, its renderer, the walk.
2. **The buildings stage**: houses on one-part footprints, `building` with stories by use.
3. **Wings**: houses on compound footprints (part 1 of the lot-layout spec).

## Parked (answer 3)

Civic buildings, gas stations, industry, parks, farms and farmsteads, office parks and malls with several
buildings, courtyards.

## Questions for the owner

1. **The block's decisions**: `layout.party-wall`, `layout.setback`, `layout.building-depth` as you
   named them, plus `layout.height` so a row's roofline agrees. Which zones' blocks make them: all of HC,
   HO, HCR, HCO, MCR and U, and a share of HR (the rest detached)?
2. **The forms**: `pad` (building behind its parking) for LC, LO, MC and MO; `row` for the U zones until
   towers come?
3. **Storing the layout as regions** (children of lots, like every stage), with descriptions on the lots
   as the fallback if saves grow too much?
4. **Townhouses as houses with party walls**, rather than a level of their own?
