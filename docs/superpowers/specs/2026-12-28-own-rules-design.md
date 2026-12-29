# A piece is made again only if what it's handed changed

Status: agreed (the owner, 2026-12-28), built: all four parts. This is step 5 of `2026-12-28-handed-down-design.md`, in detail.

Sides, crossings, the ground and house numbers are now handed down. So a sub-district or a block can be made from what it's handed and
nothing else. This step makes that the way the city is generated, and one check replaces everything built to make edits quick.

**Cities don't change.** Every step below must give the same city as today for the same seed.

## Where the time goes

Seed 1 at 10 km. A whole city takes 19 s. An edit high up that changes no block at all still takes 4.3 s:

| | whole city | nothing changed |
|---|---|---|
| terrain, districts | 0.2 s | 0.1 s |
| arterials | 0.5 s | 0.5 s |
| sub-districts | 0.1 s | 0.1 s |
| **blocks** (laying the streets) | **3.1 s** | **3.2 s** |
| lots, layout, buildings | 14.8 s | 0.1 s |
| streets, furniture | 0.4 s | 0.3 s |

Blocks are kept, but the streets are all laid again to find out which. About 2.4 s of the 3.1 is cutting up sub-districts, and since crossings
each is cut on its own. Few of the 52 really change:

| edit | sub-districts cut differently | blocks that change, of about 4,270 |
|---|---|---|
| a sub-district's block size | 1, 2, 4 | 96, 461, 1,384 |
| a sub-district's density step | 1, 1, 2 | 97, 197, 974 |
| the level of a flat | 2, 4 | 132, 1,094 |
| a district's type | 41, 45 | nearly all |

(Each number is one place the edit was tried. The high counts are in the center, whose sub-districts are the largest.)

## The check

**A piece is made again if what it's handed changed. Otherwise it's kept, with everything in it.**

What it's handed is its shape (outline, sides, crossings, the ground under it) and what's declared on it, above it and inside it. A digest of
that is stored on the piece (`data.handed`). Two kinds of piece have one: **sub-districts and blocks**.

- **Above them**, the site's rules are handed the whole site. They're quick, and run again from the first one an edit touches.
- **Below them**, a lot or a building isn't checked. Its block is made again whole, 3.5 ms on average, and any lot that comes out the same stays the very
  same object, so the view and the selection don't notice.

## Rules by level

A stage is a place to stop and look. It's no longer the unit of work: it lists the rules that run at it, each for one kind of piece.

| stage | rule for | it does |
|---|---|---|
| terrain, districts, arterials, sub-districts | the site | as today |
| blocks | the site | places the crossings on the borders |
| | **a sub-district** | lays its streets and cuts its blocks |
| | the site | joins the streets up, names them, and hands each block its sides and numbers |
| | **a block** | chooses its zone |
| lots | **a block** | cuts its lots, says which are empty, numbers them |
| layout | **a block** | decides on a row, and lays out its lots under it |
| buildings | **a block** | decides its lots' buildings |
| streets, furniture | the site | as today |

A sub-district's or a block's rule gets its piece and a kit, and not the tree:

```ts
interface Rule<Handed> { level: 'subdistrict' | 'block'; names: string[]; make(piece: Handed, kit: Kit): Made }
interface Kit { decide; declared; setting; stream }   // for this piece; asking for a name not in `names` throws
interface Made { pieces: RegionNode[]; data?: RegionData; report: Report }
```

So a rule can't use something it wasn't handed: the tree isn't there, and an undeclared name throws. That's what makes the digest safe. Today
`madeFrom` has to list by hand everything the later stages happen to read.

Changing a zone now starts at the block, because choosing it is the block's rule. Nothing special is needed.

**Addresses** are the one thing in a block that can change without the rest. A street's numbers may move when a block far along it does. They
have a digest of their own, and a block where only that differs has its lots numbered again.

## What each piece reports

Each sub-district and block keeps what it has to say (`data.report`): its counts for the stats, and how each of a user's values did on it, held or gave way. The city's totals are
the sum, over pieces kept and made alike.

Today a partial run can't know the totals. So the stats stay those of the last whole run, and a value set on a district isn't judged when only some of
it was made again. **You'd notice one thing:** the message that a value didn't hold, or held nowhere and was removed, would be right after every edit.

## What crosses to the worker

- **An edit on a block or inside one:** that block and the way down to it, as now. A declaration only reaches what's at or below it.
- **Anything else:** the tree down to the blocks, without what's in them (0.1 s to copy).

This decides what's *sent*, never what's *right*: sending more gives the same city, later.

I looked at having the worker remember the city, so only the edit is sent. It holds every city twice, and the copy is lost whenever a long
run is stopped. Not worth it for 0.1 s.

## What goes

`Stage.local`, `Stage.settles`, `localTo`, `reach`, `graft`, `keep.ts`'s separate digests, restoring and mending, and the branches for each in `generate.ts`. An edit has one
path instead of four.

`Stage.overlay` goes too, in the last part. *Built, and simpler than planned:* streets and furniture are ordinary rules for the site and needn't say what they read. A site's rule never reads what's in the
blocks, so the order of the stages tells what runs: an edit to a street runs only the stages from there on, which have no rules for a block, and an edit in a block runs no rule for the site.

## What it should give

| edit, seed 1 | today | expected |
|---|---|---|
| a block's zone, a lot, a building | about 0.2 s | no slower |
| a sub-district's density or block size, outside the center | about 4 s | about 1.5 s |
| the same in the center, where 1,000 or more blocks change | 7–9 s | 4–6 s |
| the level of a flat, where no road moves | 4–5 s | about 2 s |
| a district's type | up to a whole city | the same |

These are estimates, from the timings above.

A district's type stays slow because the arterials' choices draw from one random stream in turn, so one changing moves the rest. Giving each its own stream
would fix it, but changes every city. It's better done on its own, afterwards.

## How it's checked

- **The same city.** Seeds 1–3, compared with main, piece by piece.
- **Any edit against making it all again.** One test takes decisions from the catalog, declares each on a piece that can hold it, and compares with a whole run: the
  tree, the totals and the messages. Then it undoes the edit and compares with the start. It covers a new decision as soon as that's in the catalog.
- **Nothing extra.** What's kept is the very same object, and an edit that changes nothing makes nothing.
- **Timings** for the edits in the table, at each step. A block's zone may not get slower.

## Building it

Each part is merged on its own.

1. **The test of any edit**, against today's code, so it guards everything after it. Anything it finds is fixed first.
   **Built**: `pipeline/anyEdit.ts`, 4 test files of about 25 edits. It found one thing wrong: a value that held nowhere was removed, but what it had moved on
   the way (a height stretched for its stories) stayed. What it reached is now made once more without it. It doesn't yet check the messages about values
   declared *before* the edit, which a partial run can't judge: that's for part 2.
2. **The block's rule**: zone, lots, layout and buildings, with reports. `local`, `within.ts` and `keep.ts` go.
   **Built**: `Stage.block`, `pipeline/blocks.ts`, `run.ts`, `reports.ts` and `edit.ts`. Seeds 1–3 are the same cities. A block's zone takes 0.03 s.
   Two things differ from the design. A rule still lists what it `settles`, as that's how a change to a zone is known to start at the block and not at the streets.
   And a name a rule doesn't list isn't refused: it reads as undeclared, since the way down holds only the names listed.
3. **The sub-district's rule**, handed its sides, its crossings and the ground's slope, and kept when they're the same.
   **Built**: `blocks/subdistrict.ts`. Seeds 2 and 3 are the same cities. In seed 1 three blocks differ: a street there had ended on a neighbor's street, not on its own road.
   A block no longer counts as different when only its streets' names changed. Seed 1, whole edits: block size on one sub-district 2.0–2.9 s (6.5–9.0 before), a step 2.6 s (6.9),
   a flat's level 2.1 s where no road moves (4.8). A district's type is no faster, as expected.
4. **Streets' answers on their pieces**: lanes, sections, junctions and furniture move off the site and onto the street pieces, and a junction is no longer found by its
   position. `overlay` goes.

Step 6, the view redrawing only what changed, comes after. Until then an edit higher up still redraws the whole view, on top of the times above.
