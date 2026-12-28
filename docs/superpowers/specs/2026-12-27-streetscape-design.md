# Streetscape: roads divided into streets

Status: agreed with the owner, 2026-12-27. Being built in the order below.

Today a road is one flat, near-black strip. This divides it across its width into lanes, parking, planting
and sidewalks, works out the junctions, and sets out trees, lights and street furniture. Words are used as
`docs/architecture.md` defines them.

## The owner's calls (2026-12-27)

- **Road widths stay**: 25 m arterials, 18 m collectors, 12 m local roads. They already look right for the
  road plus sidewalk and gutter. The parts are fitted into the width, never the reverse.
- **Three categories, one width each**, as now. More of either was considered and isn't wanted.
- **A street may change along its length, but rarely**, least of all on major roads.
- **The look is a generic architectural rendering**: simple geometric trees and street furniture, real curbs.
- **What controls a junction goes by the roads that meet**: traffic lights where collectors or arterials meet
  each other, stop signs where local roads meet, and nothing where a local road meets a larger one (the stop is
  implied).
- **Crosswalks, with curb cuts, only where there's a sidewalk on each side**, and none where only local roads
  meet. **An arterial is crossed only at a light**, and always there. A collector may be crossed without one
  (the owner may change this later).
- **Sidewalks are a basic matter of human dignity.** Only far rural land (R1) goes without, where they're
  impractical.
- **Trees, lawn strips and street furniture differ by district.**
- Regenerating cities is fine.

## What was measured (10 km, defaults)

| | seed 1 | seed 2 |
|---|---|---|
| arterials, collectors, local roads (km) | 33, 213, 617 | 36, 118, 392 |
| routes (streets with one name) | 3, 191, 1,241 | 5, 115, 696 |
| junctions, about | 5,000 | 2,600 |
| lots' drives | 4,901 | 2,780 |

With a tree every 12 m on both sides, seed 1 would have up to about 140,000 trees. So **streets are stored as
descriptions and derived near the camera, like buildings**: the save holds a few values per street, not
the trees.

## The cross-section

From the middle out, each half of a street is: median, lanes, parking, gutter, curb, planting strip,
sidewalk. Any of them but the lanes may be missing. What's left of the width goes to the outermost part, so the parts
always fill the road's land exactly, at any road width.

Typical results. These are starting points for the defaults, not a list of forms:

| | Financial, Urban, Low urban, Town business, Town core | Suburban | far rural (R1) |
|---|---|---|---|
| Arterial, 25 m | 4 lanes of 3.2, parking both sides 2.2, sidewalks 3.9 | 4 lanes of 3.3, planted median 3, planting 2.4, sidewalks 2 | 2 lanes of 3.5, shoulders 1.5, grass verges 7.5 |
| Collector, 18 m | 2 lanes of 3.2, parking both sides 2.2, sidewalks 3.6 | 2 lanes of 3.2, parking both sides 2.2, planting 1.8, sidewalks 1.8 | 2 lanes of 3.2, shoulders 1.2, grass verges 4.6 |
| Local, 12 m | 2 lanes of 2.8, parking one side 2.1, sidewalks 2.15 | 6 m roadway, planting 1.5, sidewalks 1.5 | 2 lanes of 2.8, grass verges 3.2 |

The gutter is a 0.3 m band inside the lane or parking beside the curb.

**Sidewalks run along both sides of every street**, with a curb, unless the land on both sides is far
rural (R1), or R1 on one side and open land on the other. Those roads have shoulders or grass verges and no curb. An
arterial crossing undeveloped land elsewhere keeps its sidewalks.

## How rarely a street changes

- **A local road never changes** along its route.
- **A collector or an arterial may change only at a junction with another collector or arterial**, and only
  where what's beside it stays different for long enough: 400 m for a collector, 1 km for an arterial.
  Shorter differences are ignored.
- **The lanes are the whole route's**, so they never change. Only what's beside them may: parking, planting,
  sidewalks, median, trees.

"What's beside it" is the districts on both sides, by length; a local road crossing two takes the one it runs
through furthest. Trees, lights and furniture take no room of their own, so they follow the district: they
change at the junction nearest its border while the cross-section carries on.

**Sidewalks come before steadiness**: a stretch that is far rural (R1) for only part of its way keeps its sidewalks
throughout, however short the rest is.

A piece of a route between changes is a **stretch**. If a user declares something on a district, a street
crossing it changes there, at the nearest junction: they asked for it.

## What differs by district

Defaults, each a weighting rather than a fixed answer. (Trees were first 10–14 m apart; the owner found that
far too dense, most of all in the suburbs.) **Mostly boulevards are tree-lined, in the suburbs too** (the owner):
every arterial, about a third of collectors, and few local roads, by the street's category and the type of district
it mostly runs through, never by its name. Trees and lights are the district's, so its streets look
like they belong together.

| | planting | trees | lights | furniture |
|---|---|---|---|---|
| Financial | tree pits | columns, 16 m apart | tall, modern | benches, trash cans, bus shelters |
| Urban, Low urban | tree pits, some lawn strips | round or columns, 16 m | tall, modern | benches, trash cans, bus shelters |
| Town business | tree pits | round, 20 m | tall, plain | trash cans, bus shelters |
| Town core | tree pits; lawn strips on local roads | round, 16 m | low, old-fashioned | benches, trash cans |
| Suburban | lawn strips | round or cones, 20 m | low, plain, farther apart | none but hydrants |
| Rural (R1) | grass verges | none planted | only at junctions | none |

**Overhead power lines run along rural roads** (the owner's idea): wooden poles about 40 m apart on one side,
in the grass verge (3.2 m or more, where a pole needs under half a meter), with sagging wires between them. The
line keeps to its side for the whole route, closes up its poles on bends so the wires stay over the verge, and
carries the light at a junction. `curbside.power-lines` is the district's and the side is the route's; elsewhere the lines are
taken to be underground, though a user may declare them wherever there's a verge or a planting strip.

**Hydrants stand where there's city water**: every type but Rural, and in Suburban at high and mid density (S4, S3).
Low density suburbs (S2) are on wells. So hydrants go by the sub-district's step, not the district.

## Decisions

Named for three new levels, `street`, `junction` and `curbside`. A street's and a junction's can be declared on a
street, or anywhere above it (a sub-district, a district, the parameters). For `curbside`, see "Street
furniture" below.

| settled on | decisions |
|---|---|
| the route | `street.lanes`, `street.lane-width` |
| the stretch | `street.median` (none, planted), `street.parking` (none, one side, both), `street.sidewalk` (none, one side, both), `street.sidewalk-width`, `street.planting` (none, strip) |
| the junction | `junction.control` (none, stop signs, signals), `junction.crosswalks` (yes, no), `junction.collector-crosswalks` (yes, no: across a collector without a light), `junction.corner-radius` |

A cross-section that doesn't fit its width refuses, and the street tries again with other draws: parking on
one side, then none, then no planting strip. The lanes and the sidewalks are kept.

## Street furniture: its own rule and its own stage (the owner, 2026-12-27)

What stands beside a street is laid out by a rule of its own, `curbside`, in a stage of its own, **Street
furniture**, right after Streets. So trees can be drawn again without touching a lane, and an edit to a bench
makes only this stage again.

**The piece is a block side**: one side of a street from one junction to the next, "400 block of Main St, odd
side". A planted median is one too.

**What it's given**: its width and planting (the street's cross-section), its district, and what must stay clear
(crosswalks, corners, driveways).

**It lays out the most important first**, each taking a spot that's still free: signals and signs, hydrants,
lights and power poles, bus shelters, trees, then benches and trash cans. A tree gives way to a light, never the
reverse.

**What must match is decided above it**, and any of it may be declared on one block side:

| drawn on | decisions |
|---|---|
| the district | `curbside.tree-shape` (round, cone, column), `curbside.tree-spacing`, `curbside.lights` (along, junctions, none), `curbside.light-style` (modern, plain, old-fashioned), `curbside.light-spacing`, `curbside.power-lines` (yes, no), `curbside.hydrants` (yes, no; a sub-district on wells differs) |
| the route | `curbside.trees`, `.bus-shelters`, `.benches` and `.trash-cans` (yes, no), unless its district says; `curbside.power-side` (left, right): the side power lines keep to |

**The stage stores only decisions**: each district's, each route's, and for a block side only what a user's value
made different there. Where each tree stands is worked out when it's drawn, as curb cuts are, so when a driveway
moves, the trees move round it and no stage runs again.

Lawn strips and medians stay the street's, since they take width. Whether a junction has lights or stop signs stays
`junction.control`, which also decides the crosswalks; this stage only places the poles and signs.

## Where it runs

A new stage, **`streets`, the last one**. It needs only every street and its districts, so it could run as soon
as the blocks are made, but nothing needs it either. Last, and marked as reading nothing later than the blocks
(`overlay`), an edit to a street makes only the streets again, and an edit to a lot or a building never touches
them. It adds no regions. Each stage has its own random stream, so the lots, layouts and buildings of a
seed come out the same as now. Editing a lot doesn't touch the streets.

What a street needs to know about its neighbors can be looked up by position: districts when the stage runs,
driveways when a street is drawn. So **facings don't have to be carried through cuts first**, as we'd
expected. That departure stays on the list in `docs/architecture.md`.

## Junctions

Roads meet at any angle, so there are no junction templates. For each group of streets that meet:

1. take each street's roadway (curb to curb), carried on to the middle of the street it meets;
2. join them into one outline, and round its inside corners by the corner radius;
3. that outline is the curb line. The rest of the road's land is sidewalk, planting or verge.

This works for tees, crossings, slants and the few five-way meetings alike. Planting strips and parking stop
short of the corner. Crosswalks and stop lines go square across each arm, clear of the rounded corner.

**What each junction gets**, by the roads that meet:

| | control | crosswalks |
|---|---|---|
| collector or arterial with collector or arterial | traffic lights on every arm | across every arm |
| local with collector or arterial | nothing: no lights and no signs | across the local road, and across a collector; never across an arterial |
| local with local | stop signs on every arm | none |

- Only the categories matter, not the density. Where a local road also joins a junction of larger roads, the
  lights win.
- A crosswalk needs a sidewalk at both ends, whatever the table says. So rural junctions without sidewalks have
  none, lights or not.
- Crossing a collector without a light is a default of its own (`junction.collector-crosswalks`), so it can be
  turned off everywhere, or in one district, without touching the rest.
- **Each end of a crosswalk has a curb cut**: the curb slopes down to the roadway across the crosswalk's width.
  At a rounded corner, each of the two crosswalks has its own.
- Only a real meeting counts. A street that turns a corner, or carries on under the same name with nothing
  joining it, has no junction there.
- Crossings a few meters apart, such as two local roads meeting a collector slightly out of line, are one
  junction where their rounded corners would overlap.

**Driveways cut the curb too.** A lot's drive or parking that reaches the street lowers the curb and leaves a
gap in the planting; the sidewalk runs on across it. A crosswalk's curb cut and a driveway's never overlap: the
crosswalk keeps its place and the driveway's cut is trimmed.

A street that ends at open land ends square, with its curb closed round the end.

## Drawing

| distance | what's drawn |
|---|---|
| map, and far off | the roadway, sidewalks and planting painted in their colors |
| middle | the same, with lane markings, plus trees at their simplest |
| near | raised sidewalks and curbs (15 cm), full trees, lights, furniture |

- **Surfaces and markings are painted**, through the cascade that keeps the ground sharp near the camera
  (10 cm a pixel at best). If lane lines look soft at eye level, they become geometry near the camera.
- **Sidewalks and curbs are geometry near the camera**, cut along the triangles of the ground as drawn.
  Strips sampled at intervals floated over the ground or sank into it when arterials were drawn that way.
- **Trees, lights and furniture are instanced**: one small model each, repeated. A tree is a trunk and one or
  two plain solids, under 100 triangles, with slight changes of size and tint.
- They're worked out in chunks near the camera, on the page: placing them is quick.
- **Bridges** keep their street's lanes and sidewalks and gain a railing, but no parking or trees.
- A walker steps up onto the sidewalk.

Furniture is a short list: benches, trash cans, hydrants, bus shelters (built-up arterials and collectors), stop
signs, signals. Nothing stands in a driveway, a crosswalk or the clear corner of a junction.

## Checks

- The parts of every cross-section fill the road's width exactly, at every width the sliders allow.
- Curb lines stay within the road's land, and every curb line closes.
- No local road changes along its route, and no stretch is shorter than its limit unless a user declared it.
- Every junction's control and crosswalks follow the table, and every crosswalk has a
  sidewalk and a curb cut at both ends. None crosses an arterial without a light.
- Every street has sidewalks on both sides unless it's in far rural land (R1) or a user declared
  otherwise.
- No tree or light stands in a roadway, driveway or crosswalk.
- The reference cities (seeds 1 and 2) keep their geometry, layouts and buildings.
- Measured: time for the stage, size of the save, triangles and build time per chunk.

## Order of work

Each step is something to look at.

1. **Cross-sections**: the stage, its decisions in the inspector, painted lanes, parking, planting and
   sidewalks.
2. **Junctions**: rounded corners, crosswalks, stop lines, curb cuts and driveways.
3. **Curbs**: raised sidewalks near the camera, bridges, walking on them.
4. **Street furniture, part one**: the stage, with trees, lights and rural power lines.
5. **Street furniture, part two**: signs, signals, hydrants, bus shelters, benches and trash cans.

## Left out

Cars and people, bike lanes and transit, roundabouts, alleys, cul-de-sacs, trees in yards and on open land
(they can reuse the street trees), and grading: a road still tilts with the ground it crosses.

## As built: step 1, cross-sections (2026-12-27)

- `stages/streets/` and `scene/streets/paint.ts`, as designed. Trees, tree pits, lights, furniture and power lines
  aren't decisions yet: each comes with the step that draws it, so the inspector lists nothing that does nothing.
- `street.sidewalk-width` is settled only beside a lawn strip. Without one, the sidewalk takes all that's left.
- **A route can go from a collector to a local road** under one name. Each category then has its own cross-section,
  since the widths differ; a value set on the street holds on both.
- Parking on both sides of a 12 m local road leaves less than 1.5 m for each sidewalk, so a user's gives way there.
- Seed 1: 1,296 streets, 13 changes along the way, 0.12 s, 0.4 MB. Working out what to paint takes 0.3 s. An edit
  to a street shows in about half a second. Seeds 1 and 2 keep their geometry, layouts and buildings.
- Lines and curbs still run straight through junctions, and corners are square: step 2.

## As built: step 2, junctions (2026-12-27)

- `stages/streets/network.ts` works out the network from the roads as drawn: which meet where, and each junction's
  arms. `junction.ts` settles what a junction gets and works out its shape. The city stores only each junction's
  answers (`data.junctions`); the rest is derived.
- The decisions: `junction.control` (signals, stop, none), `junction.crosswalks`, `junction.collector-crosswalks`
  (over a collector without a light: on for now) and `junction.corner-radius`. Set on a street or anything above
  it, they hold at the junctions along it.
- Two streets running into each other end to end are a bend, not a junction: the corner is rounded, nothing more.
- Driveways and paths cut the curb where they reach the street, and follow a lot's edits.
- Seed 1: 496 junctions with lights, 1,774 where a local road meets a larger one, 2,748 of local roads; 0.3 s,
  0.7 MB. About 170,000 painted pieces, in 0.4 s.
- Where streets meet at a very sharp angle (18 in seed 1) their roadways overlap for 30 m or more, 138 m at worst,
  and the crosswalk is that far back.
- **Jagged edges** (the owner's report) had three causes. The painted ground had no mipmaps, so lines broke up at a
  slant: now mipmaps and anisotropic filtering. And near the camera its pixels, 0.1 m, showed: finer textures only
  halved that, so there the shapes are now drawn afresh for each view (`scene/cascade/sharp.ts`). The shadow filter
  reached one texel: now a smooth 5×5 (`scene/softShadow.ts`). Rounding left millimeters between lots and
  sidewalks: the street is painted 3 cm over.

## As built: step 3, curbs and bridges (2026-12-27)

- **The ground beside a roadway stands 15 cm high at the curb and slopes to the ground at the lots' edge**
  (`scene/streets/raised.ts`). Raised level all the way, it would have left a step along every yard and buried the
  foot of every door. Nothing on a lot moves. Medians are level.
- It drops to the roadway at crosswalks and driveways, with sloped sides half a meter wide.
- It's made within 150 m of the camera in 80 m chunks (`curbs.ts`), one a frame, on the page rather than in the
  buildings' workers: about 7 ms and 300 triangles each. It's cut along the ground's triangles (`drape.ts`) and
  wears the ground's material, so its paint is the ground's.
- The ground's small relief (up to 0.75 m) used to be added by the shader, where nothing else knew of it. It's in
  the drawn positions now, so buildings and curbs stand on the ground as drawn.
- **Bridges** (`deck.ts`) meet the bank at both ends and arch up to 2 m; before, a deck lay a meter above the higher
  bank. They carry their street's lanes, median, curbs and sidewalks, with railings and piers. Parking and planting
  give their room to the roadway and the sidewalks.
- A walker steps up onto sidewalks, down at curb cuts, and over bridges.

## As built: step 4, street furniture, part one (2026-12-27)

- `stages/furniture/` (the stage, its rules, the block sides and `place.ts`, where things stand) and
  `scene/furniture/`. Trees, tree pits, lights, power poles and wires.
- **Each side of a street follows the district it's in**, so a street along a border may differ from side to side.
- **Trees**: at first every street in town and suburb had them, 10-14 m apart: far too dense for the owner, who wants
  mostly boulevards lined. Now whole streets are or aren't: drawn on the street by its category and district type:
  every arterial, 20-35% of collectors, at most 5% of local roads (none in the suburbs). They're 16-20 m apart, the two sides taking turns.
- Settling and storing: every district's answers, the side of each street with power lines, and a block side only
  where a user's value makes it different: 5-7 KB.
- A block side is known by its road and a path on it (`block:3/side:left`), kept in the same field as a piece
  inside a building. The inspector lists a street's block sides, outlines each, and names them by their lots'
  numbers.
- Where there's no room (under 1.9 m of sidewalk for trees, no grass for poles) a user's value gives way there.
- Drawn on the page in 200 m chunks, 4 ms a frame at most, to 1.6 km for trees and 700 m for lights and wires.

## As built: step 5, street furniture, part two (2026-12-27)

The owner asked for props to be used judiciously.

- **Signals and stop signs** follow `junction.control`, so they add no decisions. A signal hangs over the lanes on the
  far side of the junction, facing the traffic coming in: on a long arm for an arterial, a shorter one for a
  collector, on a post for a local road. Across the head of a tee it stands on the far curb. A stop sign stands on
  the right at each stop line. About 1% of ways in have no free spot, and go without.
- **Hydrants**: one every 130 m, on one side of the street. Low-density suburbs (S2) and rural land have none: a district
  is on mains or wells by most of its land, and a sub-district that differs is stored (`subdistricts`).
- **Bus shelters, benches and trash cans** are drawn on the whole street, as trees are, by its category and its
  district's type. Every arterial has them where the table allows (half to all, for benches), 15-50% of collectors, and next to
  no local roads. A shelter every 450 m each way, just past a junction; a bench every 120 m, on alternate sides; a
  trash can beside each of those, or every 180 m on a street without benches.
- Where a user asks for one on a single block side, it gets at least one. A shelter needs 2.9 m beside the roadway, a
  bench 2.3 m, a trash can 1.9 m; elsewhere a user's value gives way.
- Signals and shelters are drawn to 700 m, the small things to 320 m.
- Seed 1: 1,919 signals, 9,774 stop signs, 5,859 hydrants, 150 bus shelters, 469 benches and 693 trash cans, along some
  800 km of streets. 14 KB saved; placing everything takes about half a second in all, spread over the chunks as they come near.
