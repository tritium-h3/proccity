# Building grammar refinements: attributes, choices, the derivation bench, wings — design

Approved by the owner 2026-12-06, with wings parked (see Decisions). Follows the building grammar
(`2026-12-05-building-grammar-design.md`). The owner, on seeing it built:

> I think this is way better, and much more what I had in mind. A couple of refinements:
> 1. I guess it's not necessarily true that context is entirely subtractive. I could imagine
>    something like a skybridge where subdivisions have to match up entrances (don't create this,
>    that was just an example)
> 2. To that end, I would like the UI to be more reflective of the shape-grammar subdividing
>    structure. To whit: maybe an actual tree on the right, and the current context on the left.
>    This would allow the dev (i.e. me) to explore more variants. Like, the model is called "gable"
>    house, but the roof type could be a rule, randomly chosen so that it could be instead a mansard
>    roof with various pitches.
> 3. Eventually I'd like to go beyond just a rectangular structure. I could imagine, for example,
>    the lot placement subdivision rules creating a T-shaped footprint, and the building stage
>    producing a cross-gable.

## Decisions (the owner, 2026-12-06)

- **Choices per rule**, "given the natural top-down structure".
- **Three roofs** (gable, hip, mansard): "we're doing MVP right now, so three is fine."
- **Wings and cross-gables are parked:** rectangular buildings for now. But look ahead: "structures
  are not necessarily going to be four-sided sheds; they'll have wings and flat corners, etc. … we
  shouldn't enforce a particular layout of parameters, and have a tree with an arbitrary arity."
  So, without building wings:
  - nothing in the grammar assumes four sides. Per-side values are arrays as long as the shape's
    sides, and a shape is any convex polygon (it already is). A footprint is a list of corners;
    only its check still asks for four, for now;
  - the parameter schema is a tree of any depth and arity: a choice has any number of
    alternatives, each with any parameters, including further choices;
  - the derivation tree has any arity, and the bench shows it whole.

## 1. Geometry divides; context is handed down

The tiling invariant stays: every operation's pieces tile their parent, and tests check it. What
changes is the claim that context only narrows. A rule may also **add** to its pieces' context
what it decides for them: a door between the house and its garage, on a side facing `inside`;
where both ends of a skybridge meet their buildings.

- **Attributes.** Every shape carries `attrs`, named values (number, string, boolean) that its
  pieces inherit unless a rule sets them again. It's the city's pattern (`resolveAttr`: own, then
  ancestors, then the template's parameter). Attributes replace the numeric `args`: the roof's
  eight numbers become `attrs.wallLine` and `attrs.overhang`, named and visible in the bench.
- **Sides are data a rule may extend:** a helper adds an entrance to a piece's side, `inside`
  sides included. An inside entrance means a way through between two parts of the structure.
- **Siblings agree through their parent.** Where two pieces must match (the skybridge's two
  doors), the rule that makes both decides the shared thing and hands it to each. Pieces never
  message each other, and nothing takes a second pass. Derivation stays a single pass from the top,
  and deterministic.
- The bench shows, for each node, which attributes and entrances it was handed by its parent, as
  distinct from those it inherited unchanged.

## 2. Choices are rules, and the choice is a parameter

- **A choice rule** lists alternatives with weights: `roof: choose({ gable: 3, hip: 2, mansard: 1 })`.
  Each alternative is an ordinary rule with parameters of its own (a mansard's lower and upper
  pitch and where it breaks).
- **Templates still never draw.** The choice is a parameter (`roof = 'mansard'`), so a description
  is still a template plus its parameters, never a seed. The weights are for whoever does draw:
  the bench's variants now, the buildings stage later.
- **Parameters belong to rules.** The schema becomes a tree that follows the rules (roof →
  mansard → its pitches). A description holds only the parameters its choices make active, and
  validation checks that.
- **A choice applies per rule, not per node:** every window of a house uses the same window rule.
  Letting nodes choose separately (a different dormer on each side) would need stable names for
  nodes in the tree. Deferred.
- **`gable-house` becomes `house`,** with its roof chosen from gable, hip and mansard (a true mansard,
  double-pitched on all four sides), each with its pitch parameters. No saved city stores template
  descriptions yet, so `gable-house` can simply be replaced.

## 3. The bench follows the derivation

- **Right: the derivation tree.** One node per shape, collapsible, with rule name, counts and
  triangles; choice nodes are marked with what they chose. Hovering a node outlines its shape, as
  now; clicking one selects it.
- **Left: the selected node's context.** Its sides (facing, distance), entrances and attributes,
  marking what its parent added. Below them are the parameters its rule reads, editable. On a
  choice node there's its alternative and a **Draw again** for that rule only.
- **The root is the description:** selecting it shows today's context editor, presets and
  footprint.
- **Variants:** the 12-up grid draws everything, as now, or only the selected rule's parameters
  (twelve roofs on the same house).
- **The URL keeps the selected node** along with everything else.

## 4. Wings: footprints beyond rectangles

- **A footprint becomes a polygon** whose corners are near 90° or 270° (rectangle, L, T, U,
  cross), with a context side per edge. Lot layout (step 2) will make them. Until then the bench
  gets presets for each shape, with sliders for their dimensions.
- **The first rule divides the footprint into wings,** convex quads, with a new operation
  `wings(shape)`: the main wing is the longest run, and the others attach to it. Sides between wings
  face `inside`. Below that rule, shapes are convex as now, and the envelope test (nothing built
  outside the footprint) applies to the polygon.
- **Each wing has its own roof.** A cross-gable is two gable wings: a side wing's ridge meets the
  main roof, at the same height or lower.
  - First, wing roofs **interpenetrate**. The side wing's roof runs to the main ridge, and the
    valleys form where the two roofs cross. It's robust and simple, at the cost of some triangles
    hidden inside the main roof.
  - Exact valleys come later, if the hidden triangles matter. That means clipping each roof against
    the planes of the roof it meets.

## Triangles (done, 2026-12-06)

A pass after derivation keeps only what can be seen, and the default house went from 1,168
triangles to 520. Back-to-back faces are dropped, and faces in one plane and colour merge into
their outline, with no new T-junctions. A test casts rays at both models and they must look the
same. Windows are now 400 of the 520 triangles. That's for a level-of-detail step once buildings
are in the city: far off, a window is paint on the wall, not a box.

## Order

1 (attributes) → 2 (choices, `house` with three roofs) → 3 (the bench) → 4 (wings, cross-gable).
1 and 2 change the template contract, so they come first. 3 is built on them. 4 can wait for lot
layout, or go first on the bench.

## Questions (answered above)

1. Choices per rule, as proposed, or per node from the start?
2. The first roofs: gable, hip and mansard? Also flat, or a gambrel (a mansard's double pitch on
   gable ends)?
3. Wings now, on the bench, or as part of lot layout (step 2)?
4. Cross-gables interpenetrating first, as proposed, or exact valleys from the start?

## As built (2026-12-06)

- **Attributes** are set with `add(rule, shape, attrs)` and read with `attr(key)` (own, ancestors,
  then the parameter). The house sets `setback` on its base and body, and `wallLine` and
  `overhangs` on its roof space.
- **Choice rules** are declared, `{ choose: 'roof' }`, not written as functions, so the bench knows
  them. The chosen rule gets the same shape.
- **The parameter tree** is the stages' field format, with a choice's options carrying `weight` and
  `params`. Keys are unique across the tree, so a description stays a flat map of the active ones.
- **`house` 1** is `gable-house` 4 with its roof a choice: weights gable 3, hip 2, mansard 1. The
  gable is unchanged: same fingerprint at defaults. Hip and mansard are closed solids from the eaves
  (soffit, fascia, slopes). On a party side they don't overhang. The mansard's break is lowered where
  the house is too narrow to leave an upper roof. `storeys` became `stories`, and the roof's color is
  `roofColor`, since `roof` is now the choice.
- **The bench:** the derivation tree on the right, the selected node on the left. The root is the
  description; any other node shows its piece, sides, entrances, attributes (set here or inherited)
  and its rule's parameters. Choice nodes have Draw again and Variants of this. The URL keeps the
  node (`n`) and the varied choice (`vary`).
- **Not built:** showing which entrances a parent added (attributes are shown; entrances are listed
  per side).
