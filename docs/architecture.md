# proccity architecture: how it works

How the whole system works, from a whole city down to a window bay: the words, the model and the
principles. **It describes the target.** Where the code isn't there yet is listed under "Where the code
departs". It's a living document: design specs (`docs/superpowers/specs/`) record how each part got its
shape, and use the words defined here.

The owner (2026-12-06): one architecture for the city and its buildings, reached **by rearchitecting as
we go**, not by a rewrite.

## In short

A city is made by dividing. The site is divided into regions, regions into
districts, and so on down to lots, buildings, stories, walls and window bays. At each piece, a rule
answers some questions (what type of district? how deep a setback?) and divides the piece accordingly.
Anyone, a user or a rule, may answer or narrow a question early, at any piece above the one that needs the
answer. Whatever is left open is drawn at random. If the answers can't be built, the rule tries others.

## Definitions

**What there is**

- **Piece**: any part of the city. Each is divided into smaller pieces.
- **Level**: a kind of piece (district, block, wall) and the rule that divides it.
- **Shape**: a piece's outline and height, what each of its sides faces, and how the ground lies under it.
- **Rule**: the code at a level. It's handed the piece's shape and what's declared above, and knows nothing else. It takes what's been declared, settles the rest to fit, and divides the
  piece, or refuses.
- **Parameters**: the top of the tree, above the site. It isn't a place: it's where whatever holds
  everywhere is declared.
- **Type**: an answer that says what a piece is (a Rural district, a craftsman house).
- **Stage**: a pass that runs some levels' rules over the whole site. A person can stop, look and adjust
  after each.

**Decisions**

- **Decision**: a named question about a piece, `level.value`, always named for the level whose rule uses
  the answer: `building.style`, `block.vacancy-rural`.
- **Value**: what's put on a decision: one **answer**, or several to
  choose from: a **range** or a **selection**. With nothing on it, a decision is undeclared.
- **Kind**: what sort of answer a decision takes, which settles what several look like:

  | kind | an answer | several |
  |---|---|---|
  | number | `1.2` | a **range**, low to high: `0–1.5` |
  | choice | `craftsman` | a **selection**: `[craftsman, cape]` |
  | yes or no | `yes` | a **selection** of both: `[yes, no]` |

  A number also has a unit and a step (stories go by 1). A choice whose answers happen to be digits, such
  as which side of a lot is the front, is still a choice.
- **Declare**: put a value on a decision at a piece. It holds for that piece and everything below it.
- **Override**: a user's declaration that goes against what's declared above, and holds.
- **Undeclared**: nobody has. Every decision starts so, and the rule that uses it supplies the default.
  It isn't the same as declaring every answer: `[yes, no]` below a `yes` overrides it and leaves the rule free
  to choose, while undeclared below a `yes` is still `yes`.
- **Default**: how that rule behaves when the decision is undeclared: what it draws from. It's part of the
  rule, not a value anyone declared, so it may depend on whatever else is declared or settled, and nothing
  gives way when it changes.
- **Linked**: decisions a rule has to reconcile, because an answer to one rules out answers to another.
- **Restriction**: what one answer rules out on a linked decision (craftsman: one or two stories).
- **Option**: an answer that can be built on this piece and that no restriction rules out.
- **Settle**: reach one answer, because only one is left or because one is drawn.
- **Draw**: pick one at random, by weight, from the piece's own random stream.
- **Catalog**: the list of every decision, with its label, what it means and the widest value it can take.
  It's in code: a saved city holds only names and values. A declared name that isn't in it is kept, shown
  and read by nothing (it may be another module's).

**When it doesn't work**

- **Refuse**: a rule can't build the piece from the answers it has.
- **Retry**: build it again with other draws, holding whatever the user declared.
- **Give way**: once the retries run out, a user's value is ignored on that one piece.
- **Fallback**: what's done when nothing works (an empty lot, a plain box).
- **Note**: the record on a piece that a value gave way there, and why.

There is no "setting": a slider declares a decision on the parameters.

## How a decision is settled

It's settled at the lowest level whose pieces must agree on it: a house's walls share a color, so the
body settles `wall.color`. There, the rule:

1. **Works out the options**: what can be built on this piece, less what's ruled out by the restrictions
   of answers already settled, here or above.
2. **Looks for what's been declared** on the piece or above it, and keeps the options it allows.
3. **If it's undeclared, uses the rule's default** instead.
4. **Draws one** of what's left.

**Rules only narrow; a user may override.** A rule never widens a range or selection declared above it, or
replaces an answer, whoever declared it. So a value that goes against what's declared above it can only be
a user's, and it holds, for that piece and those below. Nothing needs to mark it.

Keeping overrides deliberate is the editor's job, when the edit is made:
- it offers only what's allowed from above until the user ticks **Override** beside the control;
- when a user's edit puts a value of theirs further down in conflict, it removes that value, with a toast
  that offers to keep it. Values that were already in conflict were meant, and stay.

An override sets aside declarations, not restrictions: what can't be built still can't.

**What's unusual is the rule's business.** Rules are code. One may forbid glass houses (a restriction, or
a declared range), make them rare (a low weight in its default), or let it depend on other decisions. So
low-density houses sit 3–10 m back by default and a user may declare 15 m, but a rural lot's rule can
refuse a setback of 0.

**Restrictions work both ways.** Craftsman allows one or two stories, so once a house is craftsman, three
isn't an option. And where three stories have been declared, craftsman isn't an option. Checking this
before drawing avoids most dead ends; the retries catch the rest.

An example, for `building.style`:

| at | what happens | left |
|---|---|---|
| parameters | undeclared | every style |
| district | its type's rule declares three | colonial, craftsman, brick |
| block | it's a row in one style: its rule draws and declares it | craftsman |
| building | its style is settled | craftsman |
| body | craftsman restricts the stories | `body.stories`: 1 or 2 |

**A user's value moves only what it makes impossible.** A piece keeps what it drew before the value was
declared, wherever that still fits. What doesn't fit is settled again: a number at its nearest step, a
choice by a new draw. "Before" is worked out by leaving the users' values out, not remembered from the last
edit, so the order of edits doesn't matter and undoing one brings back what was there.

## What a rule does

**A rule takes some decisions as declared and fills in the others.** It doesn't say which must be declared:
any of them may be, by a user or a rule above, from none to all. So a rule:

1. **Takes what it's given.** That may be more than it needs, and redundant: a height and a story count, either
   of which could have been worked out from the other.
2. **Reconciles it**, whatever its kind: numbers that must add up, or a style that allows only some roofs and
   stories. A rule has whatever means suit its piece: a building's may stretch its stories, or
   leave airspace above its roof.
3. **Fills in the rest** with the most sensible answers that fit. What's sensible may depend on what was
   given: with only a height, a building's stories fill it, and with only stories, the height follows them.
4. **Refuses** if nothing fits, and says why. Then the retries run, and what's declared gives way as below.

Three things keep this predictable:
- **A rule sees what's declared, not who declared it.** Whose value gives way isn't the rule's to decide.
- **It never changes what's declared.** It builds to it or refuses.
- **It still only proposes.** It works out the options, and the kernel picks.

What's declared on one linked decision narrows the others. So a user's value may override what's declared
above on **a linked decision**: six stories on one building of a row override the row's height there.

**A name says what a value means.** `layout.height` is the height a building is planned at. A district that
allows at most 15 m declares it as a range, 0–15 m. If something can only ever be a limit, its name says so.

**The last part of a sum isn't drawn: it's what's left.** With nothing declared, that's a lot's back yard; with the back yard
declared, it's the setback. It's shown and may be declared like any decision, but it isn't stored, since the others say it.

Rules share tools for reconciling (`docs/superpowers/specs/2026-12-28-reconciling-design.md`): a **sum**, for numbers
that must add up, and a **table**, for answers that go together. They're conveniences: **rules are open code**, and one
may reconcile however it needs to. A tool is added when several rules would use it.

## Parameters, and defaults for types

A default may itself depend on decisions, and those are declared like any other. The rule that cuts a
rural block into lots leaves 40% of them empty because `block.vacancy-rural` is 0.4 when undeclared. The
variable on the whole city declares it on the parameters. Declared on one region instead, it holds for the
rural blocks there.

It only shapes a default, so declaring the thing itself is stronger: `lot.empty: no` on a block means no
empty lots there, whatever `block.vacancy-rural` says.

So the whole city's variables need no mechanism of their own. If the list grows too long to read, it can have its own
screen, but underneath it's declarations at the top of the tree.

## What's saved

**A value is stored once, on the piece where it was declared or drawn, and nowhere else.** What holds on
a piece is found by walking up the tree from it. An undeclared decision stores nothing until it's drawn.
Pieces inside a lot or a building aren't saved, so their answers are kept together on the lot or the
building.

## When the answers can't be built

A rule that can't build its piece refuses, and the level above tries its other draws, climbing until
something works. What the user declared is held throughout. If nothing works, the user's declarations
give way on that piece only, the most distant first. If it can't be built even without them, the piece
takes its fallback. **Refusals never leave their stage**: a person may have approved the one before.
**So a stage never hands down what the next can't make.** Where one does, that's a mistake in how the piece was planned; it's
logged (`pipeline/gaveUp.ts`, `scripts/gave-up.ts`) and fixed there. A piece that has a fallback of its own, like a lot left
empty, isn't one.

## Principles

1. **Everything divides.** The pieces of a piece tile it: nothing is added and nothing overlaps
   (`checkPartition` in the city, the tiling tests in the levels).
2. **One channel.** What a piece knows comes down the tree, from the parameters at its top.
   Nothing is read from anywhere else.
3. **Any decision may be declared at any level, by anyone**, at or above where it's settled. It never
   reaches upward: a building can't ask for a bigger block.
4. **Rules reconcile and propose, and the kernel picks.** A rule fits its options to whatever is declared, however
   much that is, and never gives an answer of its own.
5. **Coordination lives where it must.** A rule that has to see several pieces at once (the district
   puzzle, the arterial network, a road carrying on across blocks) belongs to the lowest level that
   contains them all. That's why the top of the city is a few heavy rules.
6. **A saved thing is a description, never a seed**: its start, its context and its answers. It rebuilds
   the same every time. A stored answer that no longer fits moves to the nearest that does. Resolved
   geometry may be stored instead where that's cheaper (the city's regions are, for now).
7. **What can be derived isn't stored**: names, options, where a value came from, what holds from above.
8. **Generation is pure; drawing is separate.** No DOM or Three.js in generation (it runs in a worker).
   Renderers live in `scene/`. Fine detail is cosmetic and belongs in the shaders, not in the geometry.
   Geometry has a triangle budget.
9. **We're exploring.** Saved data isn't kept compatible: no versions and no migrations. Regenerate.

## As built

Checked against the code 2026-12-31. The words above are the target's; where the code uses others, they're
given here.

**The stages** (`src/stages/`, run by `src/pipeline/`) run in this order. Down to the sub-districts, and for the streets and
their furniture, a rule runs over the whole site; a sub-district's and a block's rules run for that piece alone:

| stage | divides | into | stored as |
|---|---|---|---|
| terrain | the site | regions, water | regions |
| districts | regions | districts | regions |
| arterials | districts, the river | superblocks, roads, bridges | regions |
| sub-districts | superblocks | sub-districts, the streets along their borders | regions |
| blocks | sub-districts | blocks, the streets between them | regions |
| lots | blocks | lots, open ground | regions |
| layout | lots | buildings' footprints, yards, drives, parking, … | regions, and each lot's answers (`data.layout`) |
| buildings | buildings | stories, walls, roofs, bays | each building's description (`data.building`), derived when drawn |
| streets | roads, across their width | lanes, parking, planting, sidewalks | each street piece's cross-sections (`data.sections`) and its junctions' answers (`data.junctions`), derived when drawn |
| street furniture | block sides (a street from one junction to the next, one side) | trees, lights, power poles, hydrants, bus shelters, benches, trash cans; signals and signs from each junction’s control | each district’s and street’s answers, and block sides’ exceptions (`data.furniture`), derived when drawn |

**Two kinds of piece.** In the city a piece is a `RegionNode`: a multipolygon with a height range, kept in
the saved tree. In a lot or a building it's a `Shape`: a convex polygon with a height range and what each
side faces, made while deriving and not kept. An L-shaped footprint is several convex shapes together
(`compound.ts`).

**Two ways of running rules.** Below the lot, each level in the library (`src/levels/`, `LEVELS`) has a
rule, and `derive` runs them from a starting level down, retrying when one refuses. Above it, a stage's
`run` does the work of its levels' rules for every piece at once.

**One kernel.** `levels/decide.ts` settles decisions for both: `derive` calls it for structures, and
`stages/kernel.ts` for the city's `region.elevation`, `district.type`, `subdistrict.step`, `block.zone`,
`lot.empty`, `lot.use` and a block's row. Each city piece draws from its own stream; a stage's geometry (cuts,
Voronoi seeds) draws from the stage's.

**What a user declares** is an override: a name, a value, and the ground point where it was made, which
finds its piece again after a regenerate (inside a building, a path of steps too: `story:2/wall:front`).
It's kept in a layer beside the tree. Where it doesn't hold, a toast says so.

**From the city into a structure**: everything declared on the way down to it, by whom and how far up
(`stages/declared.ts`), is given to its derivation. What a lot's use makes usual of its building (a school's size) is a default, not a
declaration: it comes first in that walk, so whatever a user declares replaces it.

## Where the code departs

Each item is fixed when its part is next reworked, unless it says otherwise.

**Decisions** (planned in `2026-12-27-decisions-inspector-design.md`)
- **Settings' defaults are listed with them**, in the stages' schemas, rather than being the rules' own.
- **Only heights, styles and a lot's footprint are reconciled so far.** Elsewhere each decision is settled in a fixed order, on its own. What's next,
  and in what order, is listed in `2026-12-28-reconciling-design.md`, "What else".
- **A drawn height may be one no whole number of stories reaches**, leaving up to 2 m of airspace over low buildings.
- **One style per building.** A wall or a floor may hold its own color and windows, but shops can't be in one
  style and the apartments above in another.
- **A declared name a form doesn't use doesn't limit the form**: a declared `roof.pitch` still allows a
  mansard, which has none. Whether it should is open.
- **The inspector doesn't say why an option isn't possible**, only that it isn't. A restriction's reason
  (`not in craftsman`) would have to come from the rule.

**The city**
- **An edit should redo only what really comes out different**, and give exactly what making the whole city again would. From
  a block's zone down it does. A value read higher up still runs the terrain through the blocks over the whole site, then
  keeps every block whose insides would be the same (`pipeline/blocks.ts`). Its sub-districts are divided again only where what they're
  handed changed. Two things make such edits reach further than they
  might: a new street can take a name and so rename others across the city, and the districts' cuts and the arterials' pairs still draw
  from one stream in turn, so a change to one can move those after it.
- **Refuse and retry only for rows**: the layout stage builds a lot that can't take its block's row without it, and gives up a
  row few of its lots can take. Elsewhere a stage that can't satisfy its rules repairs and counts it: the districts' overflows and
  repairs, the arterials' `localLoops`, `askew` and `extended`. Retries high in the city would redo whole
  subtrees, so they should stay near the bottom.
- **The city's rules down to its sub-districts are handed the whole city**, not just their piece's shape and what's declared above
  (`2026-12-28-own-rules-design.md`). A sub-district's and a block's are handed only that.
- **Facings are carried only from blocks to lots** (`blocks/sides.ts`): the rule that lays the streets says what each side of a block faces.
  Sub-districts and districts still look around for their roads and borders (`blocks/edges.ts`).
- **Nothing above a street's pieces hands them what they share** (`2026-12-28-streets-in-the-tree-design.md`). A street is one piece in each place it runs through, and
  keeps its own answers and those of its blocks, sides and junctions. But no piece stands for the whole street, so what's declared for it on one piece is looked up
  on the others, and what's drawn for it is kept on each. The streets' lines are still listed on the site.

**Buildings**
- **A building's shape is stored** (`data.building.shape`, most of `data.building`'s 14 MB), though its lot's answers rebuild it.
  It saves laying out the lot again to draw. Whether that's worth it is open.

**Accepted, not to be fixed**
- Terrain's heights are a climb over the whole site rather than cuts (principle 5): its kinds and grades are decisions, its heights follow.
- The editor steps through stages, not levels, and the pipeline counts them (`generatedThrough`).
- Random geometry (Voronoi seeds, cut positions) isn't made of decisions: the regions are stored, so it
  needn't be rebuilt.
- Shapes are convex, and anything else is several of them.

A single derivation from the parameters to a window isn't planned: stages leave a person a place to stop.
