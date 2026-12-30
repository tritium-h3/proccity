# Wings: houses on L and T plans

**Status: built (2026-12-30).** The tree and the join were worked out with the owner. How it differs from the plan is at the end.

About 1,700–1,900 houses in a 10 km city have an L or T plan, and none of them is built: they're drawn as plain boxes. A house's roof and eaves assume one shape with four
corners. This also replaces the unbuilt section 4 of `2026-12-06-grammar-refinements-design.md`, where wings' roofs passed through each other.

## What the lots hand down

Measured on seeds 1 and 4 (3,600 houses):

- Every one has exactly **two parts, meeting square**: a bar across the back and a stem towards the street. 59% are Ls and 40% Ts. 17 have a part with five corners.
- The stem is 4.5–10 m wide, the bar 6–9.6 m deep. **In half of them the stem is wider than the bar is deep**, so its roof would be the higher one.

## The tree

```
house             style, overhang
├ base            the foundation, and steps
└ body            stories, story height, colors, windows, ridge, roof form and pitch
  ├ wing (main)
  │ ├ story
  │ │ └ wall
  │ │   ├ window-bay, door-bay, plain-bay
  │ │   └ join      where a wing stands against this wall
  │ ├ story
  │ └ roof
  │   └ join        where a wing with as many stories runs into it
  └ wing            its own stories
    ├ story, story
    └ roof
```

- **A decision is made at the lowest level whose pieces must agree on it.** Wings agree on story height, overhang, colors, and the roof's form and pitch, so the house and
  its body decide those. How many stories a wing has is its own.
- **Every house has wings.** A rectangular one has a single wing, so there's one kind of house.
- **The main wing is the one whose roof runs straight through: the widest across its ridge.** In an L the body cuts the outline whichever way does that. In a T with a wide stem, the stem
  runs front to back as the main wing, with a smaller wing on each side. So `roof.ridge` follows from the plan here: there's one candidate.

## Where wings meet

**The seam is the main wing's eaves line.** The smaller wing stops there, with its walls and its roof. Past it, the space is the main wing's, and its `join`s carry the smaller wing's lines on.
No piece reaches outside its own space, and neither wing looks at the other: the body hands both the same numbers.

```
 seen from above

 ─────────ridge────────    main wing
            ·              the smaller ridge meets the main slope
          ／ ＼
        ／     ＼           valleys
 ─────·─────────·──────    main eaves: the seam
      │ smaller │
      │  wing   │
```

**With as many stories**, the main roof has a join too. Both roofs start at the same height and rise at the same pitch, so they stay level with each other along a 45° line from each corner. The
join fills the triangle between those lines. The rest of the main roof is cut round it. This holds for all three forms: a hip's and a mansard's height also depends only on the distance from the
eaves. In an L with hips, the two outer slopes lie in one plane, so the corner comes out as a proper hipped corner by itself.

**With fewer stories**, the wing's roof never reaches the main one: it stops at the main wall, under the eaves. The main wall has no windows where the wing stands against it.

## The space in front of a wall

A wall doesn't reach the edge of its box, and shouldn't: window frames and trim stick out from it now, and lintels, corbels and balconies will (the owner). Today that space is in two places. Each story keeps a
fixed 6 cm (`AIR`), and the ring under a house's eaves (up to about a meter) is an empty piece beside the stories, which no story can use.

**It becomes one space, the wall's own.** A story reaches to its wing's outline, and each of its walls stands back from there by a depth it's given: the eaves' and the 6 cm together on a house, 6 cm on an apartment
building, more one day for a balcony. A wall's bays have that space too, so what a bay has sticking out stays in its own box. The walls are drawn just where they are now.

**Where a wing stands against a wall, that stretch of it is a bay too: a `join`** (the owner: each story needs one). It fills the space from the wall's face out to the seam, however deep that is, so nothing has to line up with
a fixed number, and no wall moves:

```
 one story, seen from above

 ══════╤═══════════╤══════   main wall's face
       │   join    │         the space in front of it
 ------┼-----------┼------   the edge of the box: the seam
       ║           ║
       ║   wing    ║
```

- **What a join draws is the wing's outline, seen end on, as much of it as falls in that story's height**: its walls below its eaves, its roof above them. So a lower wing's roof may cross the main
  wing's floors: each story's join has its slice.
- **At its own end, the wing has no wall and no space in front.** Its side walls run square to the seam. (Now they're mitered back there, as at an outside corner.)
- The foundation is joined in the same way.

This also closes a slit in today's L- and T-shaped apartment buildings, which was measured: the main wall's face is at 7.94 m, the boxes meet at 8.00, and the other part's walls start at 8.06. Their stories get the same joins.

A join decides nothing. It's named for what it is ("where the front wing meets the house"), since clicking there selects it.

## Stories

| decision | whose | what it is |
|---|---|---|
| `body.stories` | the house, as now | the main wing's stories: what fills the height |
| `wing.stories` | a smaller wing | its stories: as many as the house, or fewer. Never more |

Two names, because they answer different questions: the lot settles a house's height and floor area from `body.stories`, before there are any wings. A drawn `wing.stories` is the same on every smaller wing,
so a T with two side wings is even. A user can set it on the house, for all of them, or on one wing.

- **About 3 in 10** houses with room for it have a lower wing. It's offered only where the wing's ridge stays under the main eaves, else its roof would run over them.
- **Where a floor area is declared**, the lot counts on every floor being whole, so it hands down `wing.stories` equal to the house's.

## Styles

L and T houses choose among the house styles, like any other. Where none stands (too low, too steep a lot, a part with five corners), they take a flat-roofed style, as rectangular houses
do. A `roof.ridge` declared the other way gives way, and the user is told.

## Names and views

- Wings are named by where they are: `front wing › floor 1 › window 2`. A house with one wing has no such step, so names and saved values there stay as they are.
- Far away and in the map, a lower wing's box is as high as it's built.

## Steps

1. The space in front of a wall is the wall's, and joins in walls. **Buildings of one part come out as they are now**, and the apartment buildings' slit closes.
2. Every house through `wing`, with one wing. Rectangular houses come out as they are now.
3. Eaves, foundations and steps for several wings, and the join in the roof, under gables.
4. Hips and mansards.
5. Lower wings: `wing.stories`, the floor area, the far boxes, the names.

**Tests**

- At every seam, the two profiles are the same, whatever the pitch, overhang, widths and form.
- On every story, a wing's walls run unbroken from its own corner to the main wing's wall, foundation included: measured on the drawn faces, with no gap at any seam. Apartment buildings too.
- The same with the space in front of the walls made deeper (1.5 m), as a balcony would need.
- Each wing and join stays inside its own space, and together they fill the house's. Its surfaces are closed.
- From above, no ray falls through a roof, and every point of an equal-story roof is the higher of the two wings' roofs on their own.
- Every L and T house in a city is built, or gives a reason that isn't its plan. The "waits for wings" kind goes from the log.
- Any edit gives what making the whole city again gives, and undo is exact.

## Not here

Wings with a different pitch or overhang, wings higher than the main one, more than one crossing on a side, dormers, porches, and what will use the space in front of walls: balconies, lintels, corbels. Apartments and shops keep each story across all their
parts, since they have flat roofs and one height.

## As built

- **Every join is drawn the same way**, in walls, foundation and roof: the smaller wing's solids are carried on past the seam and cut to the join's own space (`solids.ts`). There's no
  separate geometry for each roof form.
- A roof others run into is divided into its `join`s and `roofing`, the rest of it.
- Where two ridges come within 5 cm of the same height, a small step can show at the ridge cap.
- Stored corners are rounded, so the parts of a plan are squared up again before they're divided, and doors that would fall across a cut move clear of it.
- A house's values for its wings are shown on the house; one set on a wing holds on that wing.
- **Seed 1**: all of about 1,920 L and T houses are built, 10 of them with a flat roof. 27% of those with room for it have a lower wing. Each takes about 4.6 ms and 540 triangles.
  The buildings stage takes about a quarter longer (measured on a 5 km city), and nothing new gives up on seeds 1 and 4.
- A setback drawn before a coverage was declared now stays wherever the lot is still wide enough behind it. It was kept only within what's usual, which L and T houses in the tests brought to light.
