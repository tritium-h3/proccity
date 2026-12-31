# Districts from seeds, density between them, and land that isn't buildings

2026-12-31. **Approved by the owner; steps 1 and 2 of the build order are done.** It replaces `2026-11-23-districts` (the puzzle fill) and
`2026-11-27-subdistricts` (the density field). Today's numbers come from [the city report](../../city-report/README.md).

## What's wrong

- **47% of the land is empty**, and mostly nobody chose it: an empty district is what's left when nothing fits the neighbor table.
- **Density falls off cliffs.** 38% of the borders between densities are jumps of 4 steps or more, and 75% of downtown's border is empty land.
- **Everything else is buildings.** No land is parks, schools, utilities or a preserved strip.
- **Density hardly matters inside a district.** It sets the size of blocks, and of lots in L zones. F9 and F8 look the same.

## The idea

**A district's type says what its uses are. Density says how thick they are.** A person steers a city by its districts.

## 1. Three phases

The land is cut into **cells** of about 100 ha. Then:

1. **Seeds.** Some cells are given a district type. Each type has a share of the city, set by Growth, and **every city gets at least one of
   each** that its terrain allows. Two seeds are never too close for density to grade between them. The report lists any type a city is missing.
2. **Density.** Each seed has its type's density, and the land between grades from one to the next. Slopes lower it. The aim is no more
   than 2 steps between neighbors.
3. **Growth.** Districts grow outward from their seeds over that map, sooner into cells whose density suits them. **Financial doesn't grow
   past its budget**, about 3% of the land at the default Growth.

A district's cells then become its sub-districts, trimmed where arterials cross. Today those are cut afresh and their density worked out again.

![Ten cities: districts from seeds, and the density they grew by](2026-12-31-districts-phases.svg)

This is a throwaway prototype on the report's terrains. Over 20 cities:

| | now | prototype |
|---|--:|--:|
| Empty land | 47% | none: 5% is Countryside and hills, 11% is Rural |
| Borders that jump 4 steps or more | 38% | 2% (and 6% jump 3) |
| Downtown's neighbors | 75% empty | 85% Urban and Low urban |
| Downtown's share of the land | 7.1% | 2.7% |
| Districts a city | about 17 | about 23 |
| Cities with every type | – | all 20 |

**The neighbor table becomes what's usual, no longer a law.** Where seeds go and the density between them do its job. About 11 km of border a
city has a pair it doesn't list, such as Suburban beside Low urban.

## 2. How a person steers

- **The whole city**: Growth and Settlements, as now, and each type's share, if they want more or less of one.
- **One place**: they see the finished district map, with its seeds, and set any cell to a type. That cell becomes a seed. Density is worked out
  again and the districts regrow around it.
- **Theirs always holds.** Seeds the rules placed give way when they're too close to grade; other seeds a person set don't, so two of theirs
  side by side can make a cliff.
- **Only what's near changes.** Below, 13 of 77 cells change type, and the far side of the city stays as it was.
- A cell's density can still be set by itself, within its type's range.

![Setting one cell to Financial](2026-12-31-districts-edit.svg)

What the prototype gets wrong here: a Rural seed beside the new downtown should have given way.

## 3. Density, inside a district

The balance of homes, shops and offices is the type's alone. A higher step means more of the same:

- **buildings**: taller, and covering more of their lots, within what the zone allows
- **zones**: the heavier one of the same use likelier (`UR` over `MR`)
- **vacant lots**: fewer
- **blocks and lots**: smaller or larger, as now, but evened out (U6 has smaller blocks than U8 today)

## 4. Countryside, R0

A new district type at step 0, in place of Undeveloped: farms, woods, a road and about three houses. Hills are Countryside too, mostly open space.
The seven other types keep their steps, 1 to 9.

## 5. Special zones

Parks, civic, utilities, open space and farmland are zones, in [the zoning notes](../../notes/zoningBlocks.md) with the rest: which districts
allow them and which roads they face. **The type says which, and density how much.** They're decided as any zone is, so a person may
declare `block.zone: PK` on a whole sub-district and have a large park.

A sub-district sets aside its share first, then its blocks fill the rest. The rule sees the whole sub-district, so a park can go in the middle of
the homes and a school on a collector. Parks downtown and in the suburbs are both a mix of kinds and sizes, plazas likelier where it's dense.

The share of land, streets aside (`SHARES`, `stages/blocks/aside.ts`), to be tuned by looking. Within a range, denser sub-districts take less:

| district | PK | CV | UT | OS | AG |
|---|--:|--:|--:|--:|--:|
| Countryside | – | – | 1% | 40% | the rest |
| Rural | 1% | 2% | 1% | 15% | 40% |
| Suburban | 8–10% | 6% | 1% | 5–8% | – |
| Town core | 8–10% | 8% | – | – | – |
| Town business | 6–8% | 5% | 3% | – | – |
| Low urban, Urban | 8–12% | 6% | – | – | – |
| Financial | 8% | 3% | – | – | – |

River banks and shores are open space in any district.

**What stands there** is a decision, `lot.use`: a park, plaza, square, playground or sports field; a school, library, fire station, hospital, church or cemetery; a
substation, water works or depot; woods, meadow or shore; a field, pasture, orchard or farmhouse. Parks get grass, trees and paths, with few props. Civic and utility lots start with plain
buildings we can already make, in grounds of their own; real schools and churches are designed later.

## In what order

Each ends with a city to look at, and the report beside the one before.

1. **Done.** Cells, seeds, density, growth, and setting a cell.
2. **Done.** Sub-districts from the cells, and what density does inside a district.
3. **Done.** Parks and open space, and farmland. The countryside's few houses are its farmhouses.
4. **Done.** Civic and utility lots, with plain buildings.

## Still to find out

- **Districts and terrain regions.** A district is part of one terrain region, and the prototype let them grow across. I'd have growth stop at a
  region's edge, which keeps the tree as it is, and give a region with no seed a district that suits its density. That may make more
  districts than 23. If the maps look worse for it, we talk again.
- **Arterials** are planned from district to district, so more districts may mean too many. If step 1 shows that, they're redesigned next.
