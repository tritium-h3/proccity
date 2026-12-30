# Terrain: a kind is a grade

2026-12-30. Built. Changes how high the land lies (`2026-11-21-terrain-v2-design.md`, elevations) and what "flat", "slope"
and "hills" mean. The owner: flats don't feel flat, some are steeper than the slopes, and the names feel arbitrary.

## What was wrong

Kinds were picked first and heights came from elsewhere: a smooth random field, with flats pinned to levels of their own.
Nothing tied the two together. Over 12 cities of 10 km:

| | before | now |
|---|---|---|
| flat land over 3% | 13% | 0% |
| flat regions rising more than 30 m | 29 of 71 | 2 of 65, over kilometers |
| slope land over 10% | 38% | a few edges (0.02% of all land is past its kind's limit) |
| mean grade: flat, slope, hills | not kept to | 0.35%, 5%, 14% |

The river was most of it: it fell by a third of the relief, and river flats fell with it.

## The rule

**A region's kind is a range of grades**: flat up to 2%, slope 3–10%, hills 10–30%. Each region has one grade,
`region.grade`, usually 0.2–0.5% for a flat, 4–9% for a slope, and 12–30% for hills by Hilliness.

**Heights follow from it.** Water is where the land starts: the sea at 0, the river falling 0.2% to it. A point's height is
the least climb to it from any water, crossing each cell at its region's grade. Ponds are level, so the land climbs on from
their shores. No two flats meet at a step, because a climb is continuous.

**Land that can't be as steep as its kind becomes the kind it is.** A slope hemmed in between two flats has nowhere to climb to. The
kinds are looked at again and the land climbed again until none change (six times at most). There's leeway at each limit, so
a near miss keeps its name.

**Relief is the highest the land may climb**, no longer how high it is. Where a climb would pass it, grades ease towards their kind's
least first.

**A user's values come last**, on the land as it would be without them: a region's grade, or a flat's level. Their land keeps its kind,
land beside a raised flat falls away from it, and only what that makes impossible changes. All the pieces a region was cut into share both.

## What else changed

- Slopes and hills are likelier the farther from water; flats nearer to it. With gentle grades, a slope at the water's edge gains
  little height, and a flat behind it none.
- Cities are lower. The highest points of six cities went from 97–569 m to 77–302 m.
- Arterials over the maximum grade: 158 km over 80 cities became 14 km.

## Left

- Big buildings on slopes stand over falls of 2–4 m, taken up by a plinth. That's to be designed next (terraces, or stepped
  foundations).
