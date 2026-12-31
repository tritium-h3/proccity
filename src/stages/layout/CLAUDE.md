# Lot layout

**`stages/layout/`: lot layout** (`2026-12-06-structures-catalog-design.md`; the owner, 2026-12-08:
three city stages, lots (size and shape), layout (what stands on a lot and where), buildings (the
finer grammar), with **no forms, only decisions**: a row house is mandated party walls, a "pad" mandated
parking, a tower a building style). Every zoned lot runs the grammar's `layout` level (`levels/layout.ts`)
through the bridge (`lotFromCity`); its pieces become the lot's children: `building` (footprint, open to
the sky, with `height` and `role` main or garage: the column above belongs to it), `barrier`, `parking`,
`drive`, `path`, `garden`, `plaza`, and `yard` taking what's left (each piece is clipped to the lot and to the ones
before it, so they partition it exactly). The layout's decisions are stored on the lot (`data.layout`),
and `layLot(…, stored)` rebuilds the same pieces from them. Given from above: the city's front
(`layout.front`) and everything declared on the way down to it (`kernel.declaredOn`): the
block's zone (`block.zone`), `lot.empty` on a vacant lot, its block's row (`data.row`). Each lot draws from its own stream (a hash of its id).
- **Lots that are all grounds** (`grounds.ts`: a park, a plaza, a cemetery, woods, a field; the lot's `lot.use`) aren't the grammar's: each is
  divided by its use, its shape and the roads along it into `path`, `plaza`, `garden`, `sand`, `pitch`, `yard`, `woods`, `meadow`, `field`, `pasture` or
  `orchard`. What grows there isn't stored (`furniture/planting.ts`).
- **Rows are the block's level, run first in the layout stage** (`layout/rows.ts`, step 4 of the one
  grammar): only H zones may have party walls; HC, HCR and HCO blocks are rows by the Row blocks: shops
  share (0.85), HR and HO by the other (0.3), both layout settings (`block.row-*`). A row decides, through
  the kernel from the block's own stream, `layout.party-wall: both`, `layout.setback`,
  `layout.building-depth`, `layout.height` and how alike its buildings are (`building.row`, style,
  colors); a user may set `layout.party-wall` (Rows) on a block or above. **It decides only what its lots must agree on** (`2026-12-29-rows-design.md`):
  how deep the buildings are is one sum over all its lots, fitting the shallowest, unless something declared depends on each lot's own depth
  (a back yard, coverage, floor area ratio, `OWN_DEPTH`): then each lot settles it, and fronts and roofs still line up. **A lot that can't take the row is built
  without it** (`LEFT_OUT` in its `data.gaveWay`: the walk down to it, `declared.ts`, skips the row); a drawn row goes only where fewer than half its lots
  could be in it. Its look comes last (`rowLook`), once its
  buildings' shapes are known: never a house style where one of them can't take it. The row is stored
  on the block (`data.row`, the layout stage's) and found from there by its lots and
  buildings. Seed 1: 0.3% of lots end empty, 1 of 1,316 row blocks gives up its row, and 31 lots are left out of theirs.
- **Fences** (`layout/fences.ts`; the owner, 2026-12-30): each stands on its lot line, its strip (0.6 m) the room kept clear before it; strips are mitered (`stripsAlong`), so they meet at
  corners. A side's starts beside the building's front, and a path out of the back goes through. **Where two lots fence the same line there's one, the taller**: the block's to
  settle, since both lots must agree (half of all fenced length was doubled). `data.barrier.strips` keeps each stretch; what it's like is the lot's (`barrier.kind`, `.height`, `.wood`).
- Seed 1: about 21k lots and 100k regions in 6 s, 28 MB of a 72 MB save. If that's too much, the pieces can be rebuilt from `data.layout` on load instead.
  `scripts/layout-report.ts` (by zone, why empty) and `scripts/layout-stage-check.ts` (partition, regions,
  triangles, size).
- Renderer (`src/scene/renderers/layout.ts`): the lots view with pieces painted (yards and gardens green,
  drives and paths pale, parking dark) and each building a massing box on the drawn ground (ground floor
  at the highest point, plinth to the lowest, real height), colored by use; a mixed-use building shows its
  ground floor's use in a 4.5 m band.
