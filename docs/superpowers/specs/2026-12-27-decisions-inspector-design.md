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
- From before, and unchanged: refusals never cross a stage; users may set anything at or above where it's
  used; nothing is kept compatible.

**With nothing set, the city doesn't change.** That's the test of the refactor: seed 1 gives the same
tree and the same building fingerprints before and after.

## One catalog

Every decision is declared once: its name, label, type, and widest options or range. A setting is a
decision too: its range is its candidates, its default is the panel's value, and it is never drawn. The
stages' `settings` and `decisions` lists become entries in the catalog, and the levels of lot layouts and
buildings declare theirs beside their rules. A test fails if a rule decides a name the catalog lacks.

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

**The nearest wins**, whoever set it. Two consequences for rows: a value set on one lot beats its block's
row, and a row's retries (shallower building, shallower setback) no longer replace a setback or depth the
user set.

## Giving way

A piece is generated with all the user's values that reach it.

1. **Not a candidate here**: the value gives way on this piece at once.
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
- Set, change or clear any of them. There's no split between settings and decisions.
- A value set here says how it fared: `holds on 339 of 380 buildings`, opening the list of the others.

**Inside a building** the trail carries on down: selecting a building derives it and shows its tree as the
bench does (shared code). Hovering outlines a piece; clicking selects it.

The stage panel stays as it is: the site's values, by stage.

## Build order

Each step is committed with its tests, and steps 1 and 2 must leave seeds 1 and 2 identical.

1. **The catalog**, settings and structures' decisions included, with the candidates functions.
2. **Values reach lots and buildings** with who set them, the nearest winning.
3. **Giving way**: the retries, the notes, and removal.
4. **Names**, and the toasts that use them.
5. **The inspector** for city pieces, down to a building.
6. **Inside buildings**: the tree, then values set on a piece in it.

Then facings carried through cuts, and streetscape.

## Open

- **One value per name in a building.** A name is decided once, where its pieces must agree
  (`wall.window-style` at the body). Set on floor 2's front wall, it would hold there and leave the rest
  alone, which the kernel doesn't allow yet. Proposal: step 6 lets the nearest value win inside a building
  too, checked against the options of the piece that decided it.
- **Vacancy** stays two settings (Rural, Suburban) until the owner's concerns are discussed.
- **Cost.** Only failing pieces pay for more tries, but a bad value over a whole city fails often. To be
  measured in step 3, on `building.style` set on the site's largest district.
