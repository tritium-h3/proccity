# Levels, not templates: one grammar of design decisions — design

Approved by the owner 2026-12-06 ("Let's do this now"). It revises `2026-12-06-decisions-design.md` (decisions stay, templates go) and
settles the two questions that spec left open about decisions made from above.

## Why

The owner (2026-12-06), after the decisions model was merged:

> I think it'd make sense to extend them to the rest of the shape grammar. For example, a dense town
> lot will decide whether the lots in it are townhomes, and if so, what the setback, building height,
> roof type and pitch are. [...] a decision can be made at any level higher than it's needed, and that
> will always override decisions computed lower down.

and then:

> I think we should do away with templates entirely. We don't have "templates," just design decisions.
> I think our naming convention should be two-stage:
> a. A "level," like `roof` or `window-bay`. There will be a lot more possible levels than will be
> used in any given tree: for example, we might have commercial levels like `storefront` or `awning`
> that will remain unused for residential buildings.
> b. A "value" like `pitch` or `story-height` or `window-width`. These will have meaning for the level.
> The name of a decision would be named with the level *where it's used*, like `roof.pitch` or
> `body.story-height`.
>
> I agree, refuse and retry. Refusals can cascade up the tree to cause reconsiderations all the way
> up, if the rules don't allow for any working configuration. A lot can always be empty as a fallback.

A template was a closed box: its rules, its version and its decisions. A block can't mandate a roof
pitch inside one, and two templates can't share a `roof`. Without templates the grammar is a single
library of levels, and a tree uses whichever levels its rules reach.

## The model

### Levels

- **A level is a named rule** (`house`, `body`, `story`, `wall`, `window-bay`, `roof`, `barrier`,
  later `lot`, `storefront`, `awning`). All levels live in one library. The library holds many more
  levels than any one tree uses.
- **A choice level's forms belong to it.** `roof` chooses `form` (gable, hip, mansard). Each form is
  the roof level's rule for that form, not a level of its own, so their decisions are all `roof.*`. A
  mandate of `roof.pitch` holds whichever form is chosen.
- **Building type is the level a parent hands a volume to.** Lot layout adds `house` or `barrier`
  pieces as it adds any child. Until lot layout exists, the bench picks the starting level.
- `void` stays the empty piece.

### Names: the level where a decision is used

- **A decision is named `level.value`, where `level` is the level that uses it**: `roof.pitch`,
  `body.story-height`, `wall.color`, `window-bay.width`.
- **The name says what a decision controls. Where it's made is separate:**
  - **by default, at the lowest level that contains every piece that must agree on it.** Every wall of
    a house shows the same color, so `wall.color` is made at the body. A roof's pitch concerns only
    the roof, so `roof.pitch` is made at the roof.
  - **any level above may make it instead, and a decision made above always wins** (a mandate). A
    subdivision makes `house.style`, and a dense block makes `house.setback` and `roof.pitch` for its
    townhomes.
- **The same call does both.** `kit.decide('roof.pitch', candidates)`: the rule proposes its
  candidates, then the interpreter takes, in order:
  1. **a decision made above** (an ancestor already made this name): used as it is. **If it isn't
     among this piece's candidates, the piece refuses.** A mandate is never adjusted;
  2. a stored value (rebuilding): used if it fits, else the nearest candidate, marked adjusted, as now;
  3. a draw from the caller's stream, else the fallback.
- A decision is an attribute under its full name. **Computed attributes follow the same names** (the
  house's `body.setback`) but are never stored.

### Refuse and retry

- **A piece that refuses sends the refusal to its parent, which reconsiders:** it makes its own
  decisions again, excluding the combinations already tried, and derives its children again. A parent
  that has nothing left to try (or made no decisions) refuses in turn. So a refusal climbs until some
  level finds a working configuration.
- **A mandate holds below its maker.** A level below can't change a decision made above, so the
  refusal climbs to the level that made it.
- **The fallback at the top is an empty lot.** Every tree ends in something buildable, which is
  nothing at worst.
- **Bounds.** Each piece tries its candidates in draw order without repeats: a list is tried in full,
  and a range up to a few values (6, say). The derivation's shape cap still bounds the total. Rules
  still filter their candidates by what visibly fits (the house only offers the styles that stand in
  its volume). Retrying is for what a rule can't foresee, not a replacement for proposing sensible
  candidates.
- **Determinism.** Retries use the same stream in order, so a draw is repeatable. Without a stream,
  retries walk the candidates in weight order. The stored decisions are the configuration that worked,
  so a rebuild replays them without searching, unless the context has changed.
- **Which decisions change on a retry:** all of the reconsidering piece's own decisions together.
  Finding which decision a refusal was really about (a refusal naming what it needed) can come later.

### What a description is

`{start, footprint, context, height, decisions}`. `start` is the starting level, and `decisions` are
keyed by full name. There are no versions. While the grammar is explored, saved data isn't kept
compatible: cities are regenerated.

**One value per name per tree, for now.** The owner's mixed-use building (a commercial body below and
a residential one above, each with its own `wall.color`) would need two makers of one name, so names
would need a scope. That comes with the first tree that needs it.

## The house, renamed

| was | now | made at |
|---|---|---|
| `house.style` | `house.style` | house |
| `house.overhang` | `house.overhang` | house |
| `body.ridge` | `roof.ridge` | body (the story count depends on the roof's room) |
| `body.stories` | `body.stories` | body |
| `body.storyHeight` | `body.story-height` | body |
| `body.wall` | `wall.color` | body |
| `body.windows` | `wall.window-style` | body |
| `roof.color` | `roof.color` | roof |
| `roof.form` | `roof.form` | roof |
| `gable.pitch`, `hip.pitch` | `roof.pitch` | roof |
| `mansard.lower`, `.break`, `.upper` | `roof.lower-pitch`, `roof.break`, `roof.upper-pitch` | roof |
| `massing.color` | `massing.color` | massing |
| `barrier.kind`, `.height`, `.wood` | the same | barrier |

`roof.ridge` is used by the roof, but the body makes it by default, because the body needs to know how
much room the roof takes before it can count stories. This is the first case of a decision made above
where it's used, and it works through the same channel.

## Code

- `src/templates/` becomes `src/levels/`: `library.ts` (every level by name), `house.ts` (its levels
  and the style table), `barrier.ts`, `massing.ts`. The `Template` type goes. A start level carries the
  bench's sample lot and ranges and its title. `registry.ts` checks descriptions.
- `derive.ts`: `derive(start, input)`. `decide` with the order above. Retry on a child's refusal,
  bounded. `Refusal` records the level and the reason, and the bench shows the refusal that reached the
  top (or the empty lot).
- Fingerprints per start level, as a check that output changes only on purpose.
- The bench: "Template" becomes "Start". A decision made above shows in the using piece's panel,
  read-only, with "made by …" and a link to its maker. The lot's table lists name, value and maker.

## Testing

- Names: every stored key is `level.value` with a known level.
- Mandates: a value made above wins over the stored value and the draw. A mandate that doesn't fit
  makes the piece refuse, and its maker retries.
- Retry: a piece that always refuses below one candidate leads its parent to another. With no working
  configuration the derivation ends empty, without throwing. Retries are bounded (count the attempts).
- Replay, determinism, tiling, shells, envelope, compaction and fingerprints as now.

## Questions for the owner (answered)

1. Versions: none. The owner: "We're currently exploring. Remember that we do *NOT* need to prioritize
   existing data, we can change anything and everything without worrying about existing data. We can
   regenerate everything, it's fine."
2. Order: the restructure now, on today's house, and lot layout after it.

## As built (2026-12-06)

- `src/templates/` became `src/levels/`:
  - `library.ts`: `LEVELS`, merged from each file's levels (a name defined twice throws), and `STARTS`;
  - `descriptions.ts`: `checkDescription`, `buildDescription`;
  - `house.ts`, `massing.ts`, `barrier.ts`: each exports its levels and its start.
- `derive(start, input, levels = LEVELS)`:
  - `decide` checks the name (`level.value`, a known level), then takes a decision made above (or
    refuses), the value made by a sibling of the same level, the stored value (nearest if it no longer
    fits), a draw, or the fallback.
  - A piece's options for each decision are fixed on its first attempt, keyed by call index, name,
    candidates and stored value: the first option, then the rest (by weight, or drawn without repeats;
    a range at up to 6 values).
  - A refusal from below rolls back the drawing, the decisions and the shape count. The piece then
    takes the next configuration (an odometer with the first decision fastest), up to `MAX_ATTEMPTS` =
    12, and otherwise rethrows the refusal. `MAX_WORK` caps the shapes expanded overall.
  - Nodes record `attempts`. `makerOf(node, name)` finds where a decision made above was made.
- The house's decisions were renamed as in the table, with its computed attributes `house.setback`,
  `house.wall-line` and `house.overhangs`. Gable, hip and mansard are the `roof` level's forms. The
  models are unchanged: the fingerprints match the old house 2, massing 3 and barrier 3.
- Tests cover names, mandates over stored values and draws, a mandate that doesn't fit, retries,
  refusals climbing two levels, the attempt bound, a subdivision mandating `house.style`, and a block
  mandating `roof.pitch` (a mansard, having no `roof.pitch`, is free of it; a gable or a hip at 40°
  leads to colonial).
- The bench: "Start" instead of "Template", and `start` in the URL.
  - The lot's table says where each decision was made when that isn't its own level (`roof.ridge`,
    `wall.color` and `wall.window-style` at body).
  - A node shows decisions made above with a link to their maker, and how many configurations it
    tried (also `↻n` in the tree).
