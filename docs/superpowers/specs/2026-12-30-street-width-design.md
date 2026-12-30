# A street's width is one sum

Item 13 of the reconciling list (`2026-12-28-reconciling-design.md`). Roofs and windows (11, 12) are deferred (the owner, 2026-12-30).

**Status: proposed, for the owner to review.** Measured on the settling itself, for every road category and district type.

## Today

A road's width is fixed (25, 18 and 12 m), and its parts must fill it: lanes, a median, parking, lawn strips, sidewalks. Each decision is drawn on its
own, then parts are dropped by a list until they fit: parking first, then lawn strips, the median, lane width, lanes. Lots and stories no longer work this
way: there, each decision is drawn among what still fits.

Undeclared, it works well. Only some local streets drop anything: parking gives way to a lawn strip on 49% of them in town cores, and 19% in urban and low urban
districts. Declared values are where it goes wrong:

| declared | what happens |
|---|---|
| a sidewalk width of 3 m | **ignored** on 72% of arterials and collectors and every local street, and nobody is told. It's read only beside a lawn strip |
| the same, on a local street that had a lawn strip | the strip is removed to make room, and then the width is ignored |
| a lawn strip's, a median's or a parking lane's width | can't be declared |
| a value on one stretch that needs narrower lanes | the lanes narrow on that stretch alone, though lanes should never change along a street |

## The rule

**Lanes × their width + median + parking + lawn strips + sidewalks = the road's width.** The same sum as a lot's, on the same tools.

1. **Each part is drawn among what the rest can still go with**, in this order: lanes, lane width, sidewalks, median, lawn strips, parking, then the widths. There's no list of
   what to drop: what's settled last has the least room, so parking is the first to go, then strips, then the median, as now.
2. **What nobody declared last is what's left**, never drawn: the lawn strip where there is one, else the sidewalk.
3. **A declared sidewalk width always counts.** Where it leaves room over, a lawn strip takes it, or parking does. Where nothing can, it gives way and you're told why.
4. **Lanes are settled for the whole street**, with what's declared on every stretch of it, so they never change along it.
5. **Sidewalks are never given up**, and are never under 1.5 m. Only R1 roads go without.

New decisions, each as it is today unless declared:

| decision | today | could be |
|---|---|---|
| `street.planting-width` | what's left, 0.8–4.6 m | 0.8–8 m |
| `street.median-width` | 3 m | 1–8 m |
| `street.parking-width` | 2.1 m on local roads, else 2.2 | 1.8–3 m |

The inspector offers what still fits, and says which value holds another back, as on a lot.

## What changes in a city where nothing is declared

Only sidewalks on those local streets where a lawn strip won over parking. They were pinched to 1.5 m to try to fit the parking, and stayed so after it was dropped. They
become 1.5–2.4 m, as on other streets, with the strip a little narrower. Lanes, parking, strips and medians all stay where they are.

## Steps

1. The sum: the order, the widths, what's left. The list of what to drop goes.
2. Lanes settled once for a street.
3. The three new decisions, and the inspector.

**Tests**: the parts fill the road exactly; every declared value holds or the user is told; sidewalks are never under 1.5 m; lanes are the same along a street whatever is declared on a
stretch; undeclared, only those sidewalks and strips differ; undo is exact.

## Not here

Road widths stay fixed. Bike lanes and bus lanes, turning lanes at junctions, and different parts on a street's two sides.
