# Every value a decision, and the inspector (design 2026-12-27, built)

Step 5 of `2026-12-13-one-grammar-design.md`. Steps 1–4 gave the grammar one kernel, but three things
still sit outside it: the 62 settings, the 40 or so decisions of lot layouts and buildings (which a user
can't set from the city), and what happens when a user's valid value makes a piece impossible. This
brings them in, then builds the inspector on top.

## Given (the owner, 2026-12-27)

- A user's value that clashes with generation causes a **retry**. Only when no retry works does it give
  way, and then **on that piece only**; the toast says where.
- **Every piece has a name**, relative to the nearest named thing that holds it:
  `123 Main St › main building › floor 2 › front wall › bay 3`.
- When values conflict, the most distant gives way first.
- **One kind of value: decisions.** A setting is a decision the user specified. Any decision can be made at
  any level by anything: a district type sets the allowed house styles, a block mandates a setback.
- **A decision may be undeclared**: then it's an open range or a default one, as its rule says.
- **Answers restrict each other.** Craftsman may limit the stories; a rural district needs some setback.
- **Sliders over a type's defaults are decisions declared at the top**, on a level above the site. The
  panel may show them in its own way, but that's what they are.
- **A decision needn't be made once.** It can be made high up and narrowed lower down: the district allows
  some styles, and a block of row houses may mandate one of them.
- From before, and unchanged: refusals never cross a stage; users may set anything at or above where it's
  used; nothing is kept compatible.

**With nothing declared, the city doesn't change.** That's the test of the refactor: seed 1 gives the same
pieces, answers and building fingerprints before and after, though each value is stored once.

**The words and the model are in `docs/architecture.md`**, "how it works". This spec is what it takes to
get there from today's code.

## From settings to declarations

- **Undeclared is a real state.** A decision nobody declared holds nothing; the rule that uses it supplies
  its default. A schema's `default` moves into the rule that uses it.
- **Rules state three things apart**, where today they give one list of candidates: the options (what can
  be built), the restrictions their answers impose, and the default.
- **Restrictions are declared beside the answer that imposes them.** The style table is the first: its
  stories and pitch become restrictions, its colors and weights defaults. Before drawing, the
  kernel drops any answer whose restrictions would leave nothing of what's declared below it.
- **The parameters** are a piece above the site. The stage panel's sliders declare on it, by stage as now, and an
  untouched slider shows the rule's default as undeclared. Clearing one makes it undeclared again.
- **Names stay as they are**, `level.value`, those that shape one type's defaults included:
  `block.vacancy-rural`, `block.row-shops`, `subdistrict.block-depth-5`. They shape the defaults of
  `lot.empty`, `layout.party-wall` and the block depth.
- **Rules only narrow; a user may override.** Nothing marks an override: only a user can go against what's
  declared above. The editor asks for the tick, and clears the user's values that a new edit further up
  puts in conflict, in the same undo step.
- **Three kinds of decision**: number (limited by a range), choice (by a selection) and yes or no. The
  `'yes'`/`'no'` strings (`lot.empty`, `layout.garden-path`, `layout.rear-path`) become true and false, and
  the density step, a string today, becomes a number.
- **Each value is stored once**, where it was declared or drawn. The copies go: `data.building.given`, and
  `district.type` on sub-districts, blocks and streets. What a lot's buildings share (style, colors) is
  stored on the lot. Whoever draws a building walks up from it.

## One catalog

Every decision is listed once: its name, label, kind, and the widest value it can take. The stages'
`settings` and `decisions` lists become one, and the levels of lot layouts and buildings list theirs
beside their rules. Defaults aren't in it: they're the rules'. A test fails if a rule decides a name the catalog lacks.

**The options at one piece come from the code that generates it**, so the inspector can't offer what the
generator would refuse:

- a city decision has one candidates function of the piece (a block's zones from its district type and
  the roads it borders), called by the stage and by the inspector;
- a structure's come from deriving it again from its stored decisions: the tree already lists each
  decision's candidates.

Set on a piece above, where the options differ from piece to piece, a value is chosen from the catalog's
full list.

## The user's values reach everything

Today `givenFrom` reads only attributes, so a user's value in the layer never reaches a lot or building,
and `derive` treats all it's given as a rule's. Instead each given value carries who set it and where.

Two consequences for rows: a user's override on one lot replaces its block's row there, and a row's
retries (shallower building, shallower setback) stay within a setback or depth the user set.

## Giving way

A piece is generated with everything the user declared that reaches it.

1. **Nothing it allows is an option here**: the value gives way on this piece at once. If only some of it
   is, the rest narrows away silently.
2. **A candidate, but the piece refuses**: everything the generator chose is retried first, the user's
   values held, within the usual limit (12 configurations a piece).
3. **Still refused**: the user's values give way one at a time, the most distant first; at the same
   distance, the older edit first. Once the piece works, those already given up are put back, nearest
   first, wherever it still works, so that only the ones at fault are lost.
4. **Refused with none of them**: they weren't the cause. The piece takes its stage's fallback as today
   and nothing is reported against them (1,847 of seed 1's 24,758 buildings are boxes with nothing set).

For a lot, "refused" includes ending empty when nothing asked for an empty lot. Rows a user set give way
lot by lot: the row is retried shallower, then only the lots that can't take it are laid without it. A row
the generator chose is still given up whole, as now.

**What's stored.** Only the exceptions: a piece where a value gave way keeps a note (the name, the value,
which edit, why), kept per stage so that it's pruned with the stage that wrote it. This can't be worked
out later, since a rebuild replays the decisions that worked. Every other source can be: the user's edits
are stored, a row is on its block, and the rest was the generator's.

**When a value is removed.** Only if it reached at least one piece and held on none, judged after the last
generated stage that uses it. One that reached nothing (Rows on a region with no blocks) stays, and the
inspector says nothing uses it there.

**Toasts**: one per value, not one per piece, with Undo.

- up to three places: `Craftsman doesn't fit 123 Main St or 9 Oak Ave: they use other styles.`
- more: `Craftsman doesn't fit 41 of 380 buildings in Downtown.` It opens the list in the inspector, each
  a link to its place.
- none held: `Craftsman fits nothing in Downtown, so it was removed.`

## Names

**Names are derived when shown, never stored**, with two exceptions, both stored today:

- the names the generator draws, which can't be worked out from the piece: `regionName`, `districtName`,
  `roadName` and a lot's `address`;
- the user's renames, which are edits.

**How a name is built.** `nameOf(piece)` walks up from the piece. At each one:

1. if it has a stored name (a rename, else the generated name, else the address), that starts the name
   and the walk stops;
2. otherwise it adds a **step**, worked out from the piece's kind, geometry and siblings, and goes on to
   its parent. A superblock adds none, unless it's the piece being named.

So a rename shows at once in the name of everything below it, and there's nothing to keep in step. Notes
and values hold ids and paths, never names; a toast or list looks the names up as it's drawn.

Ids don't change. The steps:

| piece | step | worked out from |
|---|---|---|
| sub-district | `north Downtown` | the compass direction from its district's center to its own; `central` when close |
| block | `400 block of Main St, odd side` | its lots' addresses: the road most of them are on, the lowest number's hundred, and the side if all are odd or all even; before there are lots, `block 17` from its id |
| building | `main building`, `garage` | its `role`; numbered from the lot's front when there are several |
| part (a wing) | `front wing` | where it lies from the building's center, against the lot's front |
| story | `floor 1` | its height among its sibling stories |
| wall | `front wall`, `rear wall`, `left wall` | the way it faces, against the lot's front (not built: on a corner lot, `Oak Ave side`) |
| bay | `window 3`, `door` | its place among its kind along the wall, left to right seen from outside |
| any other level | `roof`, `base` | its level's name |

**Numbers follow position, never the order pieces were made in**, or a retry would rename them. Two
siblings never share a step: a clash is numbered, by position too.

**The same steps say where a value is set inside a building**, in a plain form (`main/story:2/wall:front`)
stored with the value, beside the anchor that finds the lot. It holds no names, so a rename can't break it. It survives a regenerate better than a point in space. Its weak spot is a
bay: when a wall widens, bay 3 may be another window. A path that no longer exists drops its value with a
toast.

## The inspector

For the selected piece, under its name and the trail above it:

- **Decided here**: what this piece is and how it's divided. Each has its value, its source and its
  options. The source is one of: *drawn*, *undeclared* (with the default), *declared here*, *from
  Downtown* (a link), *from its row* (a rule above), or *yours didn't fit* (with the value and why).
- **Options that a restriction rules out** are shown but can't be picked, with the reason: `3 stories: not
  in craftsman`.
- **Set for everything inside**: decisions used further down, grouped by level and folded, with a filter
  box, since there can be a hundred.
- Set, change or clear any of them. A number is a slider, with a second handle to make it a range; a choice
  is a list to pick one or several from; yes or no is a switch that can also be left undeclared.
- **Override**: the control offers only what's allowed from above and says where the limit comes from
  (`3–10 m, from Downtown`). A checkbox beside it, off by default, opens it to everything. Where nothing
  is declared above there's no checkbox.
- A value set here says how it fared: `holds on 339 of 380 buildings`, opening the list of the others.

**Inside a building** the trail carries on down: selecting a building derives it and shows its tree as the
bench does (shared code). Hovering outlines a piece; clicking selects it.

The stage panel is the parameters' inspector: what's declared there, by stage, with the types' defaults folded.

### The inspector: raw variables

The owner, after using it: "I would prefer the raw variables, with their proper names, viewable and settable in
the location they're set. It's exposing the inner structure a bit but I'm okay with that." This replaces the
layout above ("Decided here", "Set for everything inside"); what may be set, and what an override is, stay.

- **Names and values as stored**: `wall.color`, `second-empire`, `true`. The label and what it means show when
  the name is clicked, with a slider, a range or several values, "keep it" (hold a drawn value) and Override.
- **A variable is listed once, where its value is set.** A building shows its levels as the grammar has them,
  `house` and `body` included, each with the variables it made: `body.stories` on the body, `roof.pitch` on the
  roof. One set on a floor or a wall is on that floor or wall.
- **Set here**, then **Set above**: every value each place above holds, nearest first, under a link to that place
  (the owner, 2026-12-28: "see where they were set (and what they are)"). At first only those this piece could hold
  too were listed, which hid the district's type, the zone and the lot's layout from a building. The pencil opens
  it for a change right there (the owner, 2026-12-28). It's made on this piece, or on the nearest above that can
  hold it: a building's `layout.height` on its lot. A checkbox, off by default, makes it where the value was set
  instead, for the whole block; ticked after a change, that change moves up there, in one step to undo. Unticked, the block (and
  whatever the change cleared below it) goes back to what it held before the tick, and this piece alone keeps the value. A lot or building leaves out what's only for
  streets. Then what's inside, then **Not set here**: the rest, folded by level, with the filter.
- A level that isn't a part of its own (`house`, `body`) holds its values on the building.
- A drag that would move a variable to another list is told when it ends; its details stay open there.

## Build order

Each step is committed with its tests, and steps 1 and 2 must leave seeds 1 and 2 identical.

1. **The catalog** (done: `stages/catalog.ts`), today's settings and the structures' decisions included. The city's
   candidates functions move to step 5, which uses them.
2. **The kernel**: undeclared, narrowing, defaults and restrictions apart; the parameters; each value stored
   once; and the user's values reaching lots and buildings.
3. **Giving way**: the retries, the notes, and removal.
4. **Names**, and the toasts that use them.
5. **The inspector** for city pieces, down to a building.
6. **Inside buildings**: the tree, then values set on a piece in it.

Then facings carried through cuts, and streetscape.

## As built

- **Seeds 1 and 2 are as they were**, but for six garages in seed 1: they were boxes, since a garage couldn't take
  its house's flat-roofed style, and now they match it.
- Generation is faster (seed 2: 24 s to 14 s): layouts are derived without drawing.
- A bad value costs nothing to speak of: `building.style`, `body.stories` or `layout.setback` declared over a
  district of 5,300 buildings regenerates as fast as nothing declared.
- A value on a piece inside a building is a declaration carrying the piece's path. Only answers, no limits:
  nothing is drawn there.
- The toast says how many pieces a value reached (`41 of 380`); the inspector lists those where it doesn't hold,
  without the total, which would need every piece derived again.
- An option that isn't possible is listed as such, without the reason.

## Open

- **Vacancy**: the owner's concerns about it are still to be discussed.
- **Buildings' shapes** (9.9 MB of seed 1's 70) could be rebuilt from their lots' answers instead of stored.
  Drawing would have to lay out each lot again. To be measured.
