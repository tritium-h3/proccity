# One shape for the city and its structures — design (dead end)

**Not adopted: a dead end, kept as a record.** Drafted 2026-12-06 and set aside the same day. The owner:
"I'm not sure we need this now, it's a big change for things that are already working", then "I think
we won't come back to concave shapes, so we may want to note that that was a dead end."

What settled it: of three things, lot layout handing over only convex pieces, the house as a single
footprint, and the lot owning the ground in a T's notch (a driveway), any two can hold. General concave
shapes give up the first everywhere. **Compound footprints** (several convex parts meeting on shared
edges) give it up only where lot layout hands a footprint to a structure, and every operation and level
below stays convex. They're designed in `2026-12-06-lot-layout-design.md`. Don't reopen general concave
shapes without a new reason; the measurements below still hold (`scripts/shape-report.ts`).

The draft as it was:

## Why

The owner (2026-12-06), on hearing that the levels divide only convex shapes:

> I understand why convex shapes are necessary when rendering; but do we need them when generating
> buildings? Could we have convex shapes with concavities and then break into pure convex shapes
> when rendering?

> I hope it's obvious why I want to converge on this now.

and before that:

> We'll probably have to move the metaphor up sooner rather than later; rowhouses for example will
> require coordination amongst lots.

Rowhouses mean a block must decide for its lots (principle 7: coordination lives at the lowest level
containing every piece). So the levels will run above the lot, on blocks and eventually higher, and they
have to take the shapes the city makes. Today they can't:

- **A level's `Shape` is convex.** City lots and blocks are general polygons.
- **City regions don't know what their edges face.** Clipper doesn't carry an edge's origin through a
  cut, so blocks and lots work facings out afterwards (`blocks/edges.ts`, `lots/faces.ts`). That's a
  departure listed in `docs/architecture.md`.

One shape that is general enough for city regions, cut by operations that keep each edge's facing,
fixes both, and makes moving the grammar up a matter of writing levels rather than converting between
two models. Lot layout is the first thing to build on it, so the time to change it is now.

### Convexity was never for rendering

The GPU draws triangles, and any polygon, holes included, can be triangulated. The levels' compaction
already merges faces into concave outlines with holes and triangulates them (`compact.ts`). Convexity
was there to keep the operations simple:

- `clip` (Sutherland–Hodgman against a line, under every cut) leaves exactly one piece each side only
  on a convex shape. Cut an L across both arms and one side is two pieces, which it returns stitched
  together by a zero-width sliver.
- `shell` and `setback` move each side in and miter the corners. On a concave shape that holds at a
  reflex corner only while the depth is small next to the shape; past that the inner outline crosses
  itself.
- The model builder fans each face from its first corner, and `shell` turns faces away from the
  shell's centroid. Both assume convex faces and solids.
- `overlap` assumes two convex polygons (only compaction uses it, on drawn faces).

### What city regions look like

`scripts/shape-report.ts`, seeds 1 and 2 at the defaults (corners turning under 5° not counted):

| kind | count | concave | holes | several parts | corners (median / 90th percentile) |
|---|---|---|---|---|---|
| lot | 40,430 | 5.8% | 0.1% | 0 | 4 / 4 |
| block | 6,481 | 11% | 0 | 0 | 4 / 5 |
| sub-district, superblock, district | ~200 | 83–85% | 0 | 0 | 11–18 / 37–54 |
| terrain (flat, slope) | 21 | 80–90% | ~10% | 0 | 9–31 / 36–45 |

Only road strips come in several parts. Lots and blocks are mostly quads, but one block in nine and
one lot in seventeen isn't convex, and everything above them is.

## The shape

```ts
interface Shape {
  /** the outline, then any holes; each ring ordered as footprints are (holes the other way) */
  rings: P2[][];
  low: number;
  high: number;
  /** per ring, one Side per edge: sides[r][i] runs from rings[r][i] to rings[r][i + 1] */
  sides: Side[][];
}
```

- **Any simple polygon**: concave allowed, holes allowed, one part. A cut that leaves several pieces
  returns several shapes, each its own piece.
- **Every edge keeps its `Side`** (facing, distance, entrances) through every operation. That's the
  invariant that matters, not convexity.
- **A ring's side is wherever its edges are.** Per-side values stay arrays, as now. A hole's edges face
  what's in the hole (a courtyard: `open`; a lot cut out of a block: `neighbor`).
- Helpers for the common case (`outline(s)`, `sidesOf(s)`) keep the levels that only ever see one
  ring readable.

## Operations

Each still tiles its input and narrows the context.

- **`cut(s, line)`** replaces `clip`: splits a shape along a line into the pieces on each side, with
  edges tagged by origin. The standard method: find where the line crosses every ring, sort the
  crossings along the line, pair them as it enters and leaves, then walk the rings and the cut
  segments into pieces (a hole the line misses goes to the piece containing it). New edges along the
  line face `inside`. It returns a list per side, often of one.
- **`splitAlong`** cuts with it, so a split square to a side may give a piece in several parts: each
  part is its own piece, in order along the side.
- **`splitHeight`**: unchanged.
- **`ring`, `shell`, `setback`**: mitered offsets as now, on every ring (holes grow outwards). They
  **refuse when the result isn't valid**: the inner outline crosses itself, a ring piece turns inside
  out, or a hole meets the outline. Refuse and retry then takes the parent to a shallower setback or
  another form. Offsets at any depth (a straight skeleton) wait until something needs them.
- **`inset`**: a cut at a distance from the side, as now.
- **A level that needs a convex piece says so**: `kit.convex(s)` refuses when a shape isn't. Roofs need
  it: a hip roof over an L needs a straight skeleton. L and T houses come as **wings** (convex pieces
  meeting on an `inside` side, each with its own roof, meeting in valleys), as parked in
  `2026-12-06-grammar-refinements-design.md`. Building levels keep making convex pieces wherever a
  form needs them. The grammar no longer does.

## Drawing

As the owner proposed: shapes may be concave in the grammar and are broken into triangles only for
drawing.

- **`prism` draws its caps by triangulating** (`earcut` with holes, or the ear clipping compaction has)
  and its walls ring by ring, each turned by the ring's own winding rather than by the shell's
  centroid. A concave solid is still closed with outward faces, so the shell tests hold as they are.
- **The model builder takes a face's normal as given** where the caller knows it, and triangulates any
  face that isn't convex. Fans stay for convex faces, most of them.
- `overlap` (compaction, between drawn faces) becomes a general polygon intersection area, or stays
  convex with drawn faces split convex first. That's the implementer's choice, because it's invisible.

## Descriptions and starts

- **A footprint is a shape's rings** in the description. `checkFootprint` checks a simple polygon (no
  crossings, no slivers under 0.2 m, at least 3 corners), and **each start may ask for more**: the
  house still takes four corners of 85–95° until wings exist, and a lot takes whatever the city made.
- The context's entrances name a ring as well as a side.

## The city

- **The same type describes a city region's footprint**: a lot or block becomes a `Shape` with its
  facings, for lot layout and for structures. Until the stages above lots cut with `cut`, their
  regions are turned into shapes at the bridge with the facings worked out as now (`edgesOf`). The
  departure stays listed until those stages are reworked (path B).
- Precision: `cut` works in floating point. Shapes coming from Clipper (millimeter grid) pass through
  unchanged. City regions tile to Clipper's tolerance, which the partition tests already allow.
- Nothing about stored cities changes here.

## Testing

- `cut`: on convex, concave (an L, a U, a comb), holed and degenerate shapes (a line through a corner,
  along an edge, touching a reflex corner): the pieces tile the input, every edge's side matches its
  origin, entrances fall in the right piece, and a missed hole lands in the right piece.
- Offsets refuse exactly when the result would cross itself.
- The existing levels suites unchanged: tiling, closed shells with outward faces on concave prisms,
  envelope, determinism, replay, and **fingerprints identical** (the house draws the same model).
- A property test: random simple polygons, random cuts and offsets, tiling and side tags checked.

## Not in this

- Lot layout itself: the next spec, on this shape.
- Wings, straight skeletons, curved edges.
- Moving any city stage onto `cut` (path B, as each stage is reworked).

## Questions for the owner

1. **Holes now or later?** Lots and blocks almost never have them (0.1% of lots), but terrain and
   courtyards do. Recommendation: in the type and in `cut` now, since that's where getting it right is
   cheap, and offsets on holes as described.
2. **One spec or two?** Recommendation: this one first, implemented and merged, then lot layout. The
   shape change shows nothing new on the bench, but lot layout would otherwise rest on a moving
   foundation.
