# Decisions: one channel, made at the lowest level — design

Approved by the owner 2026-12-06 ("Perfect. Go for it!": the four styles, and overhang at the house). It revises the building grammar
(`2026-12-05-building-grammar-design.md`) and replaces the parameter tree of
`2026-12-06-grammar-refinements-design.md`. Choice rules, attributes and the derivation bench stay.

## Why

As built, a rule reads two things: attributes handed down the tree, and the description's global
parameters, which any rule may read. So where a decision is made means nothing: story height is used
at the top to size the body, and the body reads it again to divide itself. The owner:

> What I want is only one channel. I want decisions to be made at the lowest level possible and
> then passed down. In general, layout should not be done at the top level; I want to lean into the
> shape grammar as much as possible. For example, storey height should be determined at the body
> level and then used to split the body into stories. Things that are shared at a lower level, for
> example: a house should have a common window style, so therefore window style should be made at
> the body level and then used when building the windows in their bays.

and, refining it:

> I think decisions should mostly be computed from their context, and then stored. Maybe in the
> future, the user could tweak them.
>
> I think it's possible to keep things within a fixed height. Like, if the body is 24 feet, the body
> rules could choose either 3 8-foot stories or 2 12-foot stories.
>
> The roof doesn't need to fill its entire volume. It can, but we have the freedom to leave voids.
>
> There is an effective parameter list: the context at the top level of the tree. This will include
> things decided at the lot-layout level and above, including building type, footprint and total
> volume (and shape).

## The model

### The top-level context is the input

A template is given a context, not a parameter list. It's whatever lot layout and the stages above
decided:
- **building type**: the template;
- **footprint and total volume**: the footprint polygon (any shape; four corners for now) and the
  height the structure may use;
- **sides and entrances**: each side's facing and distance, and the entrances, as now;
- later, anything else decided above: the zone, the district's style.

`plinth` (how far the ground falls) is still a build input from the terrain, not stored.

### Every rule divides a fixed volume

A rule is handed a volume of known size and divides it, as every stage of the city does. Nothing
grows. A rule decides *how* to divide what it's given (24 ft of body: three 8 ft stories or two
12 ft), never how big it is.

**A piece may leave voids.** A roof given a roof space needn't fill it. Its pitch is its own
decision, limited only by fitting within the space. The envelope is a ceiling, not a mold.

### One channel: decisions are attributes

- **A decision is an attribute** of the piece whose rule made it, visible to that piece and every
  piece below. There are no global parameters: `kit.params` goes, `kit.attr` stays. The top-level
  context is the root's attributes.
- **A decision sits at the lowest piece containing everything that uses it.** Window style is used by
  every wall of a house, so the body decides it. Overhang is used by the body (how far its walls stand
  in) and by the roof, so the house decides it. Where a decision lands says what has to match.
- **A rule may also compute attributes** for its pieces from what it was given, as now (the house's
  setback, the roof space's wall line). A computation that involves no choice is never stored: a
  wall's window count follows from its length, its facing and the window style.

### General decisions high, refined lower down

The owner (2026-12-06):

> I want general decisions to be made at high level, and refined at lower levels. For example, maybe
> at the house level we decide "southwestern style" and that gets refined lower down. At the body
> level that might choose from a range of wall colors, and at the roof level that might choose from a
> range of roof types.

- **A general decision doesn't pick the detail. It narrows what the rules below choose from.** The
  house decides a style. The style gives the body a range of wall colors and the roof a few roof forms
  and a range of pitches. Each of those rules still decides for itself, among fewer candidates or with
  different weights.
- It's the same channel: the style is an attribute, and a lower rule computes its candidates from its
  inherited attributes as from the rest of its context. A **style table** (data in the template, like
  the districts' neighbor table) says what each style allows each decision below it.
- Refinement can go on down. A roof form narrows its pitches, and a window style narrows the trim.

### Candidates, and who picks

- **A rule proposes candidates** from its piece's context and what it inherited, each with a weight:
  a list of values, or a range on steps. For a 7.2 m body, one story would be 7.2 m and three
  2.4 m, both outside 2.6–3.6 m, so the body's only candidate is two stories of 3.6 m. A rule with no candidate
  **refuses**, saying why, and the bench shows which rule refused.
- **The rule never picks.** The interpreter does, through `kit.decide(key, candidates)`:
  - **generating:** a draw by the weights from a random stream the caller supplies (the buildings
    stage, the bench's variants). The draw is recorded in the description;
  - **rebuilding:** the stored value. **A stored value that no longer fits** (a tweak above changed
    the context) is replaced by the nearest candidate (for a list, the first by weight), and the bench
    marks it adjusted.
- **A description is the top-level context plus the decisions,** keyed by rule and name
  (`body.stories`, `roof.form`): still everything needed to rebuild, never a seed. It holds only the
  decisions the derivation actually reached (a hip roof stores no gable pitch). This replaces the
  parameter tree's "active parameters".
- **Decisions are stored per rule** (the owner's choice, 2026-12-06). A rule used in many places
  (every wall) stores one value for a key, and each instance checks it against its own candidates.
  Per-piece decisions would need stable names for pieces: deferred.
- **User tweaks, later,** are overrides of stored decisions; everything below recomputes where its
  own stored values no longer fit, as overrides do in the city.

### What goes

- The template's parameter list (`params`), its `height(input)`, `size(params)` and `validate()`.
  The total volume is an input. A rule that can't divide what it's given refuses. The bench's
  footprint sliders get fixed ranges per building type.
- The parameter tree (`params.ts`) as a schema. Its weighted alternatives live on as candidates;
  choice rules stay (`{ choose }` becomes a decision named `form` on the choice rule's piece).

## The house, rule by rule

The input: footprint, sides, entrances, height `H` (ground floor to the top of the envelope), plinth.
The house now splits into base and body only. **The body is everything above the plinth, roof space
included,** so that everything painted the wall color (the walls and the gable ends) is under the
body, which decides it.

- **`house`** makes the general decision, and what the base and the body must share:
  - `style`, weighted by the context (later by the district and the zone). The MVP's styles, with what
    each allows below:

    | style | walls | roof forms | pitch | overhang | stories |
    |---|---|---|---|---|---|
    | colonial | white, cream, blue, gray | gable (hip) | 35–45° | 0.2–0.4 m | 2–3 |
    | craftsman | sage, brown, cream | gable, hip | 25–35° | 0.5–0.8 m | 1–2 |
    | second empire | gray, cream, red | mansard | per the mansard | 0.2–0.4 m | 2–3 |
    | southwestern | adobe, sand, terracotta | hip (gable), low | 12–20° | 0.1–0.3 m | 1–2 |

    Southwestern really wants a flat roof with a parapet. That would be a fourth roof form, after the
    MVP.
  - `overhang`, within the style's range (0 where a side is built to the sidewalk). It sets how far
    the walls stand in, which both the base (the foundation under the walls, the steps) and the body
    need, so the house decides it. The house computes the setback from it and the context (steps,
    party walls), and hands it to base and body.
- **`base`**: foundation and steps, as now. Nothing to decide.
- **`body`** (everything above the plinth) decides what all its walls and its roof share:
  - `stories`, 1–3 as the style allows, and how much of its height they take. Each story is
    2.6–3.6 m (24 ft gives 3 × 8 or 2 × 12), leaving the roof space at least the lowest roof the style
    allows;
  - `wall`, the wall color, from the style's range;
  - `windows`, the window style every wall uses (MVP: narrow or wide, with its width and spacing);
  - `ridge`, along or across side 1. A ridge parallel to the street-facing side and along the longer
    side weighs more. Party walls must be gable ends, so with a party wall the ridge runs across it.

  It sets back, then splits by height into its stories (story height an attribute) and the roof
  space.
- **`story`**: shell into walls, as now.
- **`wall`**: computes its bays from its length, facing, entrances and the inherited window style.
  Nothing stored.
- **`roof`** (the roof space) decides `form` from the style's roof forms, among those that fit. Any
  party wall leaves only gable, and a space too low for a mansard's break leaves it out. It also decides
  `color`, which all the roof's parts share.
- **`gable`**, **`hip`**: decide `pitch` within the style's range, capped so the ridge stays within
  the space. Above that, the space is left void. The gable's end walls take the body's wall color.
- **`mansard`**: decides `break` (1.6–3.4 m), `lower` (55–80°) and `upper` (10–35°), each capped by
  what fits.

## The bench

- **The root** is the top-level context: building type, footprint (shape and size), height, plinth,
  sides and entrances, with the presets.
- **Any other node** shows its piece, sides, entrances and attributes, as now, plus **the decisions
  its rule made**: each with its candidates and editable (an edit is a stored value; one that no
  longer fits shows as adjusted). **Draw again** redraws that node's decisions and everything below.
- **Variants:** twelve draws of the whole house, or of the selected node's subtree only (twelve roofs
  on the same body).
- The URL keeps the context and the decisions.

## Testing

- **Replay:** generating with a stream and rebuilding from the recorded decisions give the same model.
- **Stored values that no longer fit** come back as the nearest candidate (the body's height changed
  under a stored story count).
- **Refusals:** a house in too low a volume refuses, and names the rule.
- Tiling, closed shells, drawing within each piece, the envelope (nothing outside the footprint or
  above `H`), compaction and fingerprints as now. Fingerprints pin the rebuild from fixed decisions.

## Questions for the owner (answered)

1. The four styles and their ranges in the table: accepted for the MVP.
2. Overhang stays at the house: accepted.
3. A stored value that no longer fits falls back to the nearest candidate and is marked adjusted.

## Looking ahead

The owner (2026-12-06):

> In the future, this will lead to other subdivisions. Like we can have a split between the commercial
> and residential parts of a multi-use buildings, and we can have different styles above and below,
> while still ensuring that they fit. But that's a future problem.

The model already allows for this. A mixed-use building's top rule splits by height into a commercial
part and a residential part, and each part decides its own style, so the styles can differ above and
below. What has to match is decided at the lowest piece containing both parts, and both read it: the
wall line, the structural grid, where the stairs come up. That is the same rule that put overhang at
the house.

### Decisions from above (the owner, 2026-12-06)

> I really like the decisions we've made here, and I think it'd make sense to extend them to the rest
> of the shape grammar. For example, a dense town lot will decide whether the lots in it are townhomes,
> and if so, what the setback, building height, roof type and pitch are.
>
> I think we need to make the principle that a decision can be made at any level higher than it's
> needed, and that will always override decisions computed lower down. This will also allow us to have
> things like (e.g.) a suburban subdivision with a mandated house style.

**The principle: a decision is made at the lowest level that needs it by default, but any level above
may make it instead, and a decision made above always wins.** The lower rule still proposes its
candidates, but when an ancestor has decided the key, the ancestor's value is used, not a draw and not
a stored lower value. This holds across the whole grammar, from blocks and lot layout down to the
bays. To settle when lot layout (step 2) is designed:
- **Shared names.** Decisions are keyed `rule.key` within one template today. A block that mandates a
  style or a roof pitch needs names the templates below recognize, such as `style` or `roof.pitch`.
- **A mandate that doesn't fit.** Should the piece refuse, or adjust to the nearest candidate as a
  stored value does? A mandate is stronger than a stored value, so refusing (and the level above
  choosing again) may be the right answer.

## As built (2026-12-06)

- `types.ts`: `Candidates` (a weighted list, or `{min, max, step, fallback}`), `Decisions`,
  `BuildInput` (footprint, context, `height`, plinth, `decisions`, optional `rng`). The kit has
  `decide` and `refuse` and no `params`. A choice rule is `{ choose(shape, kit) }`, which returns
  the candidates for its `form`. A `Description` is `{template, version, footprint, context, height,
  decisions}`.
- `derive.ts`: `decide` takes the value already made for `rule.key` in this derivation, else the
  stored value. A value that fits is kept. One that doesn't becomes the nearest candidate (adjusted).
  With nothing stored, the value is drawn from `rng`, else it's the fallback (the heaviest value, or
  the range's `fallback`, or its middle step). `Refusal(rule, reason)`. The derivation returns the
  decisions it actually made.
- `params.ts` is gone, along with each template's `params`, `height()`, `size()` and `validate()`.
  Templates declare a `sample` size and fixed `ranges` for the bench.
- `house` v2:
  - house → base and body. The house decides `style` among the styles that stand in the volume, then
    `overhang`.
  - body decides `ridge`, `stories`, `storyHeight` (2.6–3.6 m on 0.1 m steps, fitting the room left
    above the lowest roof), `wall` and `windows`.
  - roof (a choice) decides `color` and `form`. gable and hip decide `pitch`; mansard decides
    `lower`, `break` and `upper`.
  - Candidates are filtered by what fits. A low or wide volume picks a style that fits rather than
    refusing. Two adjacent party walls refuse.
  - The `STYLES` table is at the top of `house.ts`.
- `massing` v3 decides `color`. `barrier` v3 decides `kind`, `height` and `wood`, and refuses
  anything that isn't a long, thin strip.
- Bench:
  - the root shows the lot and the context, a table of every decision, Draw everything and
    Fallbacks;
  - a node shows its decisions, each editable among its candidates, with Draw again and Variants of
    this (twelve draws of that subtree);
  - a refusal shows the rule and its reason;
  - the URL carries `dec`, `h`, `n` and `vary`.
