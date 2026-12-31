# Density first, and land that isn't buildings

2026-12-31. **A draft, for the owner to approve.** It would replace `2026-11-23-districts` (the puzzle fill) and `2026-11-27-subdistricts`
(the density field). The numbers for today come from [the city report](../../city-report/README.md).

## What's wrong

- **47% of the land is empty**, and mostly nobody chose it: an empty district is what's left when nothing else fits the neighbor table.
- **Density falls off cliffs.** 38% of the borders between densities are jumps of 4 steps or more, and 75% of downtown's border is empty land.
- **Everything else is buildings.** No land is parks, schools, utilities or a preserved strip. In the denser districts, whatever isn't
  a lot with a building is a street.

The first two are one problem. We pick each district's *type*, and hope density comes out gradual. The third is a missing kind of land.

## 1. Density is decided first

The land is cut into **cells** of about 100 ha, as terrain is made of cells. Each gets a density step from 0 to 9:

- It falls with travel from the centers (the main one, and smaller towns), with some chance in it. Slopes and rivers make travel longer.
- **Neighbors are never more than 2 steps apart.** This is the grade itself, true by construction, so there are no repairs, budgets
  running out or leftovers.
- Hills are the exception. They're open land, and may stand beside anything, as a park may.

**0 is the bottom of the grade, not the absence of one**: countryside, with farms, woods, a road and about three houses. Undeveloped goes away.

I tried this on the report's 20 terrains, as a throwaway:

![The same 20 cities with a density grade](2026-12-31-districts-prototype.svg)

| | now | prototype |
|---|--:|--:|
| Land at step 0 | 48%, empty | 12%, countryside and hills |
| Borders that jump 4 steps or more | 38% | none (most is 2) |
| Downtown's neighbors | 75% empty | Urban and Low urban |
| Downtown's share of the land | 7.1% | 2.8% |

## 2. Districts grow from cells

A district starts at a cell and takes in neighbors whose density suits its type, up to about 350 ha (now 600). **Financial doesn't grow**: it's
the main center's cells and stops at its budget, about 3% of the land at the default Growth.

- **A type is a character at a density**: Town business and Low urban can both be step 5. The density says which types are possible, and the
  rule draws one.
- **The neighbor table becomes what's usual, no longer a law.** The grade does the table's job. In the prototype about 8 km of border a city
  has a pair the table doesn't list, never more than 2 steps apart, such as Suburban beside Low urban.
- **A district's cells become its sub-districts**, trimmed where arterials cross them. Today they're cut afresh and their density is worked out
  again by blurring the districts'. With one grading there's nothing to work out twice.
- A user sets a district's type or a cell's step as now. Theirs holds, and the land around it eases toward it.

## 3. Land that's occupied, but not by homes, shops or offices

These are **zones**, like the ones we have, so nothing new is needed to decide them. A block may be zoned a park; so may a whole sub-district, by
declaring `block.zone` there, and that's a large park.

| zone | what it is | where |
|---|---|---|
| `PK` | park, square, playground, sports field | everywhere there are homes; small and frequent where dense, large where sparse |
| `CV` | civic: school, library, fire station, hospital, place of worship, cemetery | on collectors, about one or two a sub-district |
| `UT` | utility: substation, water works, depot | a few a city, at the edges of districts, on collectors or arterials |
| `OS` | open space: woods, meadow, preserved right-of-way | river banks, shores, hills, strips along some arterials |
| `AG` | farmland | steps 0 and 1 |

**A sub-district sets aside its own share** (`subdistrict.open-land`; it replaces `superblock.open-land`, how often a sub-district is left empty), then its blocks fill the rest. The
rule sees the whole sub-district, so it can put its park in the middle of the homes instead of at random.

A first guess at the share of land, streets aside, to be tuned by looking:

| step | parks | civic | utility | open space | vacant lots |
|---|--:|--:|--:|--:|--:|
| 7–9 | 8% | 4% | 1% | – | 2% |
| 4–6 | 10% | 7% | 2% | 2% | 4% |
| 2–3 | 8% | 6% | 2% | 8% | 4% |
| 0–1 | – | 1% | 1% | 30%, and farms | – |

**Vacant lots** we already have, as a decision. They'd be spread by density as above.

**What stands there.** Parks get grass, trees and paths, with few props. Farmland gets fields and woods. Civic and utility lots start with plain
buildings we can already make, in grounds of their own; real schools and churches are new buildings, designed later.

## In what order

Each ends with a city to look at, and the report beside the one before.

1. Cells, the grade, and districts grown from them.
2. Sub-districts from the cells.
3. Countryside at step 0.
4. Parks and open space.
5. Civic and utility lots, and vacant ones by density.

## What could go wrong

- **More districts means more arterials.** There'd be about 35 districts a city, not 17, and arterials are planned from district to district.
  If step 1 lays too many, arterials get redesigned straight after it, before the rest.
- **Rings.** You asked for no core-to-edge gradient in the sub-districts. This does fall away from centers; the towns, the terrain and the
  chance in it are what keep it from reading as rings. Judge that on the maps above.
- The prototype has only cells and types. Residents, jobs and streets will be known once step 1 is built.

## For you to decide

1. **Does the falling-away look right in the maps**, or too much like rings?
2. **How much countryside?** The prototype has 12%, and from none to 35% in one city. I'd keep it near that.
3. **May the grade replace the neighbor table** as the rule, with the table as what's usual? I'd say yes.
4. **Are the five zones the right ones**, and are their names?
