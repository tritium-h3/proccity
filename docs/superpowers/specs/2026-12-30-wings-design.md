# Wings: houses on L and T plans

**Status: proposed, for the owner to review.** The tree and the join were worked out with the owner (2026-12-30).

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
  │ ├ story, story
  │ ├ join        under the eaves, one for each wing that meets it
  │ │ └ story, story
  │ └ roof
  │   └ join      where a wing with as many stories runs into it
  └ wing          its own stories
    ├ story, story
    └ roof
```

- **A decision is made at the lowest level whose pieces must agree on it.** Wings agree on story height, overhang, colors, and the roof's form and pitch, so the house and
  its body decide those. How many stories a wing has is its own.
- **Every house has wings.** A rectangular one has a single wing, so there's one kind of house.
- **The main wing is the one whose roof runs straight through: the widest across its ridge.** In an L the body cuts the outline whichever way does that. In a T with a wide stem, the stem
  runs front to back as the main wing, with a smaller wing on each side. So `roof.ridge` follows from the plan here: there's one candidate.

## Where wings meet

**The seam is the main wing's eaves line.** The smaller wing stops there, with its walls and its roof. Past it, the space is the main wing's, and its `join` carries the smaller wing's lines on.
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

**With as many stories**, the main roof has a join of its own. Both roofs start at the same height and rise at the same pitch, so they stay level with each other along a 45° line from each corner. The
join fills the triangle between those lines. The rest of the main roof is cut round it. This holds for all three forms: a hip's and a mansard's height also depends only on the distance from the
eaves. In an L with hips, the two outer slopes lie in one plane, so the corner comes out as a proper hipped corner by itself.

**With fewer stories**, the wing's roof never reaches the main one: it stops at the main wall, under the eaves. The main wall has no windows where the wing stands against it.

**Under the eaves** (the owner: each story needs its join too). A wing's walls stand in from its outline by its eaves, so between the seam and the main wing's walls there's a gap as deep as
the eaves (up to about a meter), on every story. Today that ring round the walls is empty. The part of it as wide as the smaller wing becomes a `join`, from the foundation up to the main eaves:

```
 seen from the side            with as many stories      with a lower wing

                               main roof                 main roof
 main eaves                  ───────┬─────             ───────┬─────
                              wall  │story│ wing        wall  │     │
                                    ├─────┤                   │roof │ wing's roof
                                    │story│ wing              ├─────┤
                                    │     │                   │story│ wing
                                    └─────┘                   └─────┘
                                     join                      join
```

- **It divides as the smaller wing does**: into the wing's stories, and over a lower wing the end of its roof, up against the main wall. Its floors line up, since the body decides the story height.
- Each of its stories is two short walls, left and right, in line with the wing's. It's open to the wing at one end and to the main wing at the other, and the walls behind it there aren't seen.
  They have no windows: there's no room.
- **The join goes beside the main wing's stories, not inside them**, because a lower wing's roof there doesn't stop at the main wing's floors.
- The foundation carries on under it in the same way.

**Walls that reach the seam** (the owner asked whether a story's walls reach the edge of its box: they don't). A wall's face stands 6 cm inside its box, the room its frames, trim and doors stick out into. And where two
parts meet, the end of a side wall is mitered back as at an outside corner. So on L- and T-shaped apartment buildings, today, a 12 cm slit runs up every story where the parts meet: the main
wall's face is at 7.94 m, the boxes meet at 8.00, and the wing's walls start at 8.06. Two rules, for every building of several parts:

- **A side against another part has no wall and takes no corner.** The walls beside it run square to the edge of the box.
- **Where another part stands against a wall, that stretch of the wall comes out to the edge of the box**, between the other part's wall faces. Nothing is attached to it there, so it needs no room for trim.

So from the main wall outward, everything touches: the main wall's stretch at the edge of its story's box, the join's walls from one edge of its box to the other, and the wing's walls from the seam.

A join decides nothing. It's named for what it is ("where the front wing meets the house"), since clicking the roof there selects it.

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

1. Walls that reach the seam. This closes the slit in the apartment buildings.
2. Every house through `wing`, with one wing. **Rectangular houses come out as they are now.**
3. Eaves, foundations and steps for several wings, the join under the eaves with its stories, and the join in the roof, under gables.
4. Hips and mansards.
5. Lower wings: `wing.stories`, the floor area, the far boxes, the names.

**Tests**

- At every seam, the two profiles are the same, whatever the pitch, overhang, widths and form.
- On every story, a wing's walls run unbroken from its own corner to the main wing's wall, foundation included: measured on the drawn faces, with no gap at any seam. Apartment buildings too.
- Each wing and join stays inside its own space, and together they fill the house's. Its surfaces are closed.
- From above, no ray falls through a roof, and every point of an equal-story roof is the higher of the two wings' roofs on their own.
- Every L and T house in a city is built, or gives a reason that isn't its plan. The "waits for wings" kind goes from the log.
- Any edit gives what making the whole city again gives, and undo is exact.

## Not here

Wings with a different pitch or overhang, wings higher than the main one, more than one crossing on a side, dormers, and porches. Apartments and shops keep each story across all their
parts, since they have flat roofs and one height.
