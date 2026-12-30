# Lots with several buildings, and back yards

The third group of the reconciling list (`2026-12-28-reconciling-design.md`, "What else"): items 5 (several buildings on an
M lot) and 6 (the back yard).

**Status: built (2026-12-29).** What differs from the design, and what was measured, is under "As built".

## Today

What happens when a value is declared for a whole city (seed 1; M lots at 10 km, houses at 6 km):

| declared | lots that could take it | have it | without declaring it |
|---|---|---|---|
| 4 buildings | 1,051 M lots | 97 | 13 |
| coverage 40% (within 1.5 points) | 1,051 M lots | 44 | 45 |
| the same | 6,364 H and L house lots | 6,071 | 208 |
| a garden at the back | 2,740 house lots | 1,982 | 449 |

- **On M lots a count is mostly dodged.** The scheme (`layout.fill`) is drawn first, and one with no count to keep is
  drawn instead: of 1,051 lots, 402 become courtyards. Nothing says so.
- **Coverage and floor area ratio do nothing there**, and nothing says that either.
- **`layout.building-width` means two things**: one building's width on most lots, all of them together on M lots. Depth is always
  one building's.
- **On a campus the spacing isn't the spacing**: buildings stop at 60 m wide, and whatever is left widens the gaps between columns.
- **A courtyard's depth has no name**, so it can't be declared.
- **A garden is settled last**, from what the back yard happens to leave. A rear path or parking drawn before it can take its place.

## Several buildings: two sums and a product

Every scheme is a grid of equal buildings, `rows` × `columns`:

    lot width = left yard + columns × building width + (columns − 1) × spacing + right yard
    lot depth = setback + rows × building depth + (rows − 1) × spacing + back yard

    coverage × lot area         = count × building width × building depth
    floor area ratio × lot area = that × stories

| scheme | columns × rows | count |
|---|---|---|
| `box` | 1 × 1 | 1 |
| `bars` | 1 × 2–4 | 2–4 |
| `campus` | 1–3 × 1–2 | 2, 3, 4 or 6 |
| `strip` | 1 × 1, and its pads | 1–3 |
| `perimeter` | 1 × 1, round a courtyard | 1 |

So the ordinary lot is the same sum with a count of one, and what works there (the last part undeclared is what's left, Override,
"held to…") works here.

### What the names mean

| decision | now | becomes |
|---|---|---|
| `layout.building-count` | bars and campuses only | **how many main buildings the lot has**, in every scheme |
| `layout.pad-count` | a strip mall's pads | gone: a strip mall of 3 buildings is the mall and 2 pads |
| `layout.building-width` | all the buildings together | **one building's**, as the depth is |
| `layout.building-spacing` | between rows; between columns, at least | between any two, exactly |
| `layout.courtyard-depth` (new) | – | from the front wing to the open end of a courtyard |

A courtyard building's depth stays its wings' thickness. Its own sum is: setback + wing + courtyard depth + back yard. Its
courtyard's width is what its two wings leave of its width.

A pad stays 14 × 14 m. It counts towards coverage and floor area, and isn't held to the building width or depth, which are the mall's.

### What's declared picks the scheme

**The scheme is drawn only among those that can keep what's declared**, as a style is among those that allow the
stories. A table lists the schemes, each with its parking and its counts, and drops what doesn't fit the lot or what's declared:

| declared | left to draw from |
|---|---|
| 4 buildings | bars, campus |
| 1 building | box, courtyard, a strip mall without pads |
| a courtyard depth of 20 m | courtyard |
| coverage 50% | those that can cover half this lot and still park its cars |
| a spacing of 30 m | all: it says how far apart, not that there are several |

If only a scheme unusual in the zone can keep it (a campus of shops and flats, in MCR), that one is used: the zone's weights are
its default, not a limit. If none can, the value gives way, and the toast says on how many lots.

### Coverage and floor area ratio

As on other lots: undeclared, they're what comes out. Declared, they narrow the rest, in this order:

1. the scheme, its parking and its count, by the table;
2. the spacing (usually about the buildings' height);
3. the depth, then the width, within the coverage and with room for the cars;
4. the height and stories, within the floor area ratio;
5. the parking spaces, from the real floor area.

A range works the same way: a district at 30–50% keeps its M lots within it.

## The back yard

What stands behind a house shares the back yard, and each needs some depth:

| | depth it needs |
|---|---|
| a garden by the house | 4 m |
| a garden at the back | its size + 3 m |
| a detached garage | 6.5 m, and a 1 m gap behind the house |
| parking behind | its area ÷ the yard's width |

**What's declared to stand there is room the back yard must have**, before the depth is settled. Then a table offers only
what goes together: a garden, a rear path and parking behind are each drawn among what the others, declared or drawn, still
allow. So a declared garden at the back is no longer lost to a rear path drawn before it, and a declared rear path rules the garden at the back
out openly.

- `layout.garden-size` alone doesn't call for a garden: it says how large one is, if there is one. As with spacing.
- A rear path still needs a street or open land behind the lot to lead to.
- Undeclared, back yards come out as they do now.

## What changes in a city where nothing is declared

M lots will be redrawn. The weights, heights and parking rates stay the same, but campuses will have even gaps and more yard at
the sides, and the draws come in a new order. Other zones should come out as they are, houses included. I'll check both.

M lots cover less than you approved in December (30–60%): the median is 21–36% by scheme, since their cars must fit. That stays, but it
will be one number to declare: coverage on a zone's blocks, or its district.

## Steps

1. The names: count, width, spacing, courtyard depth. Rules and inspector.
2. The table of schemes, and the two sums for a grid.
3. Coverage and floor area ratio on M lots, with their links.
4. The back yard.

**Tests**: both sums and both products hold on every M lot; every row of the tables above; no draw dead-ends; what's stored
rebuilds the same lot; undo is exact. **Measured before and after**, seeds 1 and 4: "Today"'s table, coverage and floor area by scheme,
empty lots, parking cut off, and time. Goal: a declared value holds wherever some scheme can keep it, and is reported where none can.

## Not here

Buildings of different sizes on one lot, L- or T-shaped ones among several, U zones with several towers, and paths between
buildings.

## As built

Seed 1, the measurements of "Today" again:

| declared | lots that could take it | had it | have it |
|---|---|---|---|
| 4 buildings | 1,053 M lots | 97 | 1,040 |
| coverage 40% (within 1.5 points) | 1,051 M lots | 44 | 970 |
| a garden at the back | 2,744 house lots | 1,982 | 2,527 |
| one of 8 × 8 m | 2,765 house lots | 1,381 | 2,014 |

- **What's left can't have it**: lots too shallow for the garden behind the least of buildings, or whose cars wouldn't fit. There it gives
  way, and is counted in the toast.
- **Slanted lots**: buildings keep to what's across all of them only where that's at least 75% of the lot's width there. Elsewhere the
  lot line cuts a corner off: narrowing to fit left 8 more lots empty.
- **Driveways to a campus's parking** run between buildings only where the street reaches them.
- **Behind a house on its own, a rear path is made where it's declared**, never drawn, as before. Declared with a garden at the back,
  the two can't both be had, and one gives way.
- **With nothing declared**: M lots are redrawn, as expected. Of the 24,000 others 3 differ: yards of exactly 4 m, which rounding used to refuse a
  garden. As many lots are empty as before (101 for seed 1, 115 for seed 4).
- A city takes 5–7% longer to generate (seed 1: 22.7 to 24.4 s).
- One lot's parking is cut off from the street in seed 4 (a strip mall's, on an odd-shaped lot), none in seed 1; before, one campus's in seed 4.
