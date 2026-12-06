# Decisions: one channel, made at the lowest level — design

Draft, 2026-12-06, for the owner's review. It revises the building grammar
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

### Decisions are computed from context, then stored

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

- **`house`** decides what the whole structure shares:
  - `ridge`, along or across side 1: candidates from the context. A ridge parallel to the
    street-facing side and along the longer side weighs more. Party walls must be gable ends, so with
    a party wall the ridge runs across it.
  - `overhang`, 0–0.8 m (0 where a side is built to the sidewalk).
  - `wall`, the wall color (the walls and the gable ends).
  - `body`, the body's height: candidates are heights the body can divide into 1–3 stories of
    2.6–3.6 m, leaving the roof space at least the lowest roof it allows.

  Then it computes the setback (eaves and steps, none against a party wall). It splits by height into
  base (plinth), body and roof space, handing the setback to base and body, and the wall line and
  overhangs to the roof space.
- **`base`**: foundation and steps, as now. Nothing to decide.
- **`body`** decides `stories` (the counts whose story height falls within 2.6–3.6 m: 24 ft gives 3 × 8
  or 2 × 12) and `windows`, the window style every wall uses (MVP: narrow or wide, with its width and
  spacing). Story height follows: body height ÷ stories, an attribute. It sets back, then splits into
  stories.
- **`story`**: shell into walls, as now.
- **`wall`**: computes its bays from its length, facing, entrances and the inherited window style.
  Nothing stored.
- **`roof`** (the roof space) decides `form`: gable, hip or mansard, by weight, among those that fit.
  Any party wall leaves only gable, and a space too low for a mansard's break leaves it out. It also
  decides `color`, which all the roof's parts share.
- **`gable`**, **`hip`**: decide `pitch`, 15–50° (hip 15–40°), capped so the ridge stays within the
  space. Above that, the space is left void.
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

## Questions for the owner

1. The house's shared decisions (ridge, overhang, wall color, the body's height). Are those the right
   things to decide at the top of the house, or should some sit lower?
2. Is "nearest candidate, marked adjusted" right for a stored value that no longer fits? The other
   way would be to refuse until the user fixes it.
