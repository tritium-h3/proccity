# Every value a decision, and the inspector (design, draft 2026-12-27)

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
- **A decision needn't be made once.** It can be made high up and narrowed lower down: the district allows
  some styles, and a block of row houses may mandate one of them.
- From before, and unchanged: refusals never cross a stage; users may set anything at or above where it's
  used; nothing is kept compatible.

**With nothing set, the city doesn't change.** That's the test of the refactor: seed 1 gives the same
tree and the same building fingerprints before and after.

## Definitions

**What there is**

- **Piece**: any part of the city, from the site to a window bay. Each is divided into smaller pieces.
- **Level**: a kind of piece (district, block, wall) and the rule that divides it.
- **Rule**: the code at a level that divides a piece and makes decisions about it.
- **Stage**: a pass that runs some levels' rules over the whole site. A person can stop and look after each.
- **Type**: what a piece was decided to be (a Rural district, a step 5 sub-district).

**Decisions**

- **Decision**: a named question about a piece, `level.value`, named for the level that uses the answer
  (`building.style`, `subdistrict.block-size`).
- **Option**: an answer the rule could build on this piece. Options depend on the piece.
- **Value**: what someone puts on a decision at a piece: one answer, several with weights, or a range.
- **Default**: the value a decision has at the site when nobody has set one.
- **Allowed**: what's left for a piece once the values above it have been applied.
- **Bundle**: the values that come with a type.
- **Catalog**: the list of every decision, with its label, widest options and default.

**How an answer is reached**

- **Set**: a user puts a value on a piece (or, proposed, on a type).
- **Narrow**: a rule puts a value on a piece, within what's allowed there.
- **Replace**: a user's value takes the place of what was allowed from above.
- **Settle**: one answer is reached, because only one is left or one is drawn.
- **Draw**: pick one of what's allowed, by weight, from the piece's own random stream.

**When it doesn't work**

- **Refuse**: a rule can't build the piece from what it was given.
- **Retry**: build it again with different draws, the user's values held.
- **Give way**: after the retries run out, a user's value is ignored on that one piece.
- **Fallback**: what a stage does when nothing works (an empty lot, a plain box).
- **Note**: the record on a piece that a value gave way there, and why.

"Setting" isn't among them: what the code calls a setting is a decision with a value at the site.

## One kind of value

**A value may leave room**: several answers with weights, or a range. A single answer is just the
narrowest case. There are no settings beside decisions; the stage panel shows the values at the site, and a
decision nobody touched has its default there.

**It narrows on the way down.** Each piece starts from what the pieces above it allow, and may allow less.
It's settled where one answer is needed, at the lowest level whose pieces must agree on it:

| where | value from | allowed for `building.style` |
|---|---|---|
| site | default | any |
| district | its type | colonial, craftsman or brick |
| block | its row, "one style" | craftsman |
| building | nothing left to draw | craftsman |

In a block without a row, each building would draw one of the district's three. Three rules decide what
happens when values meet:

1. **The generator narrows.** A rule chooses only within what's allowed above it, whoever allowed it. If
   nothing is left, the piece refuses, and the retries begin.
2. **A user replaces.** A user's value takes the place of what's allowed above, for that piece and all
   below it, so one lot can be glass in a district of craftsman houses. Rules below narrow it in turn.
3. **What can be built limits both.** A roof too steep for its story isn't an option for anyone.

This changes some of what's there now:

- **Most defaults aren't drawn, simply because they're one answer.** Give Block size a range of
  0.8–1.2 and each sub-district draws its own.
- **Shares become weights.** Row blocks: shops (0.85) is the weight of "yes" in `layout.party-wall`, and
  Rural vacancy (0.4) the weight of "yes" in `lot.empty`.
- **A type is a bundle of decisions.** Being Rural sets `lot.empty` to 40% yes; being step 5 sets the block
  depth, block length and collector spacing. Those 27 per-step settings are three decisions, in nine
  bundles.

**A user may set a value on a type as well as on a piece** (proposed): "in every Rural district" is
what Rural vacancy means now, and "at step 5" what the per-step sliders do. It replaces what's in
the type's bundle. The nearer still wins: a value on one district beats one on its type, which beats the site's.

**Never upward.** A decision reaches the piece it's made on and those below it, and never an earlier
stage: a building can't ask for a bigger block.

## One catalog

Every decision is declared once: its name, label, type, widest options or range, and default. The stages'
`settings` and `decisions` lists become one, and the levels of lot layouts and buildings declare theirs
beside their rules. A test fails if a rule decides a name the catalog lacks.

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

Two consequences for rows: a value the user set on one lot replaces its block's row there, and a row's
retries (shallower building, shallower setback) stay within a setback or depth the user set.

## Giving way

A piece is generated with all the user's values that reach it.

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
| wall | `front wall`, `rear wall`, `left wall` | the way it faces, against the lot's front; on a corner lot, `Oak Ave side`, from the road beyond it |
| bay | `bay 3` | its place along the wall, left to right seen from outside |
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
  options. The source is one of: *generated*, *default*, *set here*, *from Downtown* (a link), or *yours
  didn't fit* (with the value and why).
- **Set for everything inside**: decisions used further down, grouped by level and folded, with a filter
  box, since there can be a hundred.
- Set, change or clear any of them: to one value, or to several or a range, for the pieces below to choose
  from.
- A value set here says how it fared: `holds on 339 of 380 buildings`, opening the list of the others.

**Inside a building** the trail carries on down: selecting a building derives it and shows its tree as the
bench does (shared code). Hovering outlines a piece; clicking selects it.

The stage panel stays as it is: the site's values, by stage.

## Build order

Each step is committed with its tests, and steps 1 and 2 must leave seeds 1 and 2 identical (a share and
the weight that replaces it draw the same).

1. **The catalog**, today's settings and the structures' decisions included, with the candidates functions.
2. **Narrowing**: the kernel takes what's allowed rather than one value, and values reach lots and
   buildings with who set them. Shares become weights, and types get bundles.
3. **Giving way**: the retries, the notes, and removal.
4. **Names**, and the toasts that use them.
5. **The inspector** for city pieces, down to a building.
6. **Inside buildings**: the tree, then values set on a piece in it.

Then facings carried through cuts, and streetscape.

## Open

- **Setting a value on a type**, above: agreed in principle by what the panel does now, but new as a
  thing the inspector offers.
- **Vacancy**: as a weight set by the district type it's one decision, `lot.empty`, not two settings. The
  owner's concerns about it are still to be discussed.
- **Cost.** Only failing pieces pay for more tries, but a bad value over a whole city fails often. To be
  measured in step 3, on `building.style` set on the site's largest district.
