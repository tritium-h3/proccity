# Districts

**`stages/districts/`:** a district's **type says what its uses are** (which zones its blocks may have), and **density says how
thick they are**. A person steers the city by its districts (the owner). There's no height cap: height is by block. Each terrain region is cut into
**cells** (`CELLS_EACH`, 3.5 to a district of the usual size; hills are one whole cell, water has none), then three phases
(`docs/superpowers/specs/2026-12-31-density-and-open-land-design.md`):
1. **Seeds** (`seeds.ts`): some cells are given a type. Each type has a share by Growth (`mix`), times its own `site.<type>-share`, and
   every city has **at least one of each** its terrain allows (`missing` counts those with no place). The main center goes first, on flat land near water and
   away from the edge; the rest by how far from it their density usually is, with room between two seeds for density to grade (`room`).
   Hills are Countryside seeds.
2. **Density** (`density.ts`): each cell's step, 0–9. A seed has its type's; the land between is a mean weighted by nearness (`PULL`: weaker, an edit
   reaches across the whole city), a little chance, less on slopes, and at most `JUMP` (2) steps from one cell to the next where that can be. Hills are 0 beside anything.
3. **Growth** (`grow.ts`): each cell goes to the nearest seed, and seems farther the more its density is outside that type's range. **Downtown
   stops at its budget** (`downtownShare`). A district is one piece, in one terrain region. Cells no seed can take become districts
   of a type that suits them, or join a neighbor if they're small. `settleDensity` then holds each cell to its district's range.

- **A type set on a district is set on the cell that was clicked** (its anchor): that cell becomes a seed, and density and districts are worked out
  again. The user's always hold; the rules' seeds too near one give way, and the last of a type moves to the nearest place with room.
  Set on something above a district (a region), it's `declared`: only that type may be there.
- **An edit stays near**: each cell draws from its own stream, never one shared, and a district is named by its seed's cell.
- `rules.ts`: the eight types, the steps each covers (`RANGE`, which the sub-districts use too), which terrain each may be on, and which usually stand side by side
  (`usuallyBeside`: a preference for the leftover cells, not a law).
- `cut.ts`: seeded, Lloyd-relaxed Voronoi, cut one after another so the pieces tile the region. The sub-districts use it too.
- `graph.ts`: touching cells, and the cost of travel between them (slopes ×1.4, hills ×3, water ×1.8 within 1.5 river widths).
- `data.cells` on a district: each cell's outline and step, and which is the seed. The view shades them and dots the seeds.
- Site stats: `cells`, `seeds`, `missing`, and `steep` (neighboring cells over `JUMP` steps apart).
- **Countryside** is farms, woods and open space, with a few farmhouses: density 0, the least developed, never empty.
- Partition tests allow 1 mm per meter of district outline, since Clipper's millimeter
  rounding where cuts cross long region edges exceeds the default 1e-6.
