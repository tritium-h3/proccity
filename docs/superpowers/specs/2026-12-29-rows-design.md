# A row and its lots

Item 7 of the reconciling list (`2026-12-28-reconciling-design.md`, "What else").

**Status: built (2026-12-29).** What was measured is under "As built".

## Today

Most of item 7 was built with the lot's footprint (`2026-12-28-lot-footprint-design.md`): a row reads how deep its lots are and
fits its setback, building depth and height to the shallowest before it draws. A setback or height declared for the whole city
holds on rows. Declared values that depend on **each lot's own depth** don't (seed 1, 6 km: 1,315 rows with 10,116 lots
when nothing is declared):

| declared for the city | rows left | what happens |
|---|---|---|
| back yard 8 m | 1,315 | gives way on all but 24 of the 10,116 row lots |
| back yard 6–10 m | 1,315 | gives way on 7,460 |
| coverage 60% | 60 | the other rows are given up |
| coverage 50–70% | 138 | the same |
| floor area ratio 2 | 0 | the same, and the city takes 84 s to generate instead of 11 |
| building depth 14 m (10 km, 1,288 rows) | 1,167 | 149 rows given up for a lot or two that can't take it |

**Why:** a row settles one building depth for all its lots, and the lots aren't equally deep. Within a row, the deepest is
usually 17 m deeper than the shallowest. With the setback and the building's depth both the row's, a lot's back yard and coverage
are whatever is left, so nothing declared about them can hold.

## The general question

What must the pieces of a row agree on? That's what the row should decide, and no more:

| | why | who decides |
|---|---|---|
| party walls | a wall has two sides | the row |
| setback | the fronts line up | the row |
| height | the roofs line up | the row |
| look (`building.row`) | how alike they are | the row |
| **building depth** | nothing: backs needn't line up | **the row if nothing asks otherwise, else each lot** |

## The rule

**A row settles its buildings' depth only when nothing declared depends on each lot's own.** Where a back yard, coverage or floor
area ratio is declared on the block or above it, the row leaves the depth out, and each lot settles its own by the sums it
already has:

- **Back yard**: building depth = the lot's depth − setback − back yard.
- **Coverage**: building depth = coverage × the lot's area ÷ its width.
- **Floor area ratio**: the same, divided by the stories, which the row's height gives to all alike.

A building depth declared as one answer still holds for the whole row, and what's left goes to the back yard, as on any lot. Fronts and
roofs still line up. Backs step in and out, as they do on real streets.

The row still has to leave its lots room. It draws the setback and height among those every lot can work with:

- the setback: no deeper than the shallowest lot can spare with the least building and what's declared behind it;
- the height, where a floor area ratio is declared: with stories that put each lot's building depth between 6 m and what fits.

## Lots that can't take the row

Today a drawn row is given up for the whole block when one lot can't take it, while a declared row leaves out only that lot. **Both
would work the declared way**: the lots that can't take the row are built without it, and the rest keep it. A drawn row is given up
only where fewer than half of its lots could be in it. A lot left out gets its own side yards, so its neighbors show it a blank
party wall, as beside a gap in a real terrace.

## What changes in a city where nothing is declared

Only the blocks that give up their row today (23 of 1,338 at 6 km): most would become rows with a lot or two left out. Every other
lot stays exactly the same.

## Steps

1. The row leaves the depth out where something declared needs it; setback and height leave every lot room.
2. Lots that can't take a drawn row are left out of it.
3. Measure the table above again, seeds 1 and 4, with empty lots and time.

**Tests**: each declared value holds on every lot of a row that could hold it alone; fronts and heights in a row are equal; with nothing
declared, blocks that keep their row are identical to before; undo is exact. **Goal for time**: nothing declared makes a city take more than twice as long.

## Not here

Rows whose heights step on purpose, rows round a corner as one, and party walls on only one side (the ends of a row keep both, as now).

## As built

Seed 1, 6 km. Rows with nothing declared: 1,315 before, 1,336 now.

| declared for the city | rows before | rows now | lots in rows where it gives way, now |
|---|---|---|---|
| back yard 8 m | 1,315 | 1,335 | 232 of 10,326 (before: all but 24) |
| back yard 6–10 m | 1,315 | 1,335 | 37 (before: 7,460) |
| coverage 60% | 60 | 1,335 | 246 |
| coverage 50–70% | 138 | 1,336 | 117 |
| floor area ratio 2 | 0 | 1,304 | 13, and 246 lots left out |
| building depth 14 m (10 km) | 1,167 | 1,315 | 342 of 12,107 |

Seed 4 is alike: 804 rows, all kept with a back yard or coverage declared, 761 with a floor area ratio of 2.

- **With nothing declared**, only blocks that gave up their row changed: at 10 km, 27 of 28 are rows now, with 31 lots left out in all. Every other lot is
  identical.
- **Coverage never held between party walls**: the depth was worked out from the lot's widest point, and the fixed width then missed by a hair. It's
  worked out from the width the building has.
- **Floor area ratio**: the row picks the stories most of its lots can make it with, nearest a building of the usual height and depth, and a height
  that holds them; a row of houses hands down `body.stories`. Its lots pick the number of stories that fills the height they're given.
- **Time**, for a whole city in a real build: 10 s with nothing declared, 17 with a back yard, 19 with a coverage, and 27 with a floor area ratio
  (51 before). The last misses the goal of twice as long: each lot is laid out several times, each trying many numbers of stories.
