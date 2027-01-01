# Blocks

**`stages/blocks/`:** each **sub-district** is divided by collectors, then local
roads, by recursive cuts, into blocks, and each block gets a zone. The zone tables, district
zones, road facing and use weights are in `rules.ts`, copied from the owner's notes
(`docs/notes/zoningBlocks.md` is the source of truth). Countryside is one sub-district to a superblock, with very large blocks (step 0).
- `edges.ts`: an outline as runs, by what lies beyond. A sub-district meets a road (an arterial, or a street along its
  border, laid by the sub-districts stage: every block must face a road; beside open land a dense type has a whole
  collector on its side, "big lots, then across the street nothing") or **open** land (water,
  the site edge). Blocks meet open land
  with a rough edge; the owner wants rough outskirts and no shore or park-edge roads.
- **The principle (the owner, 2026-11-27): a road carries on as far as it can, and the bigger
  the road, the wider the spacing of the junctions along it** (arterials met rarely, collectors
  about once a block length, local roads branching freely). `junctions.ts` measures it (the
  stats count junctions closer than the spacing, by category); as a score it was tried and
  dropped (more blocks, no fewer arterial junctions).
- `crossings.ts`: **where streets may carry on between sub-districts**, placed on the roads between them before either is divided; each sub-district is handed those on its
  outline (`Offer`: a point, a heading shared by both sides, `major` or not). An offer: a side that can't use one leaves the other's street ending there.
- `divide.ts`: **each sub-district is divided on its own** (`subdistrict.ts`, by `divideAll`), from what it's handed, so what one does never depends on the next. Cuts from its crossings are tried first (`fromOffers`), and
  a cut ending elsewhere on a road that has some costs (`MISS_COST`). Largest piece first, cut across its long side while it's long, then
  along it while it's deep, positioned so blocks come out near the target size. **A cut that
  meets a collector or local road carries on** into the queued piece beyond (`carryOn`), judged
  by that piece's own rules, in line (within half the road's width, turning under 30°), and so
  on until a piece refuses; across arterials only as a collector, and never into a piece already
  block-sized. Segments of one street share a `route` (in `data.streets`, the first segment's
  id): the seam for street names. **Crossroad favoritism** (`withCrossroads`, `snapEnds`): a
  candidate whose end meets a road within half a block depth of a street ending across it is
  tried first moved to line up, whatever either road's category; a whole depth was measured
  worse. **Local roads keep off arterials** unless the piece can be cut
  no other way and is over two target blocks or two target lengths (`ARTERIAL_FALLBACK`,
  `ARTERIAL_LONG`: long strips between arterials stayed kilometer-long blocks; the owner's notes disfavor
  but allow it). Block depth, length and
  collector spacing come from a table per step (`STEP_BLOCKS`, `subdistricts/rules.ts`;
  `2026-12-04-density-contrast-design.md`), each step's numbers also settings (`depth5`…, folded
  per step in the panel by the field's `group`), all × Block size (`spacing`). Town cores (steps
  4–5) get the smallest blocks (8–12 storefronts), suburbs short blocks of few large lots, rural
  land ~12 ha blocks; a block must hold one lot of its district's smallest zone (`smallestLot`, from the lots stage's table).
  The family (sparse: Suburban and Rural) only decides how cuts follow the terrain. A collector while the piece is longer than the
  collector spacing and both halves hold two rows of blocks, else a local road. A road meets a
  road at one end at least; the other may end on open land. Candidates: each planned line (every
  stretch across an odd shape), traced along the field, then straight, then square off the
  piece's road edges. **The local Max grade is a preference** (`gradeCost`, the owner, after
  slope Town cores stayed as 100 ha blocks): meters over it cost, and only past 3× it is a road
  refused. Rejected: a line leaving its land anywhere but at its ends (`onLand`: it's drawn along its line, and stubs bent out over the water), kinks over 120°, self-crossing, a side under a lot (`smallestLot`), a side
  narrow enough not to be cut lengthwise again (`rectWidth`, from area and outline: curved
  strips fooled the box) that isn't a lot deep throughout (`solidity`: erode, dilate; no worse
  than its parent will do), and, the owner's ask, wedges: a final block fills 70% of its box,
  and a road end meets at 50°+ (a slanted traced end gets a square stub, if not too steep). Two streets never leave a junction by the same stub.
- `field.ts` / `trace.ts`: dense cuts keep the plan's direction; sparse ones follow the
  contours. Over the Max grade a line bends toward the contour up to 30°, else snaps to the
  contour grid (along, or straight up: square blocks, short steep streets); past the 3× ceiling
  it runs on the diagonal at the ceiling. `height.ts` rasterizes the terrain's
  triangles once (`groundHeightAt` per query was far too slow); slope **and the grade check**
  use it smoothed over 200 m (the terrain's facets kinked every streamline).
- `sides.ts`: **a block's sides** (`data.sides`; `2026-12-28-handed-down-design.md`): what each stretch of its outline faces, by category,
  with the road's route and its rank among the block's own. Written once the streets are laid and named, so nothing below a block looks for a road.
- `relief.ts`: how the ground lies under a block (`data.relief`), from its lowest point; none where it's level. Raising a flat hands its blocks the same.
- `zones.ts`: a block's zone is a weighted pick among its district's zones whose lots may face
  one of them, decided by the kernel from the block's own stream. **Roads direct it** (the owner, 2026-12-30;
  `2026-12-30-lots-blocks-zones-design.md`): a zone without homes is usual only with a collector or arterial along the block (`needsOf`), so
  quiet blocks have homes; HC, MC and MO lots face only those (a mall doesn't belong in a neighborhood but at its border), and HC needs its road along a
  quarter of the block (`LINED`). Shops and offices weigh 1.5× more in dense districts only (`GATHER`; the owner: fewer in residential settings, not too far).
  **What's declared on the block itself steers its zone** (`keeps.ts`): one that can't keep it is drawn again among those that can, found by
  building on a usual lot of each, so there's no table. Not what's declared above. A user's zone (`block.zone`, on the
  block or above it) holds only where the generator could have chosen it.
- `aside.ts`: **what a sub-district sets aside** before its blocks take homes, shops and offices (`2026-12-31-density-and-open-land-design.md`, section 5): the special
  zones PK, CV, UT, OS and AG. First **the piece it left uncut for a large park**, if it has one. Then **the services the city hands it**, each on the block that suits it near where it's wanted. Then **parks until the walk is short enough**
  (`subdistrict.park-walk`: how far homes are from a park or shore, on average; the owner's goal is as short as can be), each one block, wherever it shortens the walk most for its size, and rather
  on awkward land (narrow, or far from a rectangle), up to 30% of the land. Open space and farmland are a share by type (`SHARES`). Banks and shores (a fifth of
  the outline on water, `side.water`) are open space in any district, and the countryside is all woods, meadow and farmland. A share's last block is taken by
  chance, so shares are met on average. **Sub-districts take turns**, in an order of their own luck: each is handed the parks and shores settled before it within 500 m
  (`greens`), which count toward its walk, so parks seldom sit side by side across a border. Each block is handed what it's set aside for (`data.aside`), and its own rule settles its zone: that one, unless a
  user says otherwise. A user's `block.zone: PK` on a sub-district makes all of it a park.
- `services.ts`: **the city plans its services** (`2026-12-31-places-design.md`, section 1), since sub-districts must agree on them: a school, fire station, hospital … for about so many
  residents (`subdistrict.residents-per-…`, which may be set on any part of the city: a district asked for more has them closer together; expected from each block's district type and step, `PEOPLE`), never closer than one distance nor farther apart than another. Blocks are taken in an
  order of their own luck and how well they fit, each if none is within the distance that holds enough people round it. So every home has one in reach, and an edit moves only the
  services near it. Each sub-district is handed what it's to have and about where (`Wanted`); its block keeps the use (`data.aside.use`), which `lot.use` then is. What a user declares isn't
  counted. Substations are fewer than asked for: the notes keep utilities out of the dense districts.
- **A scrap is a park** (`isScrap`): a block too small for any lot of its district, left where an arterial weaves along a border, and one facing
  only roads its district's homes, shops and offices may not. With no road at all it's open space. The owner wants no land truly empty.
- Site data: `streets` (centerlines) and `blockStats` (its own key: the arterials own `stats`). Zones are counted in the blocks' reports.
