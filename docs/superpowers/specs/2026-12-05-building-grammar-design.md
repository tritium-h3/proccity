# Building grammar — design

Agreed in outline with the owner on 2026-12-05, revised the same day (faces are volumes; one
context, narrowed at every split; facings name the street category). It replaces step 1's monolithic templates with a
shape grammar that carries the city's grammar on down, from a structure's footprint to its windows
and doors. It's called step 1b, but the plan is a guide, not a contract (the owner: "a voyage of
exploration").

## Why

Every stage of proccity divides a region into children and hands each its context: site →
terrain → districts → … → lots. Step 1's templates broke that at the point where the grammar
matters most. A template was one function from a description to triangles, and its sides had a
single role each (`front`, `approach`, `interior`, `rear`). The owner:

> It feels like we're getting away from the shape grammar model, right at the point where it's
> most developed. We should be passing down a context, but we should be specifically subdividing
> the overall object.

A role is a conclusion. What a building needs are the facts behind it: what each side faces and
how far, and where people and vehicles come in. With those, each piece can decide for itself, and
a corner building or a tower with four streets around it needs no special case.

### Influences (the owner's)

- **Manor Lords:** a block is divided into lots, each gets a main building, an outbuilding if
  there's room, then decorations around it. The villages come out organic and pleasant.
- **City-State Metropolis** (demos): lots, then sub-lot footprints drawn by the user or generated,
  then the structures. It looks realistic.
- **Placemaker** (Cities: Skylines 2): one shape grammar from houses to parks to whole
  neighborhoods.

The lesson we take: **one grammar from the lot down, each rule dividing its shape and passing on
the context its pieces need.** Footprints are a layer of their own between lot and building, one a
user might later draw or edit. Variety comes from rules reacting to context, not from placing
things by hand.

## Decisions (the owner, 2026-12-05)

- **Faces are subdivisions like any other, with volume.** A face is a piece of the structure's
  volume, and its insets and extrusions stay inside it. Its context is a subset of the whole
  structure's. That lets, for example, a ground-floor shop and the flats above be specified entirely
  separately: split by height first, and each part gets its own rules and its own share of the
  context.
- **What a side faces, and how far, is one field**, its kind naming the street's category:
  `open`, `neighbor`, `street-A`, `street-C`, `street-L`. **A party wall is a `neighbor` at
  distance 0** (the owner: "never as fun as they sound").
- **Neighbors are known only by the lot line** (option 1 of three). A lot doesn't know where the
  neighbor's building stands, so each lot stays independent and can be laid out on its own,
  lazily if we choose. What lies beyond the line is implied by zoning: in a town core both sides
  build to the line, so they're neighbors at 0.
- **Entrances are in absolute meters along their side, each with a left and a right edge.** Any
  number may be main.
- **No required front.** A building can face any number of streets. The main entrance(s) mark
  what a front used to mean, and the address belongs to the lot.
- **Subdivision is chosen from the facings and entrances on every side**, and each piece gets the
  part of the context relevant to it.

## Goals

### One kind of shape: the volume

Every shape is a **volume**: a quad (corners 85–95°, as before; a mitred end may be a trapezoid,
below) and a height range in meters above the ground floor. It's a slab, like every region in the
city. There is no separate face shape. A wall, a bay, a story, a shopfront and a roof are all
volumes, told apart by the rule that made them.

**The footprint is the envelope: nothing is built outside it.** Eaves, bay windows, porches and
balconies all stay within the footprint's volume. A template that wants room for them sets its wall
line inside the footprint and builds out into the room it left. Lot layout can then treat a
footprint as the structure's true extent, and step 1's `reach` goes away.

### Context

One type, carried by every volume:

```ts
type Facing = 'open' | 'neighbor' | 'street-A' | 'street-C' | 'street-L' | 'inside';

interface Context {
  /** per side of this volume (side i runs from corner i to i + 1): what it faces, and how far */
  sides: { facing: Facing; distance: number }[];
  /** entrances on this volume's sides: in m along the side from its first corner, seen from
   *  outside; at a height range above the ground floor */
  entrances: { side: number; left: number; right: number; low: number; high: number;
    kind: 'pedestrian' | 'vehicle' | 'service'; main: boolean }[];
}
```

- **`street-*`**: a street of that category lies beyond. `distance` is the yard between, and 0 means
  built to the sidewalk.
- **`neighbor`**: another lot, `distance` to the lot line. At 0 it's a party wall (a building
  assumed against it): blank.
- **`open`**: open ground, water or the site's edge.
- **`inside`**: another part of the same structure. Only pieces made by splits have such sides:
  the inner side of a wall, the end of a bay against the next.
- **A yard is a distance, not a kind.** A house whose front faces a street across 6 m of lawn faces
  `street-L` at 6. A back wall 15 m from the rear lot line faces `neighbor` at 15. What lies
  between is the lot's own ground, laid out by lot layout (step 2) as its own sections.
- **Entrances have a height range,** so a split by height hands them only to the part they're in. A
  shop door goes to the ground floor, and the flats above see none unless they have their own (an
  outside stair's landing).

**Every operation narrows the context for its pieces.** A piece inherits the facings of the sides
it shares with its parent, faces `inside` where it meets a sibling, and keeps only the entrances
on its own sides and within its span and height, shifted into its own measures (absolute meters
make that a subtraction).

### Rules and the interpreter

- **A rule** is a named function `(volume, context, params) →` either children (each a rule name,
  a volume and a context) or terminal geometry.
- **The interpreter** expands from the template's first rule until only terminals remain, emitting
  geometry through the existing mesh builder (`ModelBuilder`, frames, boxes).
- **The derivation is kept:** a tree of which rule made which volume. The bench shows it, and tests
  read it.

### Operations

All of these divide a volume into pieces that tile it:
- **`splitHeight(v, sizes)`**: stories, a podium and the floors above, a roof's space. Sizes are
  meters or relative weights, the city grammar's `Size` (`'1r'`), sharing its `resolveSizes`.
- **`splitAlong(v, side, sizes, keep)`**: pieces side by side along one of its sides (bays, units
  of a row). `keep` lists spans no split may cut through, an entrance's left to right, so a door
  bay always holds its whole entrance.
- **`shell(v, depth)`**: a ring of four **wall volumes**, each `depth` deep along its side, around
  an inner volume. The walls are mitred at the corners (trapezoids), so they tile with no overlap
  and every corner belongs to both walls equally. Each wall's outer side faces what the parent's
  side faced. Its inner side and ends face `inside`. This is what a face is: a wall volume, with the
  side's context.
- **`inset(v, side, depth)`**: the volume split into what's set back from a side and the space in
  front of it. The space in front is left empty (a recess, a porch, a balcony's room) or given to
  a rule.
- **`extrude`** is the reverse, and needs no operation of its own: a rule makes the projecting part
  out of room it inset first. A bay window is a wall volume inset to its wall line, with the bay
  built into the space in front.
- **Roofs** (terminal): `gable(v, ridge, pitch)` and `flat(v, parapet)`, each filling the volume it's
  given, eaves included.

**The subtractive invariant holds inside buildings:** every operation's pieces tile what they came
from. Tests check it on the derivation, as `checkPartition` does for the city. A terminal's geometry
stays within its volume.

### Templates

A template becomes a parameter schema, `size`, `validate`, its rules and its first rule. A stored
description is `{ template, version, params, footprint, context }`: still a template plus
parameters, never a seed.

- **`gable-house`** (version 3), rebuilt as rules:
  - house → `splitHeight`: foundation (the plinth), stories, roof space;
  - story → `shell`: its walls (and an inner volume, empty for now);
  - wall, by what it faces: `neighbor` at 0 → blank; `neighbor` closer than about 2 m → few, small
    windows; otherwise `splitAlong` into window bays, with door bays at its entrances (main ones get
    a surround; a vehicle entrance becomes a garage door);
  - bay → window, door or plain wall, each inset within the bay's volume;
  - roof space → gable, its eaves within the footprint (the walls stand in from it by the overhang).
- **`massing`** and **`barrier`** become one-rule grammars, their output unchanged where it can be.

### The bench

- **A context editor** replaces the four role dropdowns: for each side, its facing and distance;
  and a list of entrances (side, left, right, heights, kind, main).
- **Presets** to set them up quickly: suburban house on a street, corner lot, town-core row
  (neighbors at 0 on both sides), rural.
- **Lot drawing follows the context:** a street of its category at its distance on street sides, a
  lot line on neighbor sides, a neighboring building against neighbors at 0, entrances marked on
  the ground.
- **The derivation tree in the panel:** rule names and counts. Hovering one outlines its volumes in
  the view.
- **Everything in the URL**, as before.

## Non-goals

- Lot layout and the lot sections stage (next: they'll produce footprints with these contexts).
- Anything in the city.
- Neighbors' actual buildings (by decision).
- Footprints other than quads; roofs other than gable and flat.
- Interiors.
- LOD, instancing, the user's editor in the inspector.

## Anti-goals

- A rule that reads anything but its shape, context and parameters.
- A split whose pieces don't tile its shape.
- Randomness inside the grammar: the generator draws parameter values; the grammar only reads them.
- An entrance cut in two.

## Testing

- **Everything step 1 tests, kept:** determinism, closed and outward shells, bounds, fingerprints,
  descriptions refused with a reason.
- **Tiling:** every operation in every derivation tiles its parent, `shell`'s mitred walls
  included. Every terminal's geometry stays within its volume, so a model stays within its
  footprint (no more `reach`).
- **Context:** entrances reach the piece that holds them, shifted correctly, and only the story
  whose heights hold them. Splits never cut an entrance. Pieces face `inside` exactly where they
  meet a sibling. A wall facing a neighbor at 0 has no openings, and every entrance has an
  opening.
- **The gable house's behavior:** door bays where entrances are, none elsewhere; a corner lot
  gives finished facades on both street sides; a town-core row has blank side walls.
- **Descriptions:** contexts are checked: four sides, none `inside` (that's only for pieces), no
  negative distance, entrances within their side and height, none overlapping another.

## As built (2026-12-05)

Where the implementation went its own way, and why:

- **Shapes are convex polygons, not quads.** A cut square to a wall's side near a mitered corner
  leaves a triangle or a pentagon. Footprints are still quads.
- **Rules take numeric arguments** (`add(rule, shape, args)`, like CGA's `Roof(h)`). The roof
  needs to know how far the walls stand in, and the walls' context alone can't tell it.
- **`setback`** joins `shell`: the same mitered ring, but the core keeps the parent's facings
  (farther by the depth) and its entrances, carried straight across. The gable house sets back from
  its footprint by the eaves' room, or by its steps on a side with a ground-floor door when the
  ground falls. Against a party wall it doesn't set back, and nothing overhangs.
- **A height piece also keeps the entrances that start at its top**, because they're reached
  across it. That's how the foundation knows where the steps go.
- **No windows within 1 m of a neighbor, half as many within 2.5 m.** A party wall is the 0 m
  case. It needs a range rather than a test for 0, because the walls stand a little in from the
  lot line.
- **Walls have a thin air layer in front** (6 cm) that trims, glass and doors stand out into, so
  they stay inside their bay.
- **Known limits:** a garage door on falling ground stands above the ground (a driveway or ramp
  belongs to lot layout). Bays are separate closed prisms, so faint seams can show where they meet,
  and the coincident inner faces cost triangles. Merging the opposed faces would fix both.

## Looking ahead

- **Lot layout (step 2) becomes the same grammar one level up:** a lot divided into sections (the
  main structure's footprint, outbuildings, yard, driveway, decorations: Manor Lords' order),
  each footprint handed its side contexts. Entrances follow from it: a driveway's end is a vehicle
  entrance, a path's end a pedestrian one.
- **User-drawn footprints** (City-State's approach) would be overrides of those sections, as pins
  are today.
- **Placemaker's reach** (parks, neighborhoods) suggests the same rule machinery could serve lot
  sections that aren't buildings at all.
