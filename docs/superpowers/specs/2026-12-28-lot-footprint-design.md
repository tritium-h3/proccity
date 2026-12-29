# A lot's footprint: width, depth and rows

The first group of the reconciling list (`2026-12-28-reconciling-design.md`, "What else"): where a building stands on
its lot, and how large it is. It covers items 1 (width), 2 (depth) and 7 (rows), and the part of the inspector every
later item needs.

**Status: built (2026-12-29).** What differs from the design is under "As built".

## Today

- **Setback and side yard aren't what they say.** Each is a minimum. `layout.placement` then moves the building back by a
  share of the depth to spare, and width to spare widens a yard. Seed 1, medians:

  | zone | `layout.setback` | the building really stands back | back yard |
  |---|---|---|---|
  | LR | 6.0 m | 14.9 m | 17.4 m |
  | LC | 15.0 m | 17.0 m | 17.3 m |
  | HR | 2.0 m | 2.8 m | 10.5 m |
  | UCO | 3.0 m | 12.8 m | 20.1 m |

- **Two of the amounts can't be declared at all**: the building's width and the back yard. Both side yards share one value.
- **The order is fixed**: parking, side yard, depth, setback, plan, garage. A declared one doesn't inform those before it.
- **Rows guess.** A row draws a depth and setback without looking at its lots, and tries again when one refuses: in seed 1,
  304 retries for 1,181 rows, and 40 rows given up.

## The two sums

    lot width = left yard + building width + right yard
    lot depth = setback + building depth + back yard

| decision | what it is |
|---|---|
| `layout.setback` | from the street line to the building's front |
| `layout.building-depth` | as now |
| `layout.back-yard` (new) | from the building's back to the back of the lot |
| `layout.left-yard`, `layout.right-yard` (new) | from the lot line to the building, seen from the street |
| `layout.building-width` (new) | the building's, with an attached garage |

**Each is the real distance.** A district that wants at least 6 m in front declares the setback as a range, 6–60 m.
`layout.placement` and `layout.side-yard` go: with real distances there's nothing left for them to say.

**Yards hold what stands in them.** Parking in front is in the setback, parking behind in the back yard, and a drive or
side parking in a side yard. So parking isn't another part of the sum. It makes its yard larger:

| | needs |
|---|---|
| a drive | 3.6 m more in its side yard |
| parking beside | 12 m more in its side yard |
| parking in front | a setback of 14 m |
| parking behind | 13 m more in the back yard, and a drive |
| a garage in the house | 3.6 m more building width, with the drive in the setback |
| a detached garage | a back yard of 8.5 m, and a drive |
| a party wall | no yard on that side |
| an L or T plan | a building at least 9 m deep, and 7 m (L) or 9.5 m (T) wide |

This is the table tool: each answer is offered only if the sums still work with everything declared. A declared left yard
of 2 m on a narrow lot leaves the drive on the right. A declared detached garage leaves room behind the house.

## The last one is what's left

Two parts of a sum settle the third. So the rule settles each part in turn, and **the last isn't drawn or stored: it's
what's left**, as airspace is over a building. Unlike airspace it's still a decision, and may be declared:

- nothing declared: the back yard is what's left behind the building;
- a back yard of 10 m: depth is drawn, and the setback is what's left;
- a back yard and a setback: the building's depth is what's left;
- a back yard of 5–15 m: the depth and setback drawn are ones that leave it.

The inspector shows it with its value, marked as what's left. If all three are declared as answers that don't add up to
this lot, the most distant user's gives way, as everywhere.

There's no filler, since a lot's ground is all somebody's yard. A usual width (at most 20 m for a house) isn't a limit:
with both side yards declared 2 m, the house is as wide as that makes it.

**On a lot that isn't a rectangle**, the width is the lot's across the building, from its front to its back, wherever it stands. So
the depth is settled first, and a building with depth to spare stands where the lot is comfortably wide. (It was measured at the
street, along the one piece of road the lot faces: a lot on a curve, 95 m wide, had 10 m to build across.) All the pieces of road
along the front are one street, and a door or a drive comes straight out to it, which limits the yards where the front is narrow. A
row's building is as wide as its lot, line to line. The depth is still the lot's greatest.

## Defaults

The city should look as it does now. Usual values are worked out from today's: a setback's from the zone's range plus its
share of the depth to spare, the building's width up to the zone's usual, and what's over widens the yard away from the
drive. Lots change in detail, since they draw in another order.

## Rows

A row is the same depth sum, over all the lots of a block at once. The block reads how deep its lots are before it
draws, so the depth and setback it draws fit the shallowest one that can be built on. Its party walls make the side yards 0,
and its lots are as wide as they are.

The retries at shallower depths go. One fallback stays, for what the sum can't see (a lot too skewed for a row): no row.
A declared row is still given up only on the lots that can't take it.

A lot of a row may still go its own way: a user's setback on it overrides the row's there, through Override.

## M lots

Bars, courtyards and campuses have their own sums inside, which are item 5. For now their yards and setback take the new names
and meanings round the outside, and nothing within changes.

## The inspector

What was built by hand for stories works for anything a rule links:

- a rule lists its **links**: which decisions settle each other (the depth's three, the width's three, each with parking,
  garage and plan);
- a decision's options are what the others leave, from laying the lot out again;
- **held to…** names the linked decisions declared above that hold it back;
- **Override** offers what's possible without them, and then what it goes over is noted.

## The tool

`levels/sum.ts`: given a total and its parts, each with what's possible and what's usual, it gives one part's candidates:
what the others can still go with, usual where theirs are usual too, else the nearest. The story counts keep their own
code, because a count times a height isn't a plain sum.

## Steps

1. The sum tool, tested on made-up rules.
2. Lots outside the M zones: width, depth, and the table.
3. M lots' outer yards.
4. Rows.
5. The inspector's links, with stories moved onto them.

Fingerprints for lots are recorded again on purpose. **Tests**: each sum adds up exactly on every lot; no draw
dead-ends; every row of the table, and each example under "The last one is what's left"; what's stored rebuilds the same lot; undo is
exact. **Measured on seed 1, before and after**: empty lots (188 now), rows given up (40) and retried (304), the medians
above, parking cut off (`scripts/parking-check.ts`), and time (5.0 s).

## As built

- **Rows fit their lots before they draw**, and pick their look after: a house style only where every building of the row can take
  it, else flat roofs. No row now hands down a style its buildings can't have.
- **A garage behind the house** reads how deep the lot is on its own side, so it never stands in a clipped corner.
- **On an M lot** `layout.building-width` is that of everything built, together. With a setback and a back yard both declared, one
  building takes all that's between them, so bars and campuses aren't offered. A strip mall's setback is the mall's own, behind its pads.
- **The inspector** names what holds a value back, and offers Override, only where that would open something up. Stories keep
  their own code for the same thing.

Seed 1, before and after: empty lots 193 and 81; rows given up 43 and 21 (no retries any more, 328 before); laying out 4.8 s and
about 6 s; coverage and street distances within a few percent by zone, houses standing about 2 m nearer the street.

## Not here

Coverage and floor area (item 3), how much parking (item 4), and gardens and rear paths (item 6), which go on taking the
back yard they find.
