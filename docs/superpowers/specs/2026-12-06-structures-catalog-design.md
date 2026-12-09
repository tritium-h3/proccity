# Lot, layout, building: three levels and the catalog between them — design

Draft for the owner, 2026-12-06; revised 2026-12-08 with the owner's answers.

The owner (2026-12-06): "we will probably have to come up with the full list of buildings we will need to
specify, because that's a contract between the stages." And (2026-12-08): "There needs to be three levels
here: the lot level, the lot layout (where footprints are placed), and the building level, where the
buildings are fully decided and built."

This replaces part 2 of `2026-12-06-lot-layout-design.md`, where one `lot` level both chose what a lot
holds and placed it. Part 1 of that spec (compound footprints) stands.

## The owner's answers (2026-12-08)

1. **Decisions specify use**, and the use decision says how the stories are split (shops below,
   apartments above).
2. **Townhouses are decided at the block level**, then laid out at the lot layout level with the
   buildings' sides on the lot lines and the setback as specified, if any.
3. **Only R, C and O for now.** Civic buildings, gas stations, industry, parks and farms are parked.
4. **There is a lot layout level.** Walking through a city whose buildings aren't fleshed out yet, you
   see the lot layouts as massing boxes.

## The three levels

```
block ─ decides what its lots must agree on: rows or detached, the row's setback
  └ lot ─ what the lot holds: its use, or nothing
      └ layout ─ where things go: footprints, yards, drive, parking, fences
          └ building ─ the structure: stories by use, then walls, roofs (massing until built)
```

### Lot: what the lot holds

`lot` is the starting level for a city lot. It reads the city's context (the footprint, each side's
facing, the street it fronts) and the zone, which the block mandates (`lot.zone`, renamed from the
blocks stage's `zone` attribute: a decision made above the lot). It decides:

| decision | values | candidates |
|---|---|---|
| `lot.use` | `none`, `R`, `C`, `O`, `C/R`, `C/O`, `C/O/R` | the zone's: LR → `R`; HCR → `C/R`; UCOR → `C/O/R` |
| `lot.front` | a side | the sides facing a street, highest rank first (the city's `front` is given) |

`none` is the empty lot: the fallback that always works, and what a vacant lot mandates. Anything else
hands the whole lot to `layout`.

**A use lists uses from the ground up.** `C/R` is shops on the ground floor and apartments above; `C/O/R`
is shops, then offices, then apartments. The building reads it to split its stories (below). One value
per lot today; mixed zones have a single mixed value, so a lot of HCR is always `C/R`. If the owner wants
an HCR lot to sometimes be a plain shop, the zone's candidates widen.

### Layout: where things go

`layout` is a **choice level**. Its form is the kind of layout, so its decisions are shared across forms
(`layout.setback` means the same in every form, and the block can mandate it without knowing the form):

| form | what it does | zones |
|---|---|---|
| `detached` | the building stands inside the lot: front yard, side yards, back yard; a drive and garage for houses | LR, HR (houses), MR (apartments in a garden), LO |
| `row` | the building spans the lot from side line to side line (party walls on sides facing a neighbor), set back from the front by `layout.setback`, a yard or service yard behind | HR (townhouses), HC, HO, HCR, HCO, MCR, U zones (as podiums) |
| `pad` | the building sits back, with parking between it and the street | LC, LO, MC, MO |

Decisions (each among candidates that fit, as the lot level does today):

| decision | forms | made by default at | may be mandated by |
|---|---|---|---|
| `layout.form` | | the layout, from the use and the zone | the block (rows) |
| `layout.setback` | all | the layout | the block (a row's setback; 0 for storefronts) |
| `layout.side-yard` | detached, pad | the layout | |
| `layout.drive` | detached | the layout | |
| `layout.plan` | detached | the layout | (rectangle, L, T: today's) |
| `layout.garage` | detached, R only | the layout | |
| `layout.fence` | detached, row with R | the layout | |
| `layout.parking` | pad | the layout | (front, front and side) |

Today's house lot becomes `layout`'s `detached` form, unchanged except for names (`lot.setback` →
`layout.setback` and so on). The layout hands each footprint to a building level, with its context
(street at the setback, neighbors beyond the yards, party walls, doors where the path, the drive or the
parking meets it), and the ground pieces to `yard`, `drive`, `path`, `parking`.

**Rows are coordinated by the block** (the owner's answer 2): the block decides `layout.form: row` and
`layout.setback` once, so every lot of a row agrees, and each lot lays out its own house with party walls
where its sides face a neighbor. On a corner lot the street side gets a wall, not a party wall. A lot that
can't take a row (too narrow for a house, too shallow) refuses, and refusals climb: the lot falls back to
`none`. Neighbors' heights and styles agreeing is the same mechanism: the block mandates `body.stories` or
`house.style` on the row.

### Building: the structure

| level | uses | footprint | state |
|---|---|---|---|
| `house` | `R` in `detached` and `row` | one part, or wings | exists (one part; wings in phase 3). **A townhouse is a house with two party walls**, so it needs no level of its own (the house refuses two *adjacent* party walls today, not opposite ones) |
| `building` | everything else | one part, or wings | new: decides `building.stories` and `building.story-height`, splits the stories by `lot.use`, and draws each band as a box until the uses get real levels |
| `garage` | an outbuilding on a house lot | one part | massing for now |

`building` splits stories by use the way `body` splits a house into stories: `C/R` gives a ground band of
`building.ground-stories` (1 to 2) shop stories, then the rest apartments. Each band is a level named for
its use (`shops`, `offices`, `apartments`), drawn by `massing` until each has its own levels (a storefront
ground floor, office floors, apartment floors). This is answer 1: the use decision is how the stories are
split. A tower is a `building` whose upper bands set back from a podium; that's a later decision of
`building`, not a separate level.

Story counts come from the density, as candidates for `building.stories`:

| density | stories |
|---|---|
| L | 1–2 |
| H | 2–4 |
| M | 3–6 |
| U | 8–40, weighted low |

### Site pieces

| level | what | drawn |
|---|---|---|
| `yard` | lawns and gardens | painted |
| `drive` | a driveway | painted |
| `path` | a footpath to a door | painted |
| `parking` | a surface lot (stall lines cosmetic, in the shader) | painted |
| `barrier` | fences and hedges | modeled (exists) |

### Parked (the owner's answer 3)

Civic buildings, gas stations, industry, parks, farms and farmsteads, office parks and malls with several
buildings, courtyards.

## Phase 2: into the city, as boxes

The owner's answer 4: **every R, C and O lot is laid out**, and its buildings are drawn as massing boxes,
so walking through the city shows lot layouts. Houses stay boxes too until phase 3 gives them wings.

- **A `buildings` stage after lots.** For each block it makes the block's decisions (rows or detached for
  HR blocks, the row setback) from the block's stream; for each lot it runs `lot` with those, the zone, the
  city's `front` and, for vacant lots, `lot.use: none` given from above.
- **It stores descriptions, not geometry**: each lot's decisions, rebuilt deterministically in the worker
  when drawn. Each lot draws from its own stream (a hash of the lot's id), so lots are local, keeping
  lazy generation by area open.
- **Plinth** from the ground under each footprint (highest point for the ground floor, the plinth down to
  the lowest).
- **Drawing**: one merged mesh of boxes, standing on the stretched ground at real heights. Use bands are
  tinted (shops, offices, apartments, houses), so mixed use reads from a distance. Drives, paths and
  parking are painted into the lots texture through the cascade.
- **Budget**: about 25,000 lots at 10 km; a box draws 10 triangles once compacted, so about 250–500k
  triangles with bands and garages. Measured first; merged by area chunks if it's too much.
- **The bench** gets the Lot start back as the three levels, with the zone and the block's decisions under
  Made above.

## Questions for the owner

1. **`lot.use` as one value per zone** (HCR lots are always `C/R`), widened later if wanted?
2. **The layout forms**: `detached`, `row`, `pad`. Is `pad` (building behind its parking) right for LC,
   LO, MC and MO, and `row` right for U zones until towers come?
3. **Townhouses as houses with party walls**, rather than their own level?
4. **Phase 2 scope**: every R, C and O lot as boxes in one go, with stories split and tinted by use?
