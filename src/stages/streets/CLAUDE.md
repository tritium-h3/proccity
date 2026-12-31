# Streets

**`stages/streets/`: streets**, before it (`2026-12-27-streetscape-design.md`; the owner's rules for sidewalks,
junctions and crosswalks are there). Road widths are fixed and the parts fitted into them. Adds no regions: the
streets' pieces hold their answers (`data.sections`: the roads of the piece one cross-section holds along,
and its decisions: `street.lanes`, `.lane-width`, `.sidewalk`, `.median`, `.parking`, `.planting`,
`.sidewalk-width`, `.planting-width`, `.median-width`, `.parking-width`); parts are worked out by `section()` (`section.ts`, with the candidates by category and
district). There's no piece for a whole street, so what's drawn for one is on each of its pieces. `stretches.ts`: a local road never changes, a collector or arterial only at a junction with another
and for 400 m / 1 km (seed 1: 13 changes on 1,296 streets). A route may go from a collector to a local road: each
category has its own width and sections. `settle.ts` (`2026-12-30-street-width-design.md`): **the parts are one sum across the road** (`levels/sum.ts`), each decision drawn among what the rest
can still go with, so what's settled last goes first: parking, then lawn strips, the median; **never sidewalks**, which only far rural (R1) roads lack.
Usual parts and widths first, then unusual ones (`TIERS`). Lanes are settled for all of a street's stretches together. **A street is one piece in each place it runs
through** (`joinStreets`, `declared.ts`; `data.along`: the roads it's made of, each with its share of the footprint). What its pieces share (`isShared`: lanes, their width,
the median and its width, the power lines' side, and the name) is set for the whole street from any of them (`onRoute`); the rest holds on the piece it's set on. Along a
district's border a road has land in two pieces: what's set on either holds along it, and its blocks and junctions are the first one's (`Road.home`). 0.12 s for seed 1, 0.4 MB saved.
**Junctions**: the blocks stage, having laid the last street, notes what each road's ends run onto (`meetsOf`, `data.meets` on the
street's piece); `network.ts` works out the junctions from that (three arms or more; two are a bend), by fixed roadway widths, so a street's lanes never renumber them;
`junction.ts` settles `junction.control`, `.crosswalks`, `.collector-crosswalks`, `.corner-radius` and works out the
shape (`shapeOf`). Only the answers are stored, by path, on the piece the junction belongs to (`data.junctions`).
`pieces.ts`: each junction is a piece of the larger street there (`junction:2`), and may hold values of its own, over the streets'. `naming/streetParts.ts` names
what's inside a street (blocks, sides, junctions) for the inspector. The owner's rules: lights where collectors and
arterials meet each other, stop signs where locals meet, nothing where a local meets a larger road; crosswalks only
between sidewalks, never local to local, over an arterial only at a light.
**Raised near the camera** (`scene/streets/`): `curbs.ts` makes 80 m chunks within 150 m, one a frame; `raised.ts` (pure)
the surface, 15 cm at the curb sloping to 0 at the lots' edge so nothing on a lot moves, lowered at curb cuts;
`drape.ts` cuts it along the drawn ground's triangles; it wears the ground's own material, which looks paint up by
x and z. `deck.ts`: bridges, meeting both banks. `Rendered.raisedAt` and `decks[].topAt` are what a walker stands on.
**It comes after the last of the blocks' rules, and that's enough**: a site's rule never reads what's in the blocks, so an edit to a
street runs this stage and the next alone, and edits to lots and buildings skip them (`pipeline/run.ts`). Painted by `scene/streets/paint.ts` (pure): bands in passes over the whole city, so roadways win
where streets meet; an edit paints over only what differs (`since`). Thin lines carry `upTo`, the coarsest pixel
they're painted at.
