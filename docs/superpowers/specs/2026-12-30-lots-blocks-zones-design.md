# Lots, blocks and zones

Items 8–10 of the reconciling list (`2026-12-28-reconciling-design.md`, "What else"), and the owner's rule (2026-12-30): shops and offices only
where a collector or arterial faces the block.

**Status: built**, with these changes from what's below.

- The owner: **HC, MC and MO lots face only collectors and arterials**, never local streets (a mall or a grocery doesn't belong in a residential
  neighborhood, except at its border on a larger street). So the one change to the notes' table is that HC may face arterials too. HC's empty
  middles came from blocks with their larger road along a short end (about 40% open ground, against 1%), so HC needs it along a quarter of the block. There are fewer of
  them, as the owner prefers: 21% of town core blocks became 13% (seed 1), 14% became 8% (seed 4).
- The owner: **fewer shops and offices in residential settings, but not too far**. The 1.5 weight is only for town cores, town business and
  financial districts, and never for HC. Suburban blocks without homes: 25% before, about 20% now; rural 37%, now 30–38% (few blocks).
- A block's zone is steered by trying: a usual lot of each zone, and its building, are derived with what's declared. No table. A zone that can keep it stays.
- A count that can't be had exactly on a block isn't kept there (the user is told the nearest), like any value that holds nowhere. Declared above, blocks
  that can't take the nearest.
- A declared frontage is aimed at, not a minimum: cut again with smaller targets until the lots come out nearest it. A size within a quarter counts as held.
- Lots at 0.6 come out 1.7 times what was asked in H zones (1.9 before), and about right elsewhere; at 1.5 and 2, about right everywhere.
- A quiet block's draw is among fewer zones, so some whose zone was still allowed changed too.
- Found on the way: a row's coverage was worked out too low where its street bends (42% for a declared 35%). It's measured on the lot itself now.
- Time: a 6 km city takes about as long as before (12 s, 11 before) with nothing declared; 23 s with a lot count declared for all of it, 19 s with a frontage.

What follows is the design as proposed. Measured on seeds 1–6 at 10 km (20,741 blocks) unless it says otherwise.

## 1. Roads direct a block's zone

The tree already works for this. Streets are laid first, each block is handed what every side of it faces (`data.sides`), and only then
does it draw its zone. Nothing new has to be handed down.

### Today

One table (`FACES`, from the zoning notes) says which roads a zone's **lots** may face, and a block may have a zone if it touches
one of those roads. So HC, MC, MO and MCR already need a larger road. LC, LO, HO, HCO, UO and UCO don't: they may face local roads.

About a third of blocks have only local roads round them (26–39% by district type). What's on those:

| district | on blocks with only local roads |
|---|---|
| town core | HCR 32%, HCO 31%, LR 13%, HR 12%, HO 11% |
| town business | HO 38%, HCO 28%, HCR 12%, MR 11%, HR 11% |
| low urban | MR 100% |
| urban | MR 28%, UCR 26%, UR 26%, UCO 19% |
| financial | UO 49%, UCO 28%, UCOR 22% |
| suburban | LR 75%, LO 13%, LC 12% |
| rural | LR 74%, LC 16%, LO 8% |

### The rule

**A zone with no homes in it (LC, LO, HC, HO, HCO, MC, MO, UO, UCO) needs a collector or arterial somewhere along the block.** A quiet
block of local streets always has homes: alone, or over shops and offices (HCR, UCR, UCOR). Every district type has such a zone, so
no block is left without one.

- *Somewhere* is at least half of one of the zone's lots along the road, as for a lot's front. Touching at a corner isn't enough (only 29 blocks
  have under 15 m of one).
- It's what's **usual**, not what's possible: the generator never draws it, but you may still declare HO on a quiet block.
- MCR keeps its need for a collector, from the notes.

### What a block needs, and what its lots may face

These become two tables. The rule is about the block, so once a block has its larger road, its shops may face the local streets round
it too. Today HC lots may face only collectors, and the rest of the block is wasted:

| HC blocks | lots a block | open ground |
|---|---|---|
| lots face collectors only (now) | 4 | 21–24% |
| lots face local streets too | 10–11 | 0% |

So HC, MC, MO and MCR lots may also face local streets. They still front the larger road where they touch it (lots prefer the largest). Homes still never face an
arterial. **This changes the zoning notes' table**, which would be updated to match.

### How much of each use

With shops and offices gone from a third of the blocks, there would be fewer of them. To keep about the mix there is now, zones without homes weigh
1.5 times as much on blocks that do have a larger road:

| | now | the rule alone | with the weight |
|---|---|---|---|
| suburban: shops and offices | 25% | 18% | 24% |
| rural: shops and offices | 37% | 30% | 37% |
| town core: no homes | 55% | 40% | 46% |
| town business: no homes | 74% | 56% | 61% |
| financial: no homes | 78% | 53% | 57% |

They also end up along the larger roads, as commercial streets do. The dense districts do become more residential on their quiet streets.
Financial blocks there become UCOR (shops, offices and homes), so every financial block still has offices.

## 2. What's declared on a block steers its zone

Today the zone is drawn first and what's declared must live with it. Declare campuses for a city and it has the same 6 M blocks as before;
declare party walls and 1,256 lots can't have them (seed 1, 6 km), because their zone never does.

**The block's zone is drawn only among those that can keep what's declared on the block**: party walls leave the H zones, a campus the
M zones, two office stories those with offices, 40 m of height those that build that high. A table says what each zone can hold, made
from the ranges the lots already use, so there's no second copy of them. Where none can, the zone is drawn as usual, and the value gives way
and is reported.

**Only what's declared on the block itself**, not above it. This differs from the list, which said "or above". Two office stories declared
for a district may just mean "where there are offices", and would turn every block of it into offices. To direct a whole district's zones, declare
`block.zone` on it, as one zone or several. What's declared on one lot or building doesn't steer its block.

## 3. Lots along a block

Only one number can be declared about a block's lots, `block.lot-size`, a multiplier. Added:

| decision | what it is |
|---|---|
| `block.lot-frontage` | how wide a lot is along its road, m |
| `block.lot-depth` | how deep a row of lots is, m |
| `block.lot-count` | how many lots the block has |

They're one sum: count = rows × the road's length ÷ frontage. Undeclared, frontage and depth are the zone's, times the lot size, and the count is what comes
out, as now.

- **A frontage or depth declared** replaces the zone's. Blocks aren't rectangles, so lots come within about a fifth of it, wider rather than narrower,
  and a lot is still at most 2.5 times as deep as it's wide.
- **A count declared** is reached by trying frontages and depths, the usual ones first, until the cut comes out right. With today's
  cutting, 80% of the counts I asked for (from half to one and a half times what a block has) can be had, and 96% within one. Where it can't be
  exact it's the nearest, and reported. A cut takes under 1 ms.
- Any two leave the third as what's left. If all three can't hold, the most distant gives way, as anywhere.

## 4. Block size and lot size

Two tables, blocks by density step and lots by zone, agree well at their defaults: blocks are 1.5–2.2 lots deep (two rows), and the big-lot zones about one.
They part when a lot size is declared, since the blocks don't follow:

| `block.lot-size` | H lots come out, against what was asked |
|---|---|
| 1 (default) | 1.08 times |
| 0.6 | **1.9 times**: a block too deep for two rows stretches them, and deeper lots must be wider |
| 2 | 0.96, but in one row rather than two |

**A sub-district's blocks follow the lots declared for it.** Where a lot size, depth or frontage is declared on the sub-district or above, and its block depth or
length isn't, block depth scales with the lots' depth and block length with their frontage. So blocks keep their two rows and about as many lots.
Declared on one block, lots change and its streets don't.

At the defaults nothing moves: the two tables stay as they are.

## What changes in a city where nothing is declared

- **Streets and blocks: nothing.** Every cut is the same.
- **Zones**: 13% of blocks have a zone the rule no longer draws and get another. The weight changes some more.
- **HC blocks** get about 10 lots rather than 4, and no open ground in their middle.
- Every other block keeps its zone, lots and buildings exactly.

## Steps

1. Zones by road: the two tables, the weight, the notes.
2. A block's zone steered by what's declared on it.
3. Lot frontage, depth and count.
4. Blocks following their lots.

**Tests**: no zone without homes on a quiet block; a declared one still holds there; every district type has a zone for every block that faces a
road its homes may face; each declared value holds where some zone or cut can hold it; a block whose zone stays is identical; streets are identical with nothing declared; undo is exact.
**Measured before and after**, seeds 1 and 4: the tables above, empty lots, rows given up, what gave up at a boundary, and time.

## Not here

Corner shops on residential blocks (zones are a block's), shopping streets that carry one zone along several blocks, and different zones on two sides of one block.
