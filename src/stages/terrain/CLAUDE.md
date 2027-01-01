# Terrain

**`stages/terrain/` (v2, all polygons):**
- `water.ts`: the sea and river carve the site, with a gentle coast. The river falls
  0.2% (`RIVER_FALL`), and lies lower where the sea is nearer than its own mouth.
- `cells.ts`: irregular cells. Random variable-density seeds become Voronoi cells
  (`d3-delaunay`). Close corners snap together (boundary-aware, memoized). A share of cells,
  set by `irregularity`, is cut by straight lines into wedges and triangles, with each cut
  point mirrored into the neighbor so there are no T-junctions (Clipper preserves in-line
  points). Each cell gets a neighbor graph with shared edge lengths, corner adjacency,
  hop distance and nearest water.
- `rules.ts`: `TERRAIN_RULES`, a declarative weighted rule table (a stochastic grammar),
  then smoothing (votes weighted by shared edge length), flat subtypes (coastal, river,
  shelf), ponds (seeded, then grown to about `pondSize` hectares; no contact at all, not even
  a corner, with sea, river, another pond or the site edge), and merging same-kind cells,
  ponds included, into regions (later cut down to size by `split.ts`). Flats are likelier near water,
  slopes and hills away from it (`near water`, by hops).
- `ponds.ts`: rounded pond shorelines, made before elevations. Shoreline edges are
  subdivided, then their vertices Gaussian-smoothed. Each vertex moves in every ring that
  holds it, so the partition stays exact. Moves that would fold or cross a cell are refused.
- `elevation.ts`, `climb.ts`: **a region's kind is a range of grades** (the owner, 2026-12-30: "flat" and "slope" felt
  arbitrary): flat up to 2% (usually 0.2–0.5), slope 3–10% (4–9), hills over 10%. A point's height is the least climb to it
  from the water (Dijkstra over cells' corners, middles and points along their edges, `Ways`), each cell at its region's grade; ponds are level. So land
  is never steeper than its kind, but for what crosses a cell between those points. Relief is a cap: grades ease to fit under it. **Land that can't be as
  steep as its kind becomes the kind it is** (`kindOf`, with some leeway), and its neighbors climb from it, until settled. The user's
  `region.grade` (any land) and `region.elevation` (flats) come after, on the land as it would be: theirs keeps its kind.
  Long cell edges are bent where the climb leaves the straight line (`bent`). **All along the water, not only at its corners, the land is held at the
  bank** (`banksOf`): the water's own outline is straight there, and land climbing between two corners left the sky showing through.
- `split.ts`: once levels are settled, flat, slope and hills regions over 1.5 × `regionSize`
  are cut at their necks: the cut along cell edges with the lowest cut length / sqrt(smaller
  piece's area), with each piece ≥ 0.4 × the target. Candidates come from a spectral
  (Fiedler) sweep plus a graph-distance sweep. It's repeated until nothing is oversized, and
  a group with no legal cut is final. Small regions and slivers are never cut or merged, and
  water is never split. The pieces share their grade, and what a user sets on one (`levelGroup`).
- `ground.ts`: constrained Delaunay surfaces (`delaunator` + `constrainautor`, with an
  `earcut` fallback).
- `decimate.ts`: every region's finished surface is simplified. Interior vertices are
  removed while the surface stays within 0.25 m on land and 0.5 m on beds. The tolerance
  is checked at removed points and between vertices. Boundary vertices always stay, so
  regions still meet exactly.
- `stage.ts`: assembly. About 3,400 stored triangles at the old 2 km scale. At 30 km it's
  about 4,000–4,300, the extra going to the riverbed: bed points space at 0.625 × river
  width, and the 30 km river is relatively longer. About 200 ms in Node.

**Polygon budget: terrain draws about 6,000 triangles (ground plus water surfaces), so later
stages get the budget.** It's slightly over at 30 km because of the riverbed. Check new
terrain detail against it. Arterials, sub-districts, blocks and lots add none (painted); bridge decks are the only road geometry.
The layout stage's massing boxes are about 330k triangles at 10 km (seed 1).

**Fine detail is cosmetic, in the renderer's shader. Never add it to the geometry.**
