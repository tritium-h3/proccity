# Templates and the bench — design

Step 1 of 5 towards buildings, agreed with the owner on 2026-12-04. The steps:

1. **Templates and the bench** (this spec): the template contract, a registry, and a page to see
   templates on their own. No city changes.
2. Lot layout for houses (LR) as boxes: lot side roles, LR structure types, a lot sections stage.
3. Lot layout for the other zones as boxes (town core; low commercial and office; midrise and urban
   core).
4. The buildings stage: templates become real models, detailed near the camera.
5. More templates (the four-over-one demo returns as an MCR/HCR template, towers, barns…).

Step 1 bleeds into step 2 (the owner): the contract is shaped by what lot layout needs, so it
includes the footprint and the side roles now, even though nothing in the city uses them yet.

## Why

A one-off demo (a standalone four-over-one, 2026-12-04) showed that buildings can be modelled
procedurally, and that what made it work was a fast loop: change, look, fix. The city takes
seconds to generate and buildings are a small part of a big view, so that loop needs a page that
shows **one template on its own**. Every later step leans on it.

Lot layout (step 2) also needs to know what it is placing: a **structure type** whose footprint is
laid out on the lot in one stage and built in the next.

## Decisions this rests on (the owner, 2026-12-04)

- **A saved thing is a template plus its parameters, never a seed.** All randomness is used up when
  the city is generated and turns into explicit parameter values. A template is a **pure function**:
  the same parameters always give the same geometry. Parameters can be read and, later, edited in the
  inspector.
- **"All resolved geometry" is relaxed.** A city may store a description instead of geometry, as long
  as the description recreates the thing deterministically. (CLAUDE.md is updated when step 2 first
  stores one in the city.)
- **Rectangular-ish footprints**: quadrilaterals with corners between 85° and 95°, so they can follow a
  skewed lot. Other shapes (a flatiron) come later.
- **One front, several approaches.** Each side of a footprint has a role: **front** (the address
  road: the main door), **approach** (another road: a driveway, a side entrance, a loading dock, and a
  finished facade), **interior** (beside another lot) or **rear**.
- **Fences and hedges are thin rectangles**, so their width is real clearance and nothing is crowded
  against them.
- **Boxes first**, more detail later.

## Goals

- **A template contract** (`src/templates/`, pure: no DOM, no Three.js, so it can run in the
  generation worker):
  - `id`, `version`, `title`, and a `category`: `building`, `barrier` (fence, hedge) or `surface` (a
    driveway, a patio: flat or nearly).
  - `params`: a schema in the stages' `SettingField` format (number, choice, boolean), so the panel
    UI is built from it as the stage panel is.
  - `validate(params, footprint)`: a reason the combination can't be built (a roof too steep for the
    footprint's width), or null.
  - `build(input)` → a **model**: flat arrays of triangles with a colour and a material each (`solid`,
    `glass`, `clear`). The input is the footprint, the side roles, the parameters, and a `plinth`
    depth (see below). No random stream: there is none to give it.
- **A description type** that later stages store: `{ template, version, params, footprint, sides }`.
  It's a value object that can be checked: unknown templates or versions, unknown or out-of-range
  parameters, or a footprint outside the 85–95° rule are refused with a reason.
- **A registry** of templates by id.
- **Three first templates:**
  - `massing`: the footprint extruded to a height, with a flat roof. Every structure type in steps 2–3
    can be drawn with it before it has a model of its own. Parameters: height, colour.
  - `gable-house`: walls and a gable roof. It's the first template that isn't a box, and it proves
    roofs on a skewed footprint. Parameters: storeys (1–3), storey height, roof pitch, ridge along or
    across the front, eave overhang, wall and roof colours.
  - `barrier`: a fence or a hedge on a thin footprint. Parameters: kind, height.
- **The bench**: a page of the app, `bench.html`, built and served like the rest (never `vite dev`).
  - Choose a template. Its parameters appear in a panel built from the schema; edits show at once.
  - The footprint has its own controls: width, depth, skew (up to 5°), and the role of each side. It
    stands on a sample lot, with a road drawn along each front or approach side, so roles are visible.
  - A plinth slider, to see how a template meets sloping ground.
  - **Variants**: a grid of twelve draws from the parameter ranges, each labelled with its values.
    Draws that fail `validate` are skipped and counted. Clicking one takes it to the editor. The bench
    makes the draws; templates never see randomness.
  - Triangle count and build time for the shown model.
  - **Everything is in the URL** (template, parameters, footprint, roles, camera view, grid on or off),
    so a link reproduces exactly what was on screen, and Claude can screenshot it headless to check
    its own work before showing the owner.
  - Fixed camera views (corner, front, side, top), plus orbiting. OrbitControls is fine here: one
    object, a pivot that stays on it.
  - The city's lights, materials and tone mapping, so a template looks the same on the bench as in
    the city. They move into a module shared by both views.

## Non-goals

- Anything in the city: no stage, no change to `CityDoc`, generation or the saved format.
- Lot layout, structure types or placement rules (step 2).
- Detailed models, LOD, instancing (step 4).
- Placing a model on real terrain beyond the plinth.
- Editing parameters from the city's inspector (with step 2 or later).
- Exporting models.

## Anti-goals

- A template that depends on anything except its input: no `Math.random`, no clock, no settings
  read from elsewhere.
- A template's output changing for the same parameters without its version changing.
- Bench code in the worker or the city's bundle, or Three.js in `src/templates/`.

## Design

### Footprint and frame

A footprint is four corners in metres, in the lot's local plane, in order round the outside, with
`sides[i]` the role of the side from corner `i` to `i+1`. Templates work in **side frames**, as the
demo did: along a side (`u`, left to right seen from outside), up (`v`), and outwards (`d`), with the
outward normal derived from the side's direction. Every face is emitted with an outward hint and
reordered to face it (the demo's and `slabMesh`'s approach), so faces pointing the wrong way are
designed out, not fixed afterwards.

At least one side must be the front. The roles are part of the input because they shape the model
(the door on the front, the garage door on an approach); with them in the description, the building
needs no lookup into the lot when it's built.

### Plinth

Ground under a footprint isn't flat in the city. A template's ground floor sits at `y = 0`, and the
input's `plinth` (m, ≥ 0) is how far the ground falls below that at the footprint's lowest corner.
The template fills it (a foundation wall, a podium base, steps). The bench has a slider for it; step
2 computes it from the terrain. The plinth is part of the build input, not stored in the
description, since it comes from the ground.

### Versions

Each template has an integer `version`. A test keeps a **fingerprint** (a hash of the model's
triangles) per template at a few fixed parameter sets. If a change alters a fingerprint without the
version going up, the test fails; when the version goes up, the old version's fingerprint is
recorded with it. Keeping old versions' code, or migrating saved parameters, is a step 2 question:
nothing is saved yet.

### Model format

`{ positions: Float32Array, colours: Uint32Array (sRGB per triangle), materials: Uint8Array (per
triangle) }`, built by a small mesh builder shared by templates. The renderer turns it into one
`BufferGeometry` per material. Flat arrays keep step 4's job (thousands of models) cheap and
transferable from a worker.

### Where things go

- `src/templates/`: `types.ts` (contract, description, side roles), `mesh.ts` (builder, frames,
  boxes), `footprint.ts` (checks, frames per side), `registry.ts`, one file per template, tests.
- `src/bench/`: the page (React, reusing `SettingField`), its scene and URL state.
- `src/scene/look.ts` (or similar): lights, materials and tone mapping, shared by the city and the
  bench.
- `bench.html` beside `index.html`; Vite builds both.

## Testing

- **Determinism:** every template, at its defaults and at fixed parameter sets, builds identical
  arrays twice.
- **Closed and outward:** every `solid` part of every template is watertight with positive volume, so
  no face points inwards. (A quick check that catches most of the slips the demo taught us to fear.)
- **Bounds:** models stay within the footprint (plus declared overhangs such as eaves) and at or
  below the parameters' height.
- **Validation:** descriptions with an unknown template, unknown or out-of-range parameters, a corner
  outside 85–95°, or no front side are refused with a reason.
- **Fingerprints** guard versions, as above.
- **Bench:** URL state round-trips. A headless screenshot of each template's corner view is checked by
  eye during development (not a test).

## Done when

The bench shows the three templates at `bench.html`, with live parameters, footprint and roles,
variants, and URLs that reproduce the view. The tests above pass, along with typecheck and lint. The
city is unchanged.

## Looking ahead: not all in one pass

The owner (2026-12-04): maybe the city doesn't all need generating in one pass. Templates make that
possible for buildings: a pure function from a small description can run when an area comes into
view and be thrown away when it leaves. Step 1 keeps that door open by keeping `build` local (it sees
only its own input) and cheap. Step 2 should keep lot layout **local** as well: a lot's sections
depend only on that lot, its sides and its zone, with any randomness drawn from a stream derived from
the lot itself. Then a lot can be laid out on demand and come out the same whenever it's done, and
the save holds only what was generated or edited. Whether to do this, and for which stages, is a
later decision; this spec only avoids closing it off.

## Resolved with the owner

1. **The bench is linked from the city's toolbar.** Reversed on 2026-12-05: the bench is a dev tool, so
   it isn't linked from the city (still at `/bench.html`). The user's way of editing a structure will
   be the inspector, showing only the values they may change.
2. **`gable-house` is in step 1.** The owner: "a big fan of doing real stuff as MVP."

**Order back in the city** (the owner): structure footprints first (steps 2–3, every type drawn with
`massing`), then buildings (step 4).
