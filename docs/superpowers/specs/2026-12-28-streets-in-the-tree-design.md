# Streets in the tree

Status: agreed (the owner, 2026-12-28), built.

It builds on `2026-12-28-handed-down-design.md`: a piece knows only what the piece above hands it. A street has no piece above it today, so it
can't be handed anything, and everything about streets is found, stored and edited in its own way.

## Where a street belongs

A street has two natural parents: itself as a whole (Cook Street), and the places it runs through (a rural district). A piece has one. In seed 1, 113
of 183 collector streets run through more than one sub-district, so it matters.

**A street belongs, part by part, to the places it runs through. The level above decides what its parts share, and hands it to them.**

The arterials already work this way: gateways are placed on the districts' borders, and each district lays its own part between them. What a district declares
about streets then reaches its parts the ordinary way, down the tree.

- **A street inside a place** is a piece of it.
- **A street along a border** belongs to the piece above, which made the border. It's one piece.
  - Along a **district's** border it can't be: the piece above is the site, whose land the districts already hold, and taking some back would undo the rule that
    a stage only divides what it's given. There the street's land is half in each district, as two pieces. What's set on either holds along the road they share, and
    each of its blocks and junctions is a piece of one half only (the first), so it's set in one place.
- **A street running through several places** has a part in each. The level above plans it: where it crosses each border, and what the parts share.

```
district
├─ arterial (its part)
└─ superblock
   ├─ border street
   ├─ junction, where a border street meets others
   └─ sub-district
      ├─ Cook Street (its part)
      │  ├─ 400 block
      │  │  ├─ roadway
      │  │  ├─ left sidewalk → trees, lights, benches
      │  │  └─ right sidewalk
      │  └─ 500 block …
      ├─ junction → corners, crosswalks
      └─ block → lots
```

Two definitions join `docs/architecture.md`:

- **Crossing**: a point on a border where a street carries on from one piece into the next. The level that made the border places it.
- **Junction**: the piece where streets meet. It belongs with the larger street.

## What holds for the whole street

| | decisions | set on one part |
|---|---|---|
| **shared** | the name, lanes and their width, the median | changes the whole street |
| **the part's own** | sidewalks, planting, parking, trees, lights, power lines, benches, shelters, trash cans, hydrants | changes that part |

A shared decision is made where the street is planned and handed to its parts, as a row's height is made on the block and handed to its lots. So
setting one on a part is setting it there, and the inspector says so ("sets it on all of Cook Street").

The part's own may still be *drawn* for the whole street, so that a boulevard is tree-lined end to end. Which streets are is planned above; a district or a user may
say otherwise for a part.

Lanes and the median may still change along a long arterial or collector, only at a junction with another, as now. That's part of the plan.

## Not showing the seams

The owner's concern (2026-12-28): the city mustn't reveal how it was divided, with every local street changing where it crosses a certain other street.
A border could show in four ways, and each has its rule:

- **Every street changes there.** So whatever is *drawn* for a street that crosses a border is drawn once, by the plan, for all of it: its sidewalks, trees and lights as
  well as its lanes. A part differs only where something is declared for it: by a user, or by a type's rule (no sidewalks in far rural land). Being cut separately is never
  a reason to differ. Where two districts draw differently (a tree's shape), a street through both takes the one most of it runs through.
- **One side of a street has a look the other hasn't.** The owner's example: trees on every street left of Main St. and none on the right, so it's plain Main St. was cut first. This
  would show even where no street crosses. So **a sub-district never draws a look for its streets.** A look is drawn street by street, or by the district, where a change of character is real.
  Main St. itself is one piece, so its own two sides are settled together.
- **Every street stops there.** So crossings must carry on at least as often as today, below.
- **The grid shifts there.** Blocks change size with density, and should. But streets on both sides line up at crossings, and a side with room to
  choose follows the direction of the streets it's handed.

**It's measured**: how often streets change, stop or turn where they meet a border street, against the same where they meet an ordinary collector inside a sub-district. And how much the streets left and right of a border street
differ (the share with trees, lights, sidewalks), against those either side of an ordinary collector. If borders
stand out, they show. That's part of what's compared before crossings replace today's streets.

## Laying them

Today one queue cuts every sub-district at once, and a cut that meets a road carries on into the piece beyond. Instead:

1. **The level that makes a border places the crossings on it**, from the densities on both sides: about as far apart as the sparser side's streets want to be, and
   by the owner's principle, wider the larger the street along the border. Arterials are crossed by collectors only.
2. **It plans the streets through each place**, pairing crossings that face each other, as arterials pair a district's gateways. A pair is one street, with
   one name and the same lanes.
3. **Each sub-district cuts its own streets**, starting from what it was handed. A planned street is laid first, from crossing to crossing, following the
   terrain as cuts do now. The rest is cut as today.

**A crossing is an offer.** If one side can't use it (too steep, or it would leave a sliver), the street ends there in a T, which is an ordinary junction. So no
plan can make a sub-district fail.

Carrying on inside a sub-district stays as it is.

**What it's judged by**, against today:

| where streets meet | seed 1: they carry on | seed 2 |
|---|---|---|
| a border street | 143 of 266 (54%) | 32 of 99 (32%) |
| an arterial | 57 of 208 (27%) | 22 of 145 (15%) |

At least as many should carry on, junctions on arterials should be no closer together, and block sizes should hold. The owner looks at both, side by side, before it
replaces today's.

## Junctions

A junction is found today by looking for roads that end near each other. Now the rule that lays a street knows what it meets, and says so.

A junction on a border street has arms from both sides, which are laid after the border. So each place **reports up** where its streets reach the border,
as refusals already go up, and the piece above settles the junction once both have. The rules for lights, stop signs, crosswalks and corners don't change.

## What's stored

There'd be about 4,900 junctions and 9,000 street blocks in seed 1. As with a building's walls, **they aren't saved**: a street's part keeps its shape and answers, and the
pieces inside are made from those when drawn or picked. A value set on one of them is kept by its path, as now (`block:3/side:left`).

## Driveways

Trees and lights stand clear of driveways, but lots are laid out after the streets. That's still worked out when they're drawn, as now. The other
way round, a street telling each lot where its driveway may go, is possible later.

## What goes

- `onRoute`, `streetGiven` and `byRoute`: a value set on one strip that has to be found on the others. (Left only for what a street's pieces share.)
- `network.ts` finding junctions by position, and `data.sections`, `data.junctions` and `data.furniture` on the site.
- Streets and furniture as `overlay` stages. They stay as stages, passes a person can stop at, over ordinary pieces.
- The departure "A street isn't in the tree".

How streets look doesn't change: the sections, curbs, paint and furniture models are used as they are.

## What it opens up

One rule can decide something for a street **and** for what faces it, since it makes both. A main street could have wide sidewalks, with shops and no driveways along it. Tram lines,
alleys, pedestrian streets and squares become levels like any other. None of it is part of this.

## Building it

1. **Streets, parts and junctions as pieces**, from the streets as they're laid now. Border streets become one piece. The city looks the same.
   - *Built: border streets.* `subdistricts/borders.ts` lays them, one piece in the superblock. Along a **district's** border the land is two districts', each with its own superblocks,
     so there the street stays two halves (above). (Seed 1: 25 of 46.)
   - *Built: what's inside a street.* `streets/pieces.ts`: its blocks, each with its sides, and its junctions, made when they're needed and known by their path (`block:3/side:left`,
     `junction:2`). A junction is a piece of the larger street there, and of that street's roads the one carrying on through. A street block and a junction can hold values of their own, as
     block sides could, and the inspector opens each. (What meets there: step 2.)
2. **Their decisions on them**: shared ones on the plan, the rest on parts, and the inspector over ordinary pieces. The city looks the
   same.
   - *Built.* **A street is one piece in each place it runs through** (`joinStreets`, `streets/declared.ts`): the strips its cuts made there, several for a street carried
     on across others, are joined, and `data.along` lists the roads it's made of. Seed 1 had 3,813 strips of local road; they're now 1,428 pieces. Its blocks and junctions are numbered along
     all of it.
   - *Built.* `isShared` (`stages/values.ts`) names what a street's pieces share: lanes, their width, the median, and which side its power lines are on. Setting one on a piece sets it for the whole
     street, as renaming does. The rest holds on the piece it's set on.
   - Seeds 1 and 2 come out as before: the same sections, junctions, paint and furniture, but for how each tree is jittered.
   - *Built (part 4 of `2026-12-28-own-rules-design.md`).* Each piece keeps its own answers: a street's piece its cross-sections, its junctions and its block sides, a district and a sub-district the
     furniture drawn on them. What's drawn for a whole street is on each of its pieces, since no one piece is the street.
   - *Built, in part otherwise:* what a road meets is told once, when the last street is laid (`data.meets`), by where its ends lie, rather than by each cut as it's made: streets are cut from both
     sides of a border, and only then is every road there. Which junctions there are no longer depends on the cross-sections, which would have moved a user's value to another junction when lanes changed.
     About 1% of junctions came out differently: two close by joined into one, or one parted in two.
3. **Crossings**, each sub-district laying its own streets. This is the one that changes the city, and it's looked at with the owner.
   - *Built, and looked at with the owner.* `blocks/crossings.ts` places them, before any sub-district is divided, on every road with a sub-district on each side: as far apart as the sparser
     side's blocks are deep (or half its collector spacing, over an arterial), every few of them major, a block's length apart. Each has a heading, between the two sides' grids; without
     it both sides met at the crossing and the street still bent there. Each sub-district is then divided **on its own** (`divideAll`, once each), its cuts trying the crossings on its
     outline first, and a cut ending on such a road anywhere else costs. So changing one sub-district moves only those touching it.
   - *Not as planned:* streets aren't paired crossing to crossing through a sub-district first. A cut starts at one crossing and its far end moves to line up with another where one is near, which does it.
   - Measured over seeds 1–6, streets along land that stays open left out:

     | | before | after |
     |---|---|---|
     | carry on across a border street | 777 of 1,577 (49%) | 873 of 1,647 (53%) |
     | carry on across an arterial | 228 of 1,103 (21%) | 272 of 1,008 (27%) |
     | the same, across a collector inside a sub-district | 60% | 63% |
     | blocks filling under 70% of their box | 2,218 of 20,563 | 1,812 of 20,455 |

     A border still stops a few more streets than an ordinary collector does, about as much as before. In seeds 1–4 the median street is 7–23% longer. Lots, empty lots and time are about the same.
