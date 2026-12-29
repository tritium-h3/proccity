# How much is built on a lot: coverage, floor area and parking

The second group of the reconciling list (`2026-12-28-reconciling-design.md`, "What else"): items 3 (coverage and floor
area) and 4 (parking and floor area).

**Status: for the owner to review.**

## Today

Seeds 1 and 4, medians, first number seed 1:

| zone | share of the lot covered | floor area ÷ lot area | what parking assumes | lots with a parking area | floor per space |
|---|---|---|---|---|---|
| LR | 14%, 15% | 0.21, 0.23 | – | none (drives) | – |
| LC | 22%, 15% | 0.22, 0.15 | 0.40, 0.26 | 100%, 100% | 22, 19 m² |
| HC | 32%, 31% | 0.61, 0.61 | 0.97, 0.95 | 4%, 3% | 35, 48 m² |
| HCO | 50%, 49% | 1.08, 1.03 | 1.52, 1.48 | 3%, 3% | 37, 39 m² |
| MC | 29%, 28% | 0.32, 0.30 | 0.58, 0.54 | 88%, 81% | 16, 15 m² |
| MR | 35%, 36% | 1.53, 1.54 | 1.42, 1.44 | 43%, 41% | 179, 149 m² |
| UCO | 27%, 23% | 5.4, 5.5 | 6.0, 6.0 | none | – |

- **Parking is sized for floors that aren't there.** The layout guesses a story every 3.5 m of height, since the real stories are
  decided later, by the building. For shops the guess is nearly double, so an MC lot paves a space for every 15 m² of shop.
- **Apartments get about half a space each** where they have parking at all, and over half of the MR lots have none.
- **Parking that doesn't fit is cut short, silently.**
- **None of the three amounts can be declared.** "At most 40% covered" or "a floor area of twice the lot" is how zoning is
  really written, and neither can be said.

## The amounts

| decision | what it is |
|---|---|
| `layout.coverage` (new) | the share of the lot under a roof, garages included |
| `layout.floor-ratio` (new) | the main buildings' floor area, all stories, ÷ the lot's area |
| `layout.spaces` (new) | how many cars park on the lot, outside a drive or garage |

    coverage × lot area    = building width × building depth (less an L's or T's notches, plus a detached garage)
    floor ratio × lot area = that footprint (no garage) × stories
    spaces × 28 m²         = the parking area, with its aisles

They're decisions like any other, on a lot or anything above it. A district may declare a range (coverage 0–40%), and
its lots stay within it.

## The stories are settled with the lot

Parking and the building must agree on how many stories there are, and both are pieces of the lot. So by the grammar's own
principle (a decision is made at the lowest level whose pieces must agree on it) **the story counts are made by the layout**:
`stack.shop-stories`, `.office-stories` and `.home-stories`, right after the height, by the same sum as now. Each building is
handed its counts. Its story heights, parapet and airspace stay its own.

Nothing about what may be declared changes: the counts are already held on the lot or above. Houses keep theirs
(`body.stories`) in the building, with their style, because a house's parking is its drive and doesn't depend on its floors.
A strip mall's pads are lower than the mall, so each has counts of its own.

## Coverage and floor ratio

**Undeclared, neither is drawn: they're what comes out.** They're recorded as what's left, as a back yard is, and the
inspector shows them. So the defaults stay as they are, and a city changes only where the parking does.

**Declared, they narrow the others**, before anything is drawn:

- coverage narrows the building's depth to what some width can go with, then the width to what's left;
- floor ratio narrows the stories to those the footprint can go with, and the footprint to those whole stories can reach;
- a ratio that's one number is met by the width, since stories come whole.

Examples, on a lot of 30 × 40 m (1,200 m²):

| declared | what happens |
|---|---|
| coverage 25% | 300 m²: say 20 m wide and 15 m deep; the yards take the rest |
| coverage 25%, depth 12 m | the width is 25 m |
| floor ratio 1, coverage 25% | 4 stories |
| floor ratio 1, 3 stories | a 400 m² footprint |
| floor ratio at most 0.5, by the district | 1 story up to 600 m², 2 up to 300 m² |
| floor ratio 1, coverage 25%, 3 stories | can't all hold: the most distant user's gives way, as everywhere |

They join the footprint's **links**, so Override and "held to…" work without anything new.

## Parking

**The usual number of spaces follows from the real floor area:**

| a space for every | shops | offices | homes |
|---|---|---|---|
| L and M zones | 25 m² | 35 m² | 90 m² (about one home) |
| H zones | 50 m² | 70 m² | 180 m² |
| U zones | none: underground, or none at all | | |

It's a usual value, drawn from 80–120% of that.

**When it doesn't fit**, the density decides:

- **L and M zones: the building gives way.** It's drawn only as large as the lot can park, as places with parking requirements
  are really built. The depth and stories offered are those whose parking fits in some yard.
- **H zones: the parking gives way.** The lot has as many spaces as fit, and people park on the street.

**Declared spaces are always met**, in any zone: the yard they're in is made large enough, and the building takes what's left. 0 spaces
means no parking area, so it goes with `layout.parking: none`.

**Fewer apartment lots without parking**: MR and MCR draw `none` about one time in ten. Now it's one in four for MR and one in two for MCR, and more
lots end up without, because nothing else fits them.

A parking area is still a rectangle reaching the street, as now. Its size comes from the spaces: rounding up to a row, not
stopping at the edge of a yard.

## M lots

They get the real stories and the spaces. Their coverage and floor ratio are shown but can't be declared yet: how several
buildings share a lot is the next group (item 5), and it settles both properly.

## Order of settling, on a lot

1. front, zone, party walls
2. parking, garage and drive, among those that work with everything declared
3. the depth sum, then the width, within the coverage, floor ratio and parking they must leave room for
4. the plan, height and stories
5. the spaces, which size the parking in its yard
6. fences, garden, paths

The parking's yard is settled in 3, before the stories in 4. So 3 leaves room for the least the building could need (one
story, or what's declared), and 4 offers only stories whose spaces fit there. No draw leads to a dead end.

## Steps

1. Story counts made by the layout and handed to each building, with the same results as now.
2. Spaces, from the real floor area, and what gives way by density.
3. Coverage and floor ratio, recorded and declared.
4. The inspector: the three amounts on the lot, and their links.

**Tests**: each product holds on every lot, to a rounding; every example above; no draw dead-ends; declared spaces are always
there and reach the street; what's stored rebuilds the same lot; undo is exact. **Measured before and after**, seeds 1 and 4: the table under
"Today", empty lots, rows given up, parking cut off (`scripts/parking-check.ts`), and time.

## Not here

Parking structures and underground parking, spaces on the street, and M lots' coverage. The usual coverage of each zone
stays as it is: once it's a decision, a town core that should be denser is one number to change.
