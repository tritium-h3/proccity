# Building grammar — design

Agreed in outline with the owner on 2026-12-05. It replaces step 1's monolithic templates with a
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
  neighbourhoods.

The lesson we take: **one grammar from the lot down, each rule dividing its shape and passing on
the context its pieces need.** Footprints are a layer of their own between lot and building, one a
user might later draw or edit. Variety comes from rules reacting to context, not from placing
things by hand.

## Decisions (the owner, 2026-12-05)

- **What a side faces, and how far, is one field.** "What am I facing and how far? Do I have a
  party wall, a close neighbour, a street facing, or a yard?"
- **Neighbours are known only by the lot line** (option 1 of three). A lot doesn't know where the
  neighbour's building stands, so each lot stays independent and can be laid out on its own,
  lazily if we choose. What lies beyond the line is implied by zoning: in a town core both sides
  build to the line, so a side on the line is a party wall.
- **Entrances are in absolute metres along their side, each with a left and a right edge.** Any
  number may be main.
- **No required front.** A building can face any number of streets. The main entrance(s) mark
  what a front used to mean, and the address belongs to the lot.
- **Subdivision is chosen from the facings and entrances on every side**, and each piece gets the
  part of the context relevant to it.

## Goals

### Shapes

- **Volume:** a footprint quad (85–95° corners, as before) and a height range in metres above the
  ground floor. It's a slab, like every region in the city.
- **Face:** a rectangle on a vertical plane: a side frame (origin, direction along it; outwards is
  derived, as now) with a span along it (`u0`–`u1`) and up it (`v0`–`v1`).

A roof isn't a shape here: roofs are terminal rules on a volume's top.

### Context

Each side of a volume carries a **side context**:

```ts
interface SideContext {
  facing: {
    kind: 'street' | 'neighbour' | 'party' | 'open';
    /** m from the wall to what's faced: the street's edge, or the lot line */
    distance: number;
    /** the street's category, for kind 'street' */
    street?: 'A' | 'C' | 'L';
  };
  /** in m along the side from its first corner, seen from outside: left < right */
  entrances: { left: number; right: number; kind: 'pedestrian' | 'vehicle' | 'service'; main: boolean }[];
}
```

- **`street`**: a street lies beyond this side. `distance` is the front (or side) yard, and 0 means
  built to the sidewalk.
- **`neighbour`**: another lot. `distance` is to the lot line.
- **`party`**: another lot, with this side on the line and a building assumed against it (the zone
  builds lot line to lot line). It gets a blank wall.
- **`open`**: open ground, water or the site's edge.
- **A yard is the distance, not a kind.** A house whose front faces a street across 6 m of lawn
  faces `street` at 6. A back wall 15 m from the rear lot line faces `neighbour` at 15. What lies
  between is the lot's own ground, laid out by lot layout (step 2) as its own sections.

Below the volume, context is passed on and narrowed:
- **A face** gets its side's context, plus where it is in the building (which storey; ground, upper
  or top).
- **A piece of a face** gets only the entrances within its span, shifted by where it starts
  (absolute metres make that a subtraction).

### Rules and the interpreter

- **A rule** is a named function `(shape, context, params) →` either children (each a rule name, a
  shape and a context) or terminal geometry.
- **The interpreter** expands from the template's first rule until only terminals remain, emitting
  geometry through the existing mesh builder (`ModelBuilder`, frames, boxes).
- **The derivation is kept:** a tree of which rule made which shape. The bench shows it, and tests
  read it.

### Operations

Pure helpers that rules call:
- **`splitHeight(volume, sizes)`**: storeys and the like. Sizes are metres or relative weights, the
  city grammar's `Size` (`'1r'`), sharing its `resolveSizes`.
- **`faces(volume)`**: a volume's four side faces, each with its side's context, plus its top.
- **`splitAlong(face, sizes, keep)`**: bays along a face. `keep` lists spans no split may cut
  through, an entrance's left to right, so a door bay always holds its whole entrance.
- **`splitUp(face, sizes)`**: bands up a face (a shopfront and the fascia above it).
- **`inset(face, depth)`**: a recess, giving a face set back plus its reveals (window openings,
  recessed balconies).
- **`extrude(face, depth)`**: a volume standing out from a face (bay windows, porches). Its own
  sides get context: the far side faces what the face faced, nearer by the depth.
- **Roofs** (terminal): `gable(volume, ridge, pitch, overhang)` and `flat(volume, parapet)`.

**The subtractive invariant holds inside buildings:** a split's pieces tile what they came from
(storeys the volume's height, bays the face's width). Tests check it on the derivation, as
`checkPartition` does for the city.

### Templates

A template becomes a parameter schema, `size`, `validate`, its rules and its first rule. A stored
description is `{ template, version, params, footprint, sides: SideContext[4] }`: still a template
plus parameters, never a seed.

- **`gable-house`** (version 3), rebuilt as rules:
  - house → foundation (the plinth) + storeys + roof;
  - storey → its faces;
  - wall face, by what it faces: `party` → blank; `neighbour` closer than about 2 m → few, small
    windows; otherwise window bays, with door bays at its entrances (main entrances get a
    surround; a vehicle entrance becomes a garage door);
  - bay → window, door or plain wall;
  - roof → gable.
- **`massing`** and **`barrier`** become one-rule grammars, their output unchanged where it can be.

### The bench

- **A side editor** replaces the four role dropdowns: for each side, the facing kind, the distance,
  the street's category, and a list of entrances (left, right, kind, main).
- **Presets** to set them up quickly: suburban house on a street, corner lot, town-core row
  (party walls both sides), rural.
- **Lot drawing follows the context:** a street drawn at its distance on street sides, a lot line on
  neighbour sides, a neighbouring block against party walls, entrances marked on the ground.
- **The derivation tree in the panel:** rule names and counts. Hovering one outlines its shapes
  in the view.
- **Everything in the URL**, as before.

## Non-goals

- Lot layout and the lot sections stage (next: they'll produce footprints with these contexts).
- Anything in the city.
- Neighbours' actual buildings (by decision).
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
- **Tiling:** every split in every derivation tiles its parent.
- **Context:** entrances reach the bay that holds them, shifted correctly. Splits never cut an
  entrance. A face facing `party` has no openings, and every entrance has an opening.
- **The gable house's behaviour:** door bays where entrances are, none elsewhere; a corner lot
  gives finished facades on both street sides; a town-core row has blank side walls.
- **Descriptions:** side contexts are checked (an entrance outside its side or overlapping
  another, a negative distance, a missing street category).

## Looking ahead

- **Lot layout (step 2) becomes the same grammar one level up:** a lot divided into sections (the
  main structure's footprint, outbuildings, yard, driveway, decorations: Manor Lords' order),
  each footprint handed its side contexts. Entrances follow from it: a driveway's end is a vehicle
  entrance, a path's end a pedestrian one.
- **User-drawn footprints** (City-State's approach) would be overrides of those sections, as pins
  are today.
- **Placemaker's reach** (parks, neighbourhoods) suggests the same rule machinery could serve lot
  sections that aren't buildings at all.
