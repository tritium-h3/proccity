# Arterials

**`stages/arterials/`:** planned over **districts, by gateways**
(`docs/superpowers/specs/2026-11-23-arterial-gateways-design.md`): links districts (every
developed one reachable, a few loops) and divides them (superblocks). **No dead ends.**
Density does **not** add roads. **Loops go through at least 3 districts**, whatever their
size (`2026-11-24-arterial-loops-design.md`; the owner: no rings around one district border).
- `links.ts`: over the district graph:
  1. the cheapest spanning tree, without Countryside districts it merely hangs off;
  2. the exits;
  3. **no leaves**: a developed district with one link gets another. Ordinary links come
     first, then exits, then spares (borders too short for the usual margins);
  4. the Redundancy share of loops.

  A Countryside district ends with zero links or two or more, never one. A developed
  district with only one possible neighbor (an enclave) gets **no** link (`leaves`). A
  dropped link is banned from coming back (the clean-up oscillated).
- `gateways.ts`: `sharedBorder` (the boundary two footprints share) and `placeOnBorder`. A
  gateway sits a Usable width from the border's ends, off bends, preferring flat ground and
  at least the spacing from its districts' other gateways (else `crowded`).
- `inside.ts`: pairs a district's gateways.
  - Perimeter neighbors may become **border roads** (the Border roads share, only where
    every corner takes a Curve-radius curve and the border never runs along water or the edge).
  - The rest pair across, most opposite first: **through roads**.
  - An odd one is a **tee** to the nearest road of any district (one limited to its own
    district's roads crossed a neighbor's road to reach it, closing a small ring). A road
    that ends at the tee's own gateway doesn't count: joining it closes a ring back through
    the gateway.
  - Town centers and lone gateways go to a central junction (**star**). Later spokes join
    the center or any road already in the district, and the first spoke is cut back to its
    last joint (routed separately, spokes lay on top of each other for kilometers).
- `grid.ts`: a cost raster with cells of spacing/35, but at most ~300 cells across (100 m at
  30 km). Grade along the heading costs steeply past **Max grade**, but it's soft, never
  infinite. District borders are cheap corridors (×0.75), with a penalty for running parallel
  beside them out to the Usable width. Running along a placed road costs up to ×4 beside it
  and ×9 on top of it; crossing is free. Shorelines are **not** borders. Countryside land costs
  ×3 to cross (and links touching it ×3 in the tree). Sea and ponds are blocked. The river
  costs ×30, more when not crossing square. Placed roads repel parallel neighbors.
- `route.ts`: A\* with heading in the state: 16 directions and a turn cost. `maxTurn`
  sectors per step comes from the Curve radius (one at the defaults; two made 90° Vs).
  Options: `allow`, `goalHeading` (arrive square into a stub) and `maxCost`.
- `smooth.ts`: simplify, then true circular arcs of the Curve radius (capped where segments
  are short; counted).
- `loops.ts`: the network's loops (holes in the union of road bands), the districts each takes
  in (a usable piece left after an inward offset of half the Usable width, so a strip a road
  strays into doesn't count), junctions along a road, and cutting a piece out of one.
- `space.ts`: slivers (narrower than the Usable width, or tinier than its square).
- `stage.ts` runs the steps in order, each in a file named for what it does. They share `Land` (`land.ts`: the routing grid, water, each
  district's cells and center) and `Network` (`network.ts`: the roads laid so far, and how one is laid). `checks.ts` has what a road's line
  must not do.

  | step | file |
  |---|---|
  | every link there could be, and its cost | `candidates.ts` |
  | the links chosen, and their gateways | `gates.ts` |
  | bridges, then roads in each district: along borders, across, to a center, tees | `lay.ts`, routed by `district.ts` |
  | join up a district's roads; join stray pieces | `join.ts` |
  | open loops round one or two districts | `open.ts` |
  | cut back dead ends; carry on what's left | `ends.ts` |
  | roads beside another share it | `share.ts`, `beside.ts` |
  | cut the roads out of the land | `cut.ts` |

  What they do:
  - Builds the graph: border links, river links (the shortest bridge between facing banks, within 45° of square to both: on the inside of a bend the shortest way over water led back to the same bank)
    and exit links.
  - Places gateways as links are chosen.
  - Lays bridges, then each district's roads. Through roads leave and enter square, along
    an exact stub that isn't smoothed. The stub shortens where its aim point is off usable
    ground (a pond behind a bridge's bank). With no square approach at all (a gateway by
    the edge among hills) the road arrives at an angle (`askew`), not left out. So does one
    whose square route is over twice the straight distance (a district too tight to turn
    in: it swung round in a C), when arriving at an angle from either end is at least a
    quarter shorter. Never at a bridge end or an exit.
  - A through road that meets a neighbor's road head-on at a gateway but runs beside it on
    the way (within two Usable widths for more than one) joins it where they come close,
    and the neighbor's stretch beyond the junction is cut (`merged`; the grid is re-marked,
    `remarkRoads`). The end with the longer run is merged. The owner: no parallel arterials. They stay within the district plus a Usable width
    (confined to the district, they couldn't follow the contours).
  - Every route is rejected if it loops (more than 270°), crosses itself, or makes a single
    turn over 120° (also judged on the line as laid, simplified: a route curling round over a few
    grid steps became one 134° hairpin); the next, freer try is taken.
  - Gateways too close for two stubs are joined **directly** (straight over land, else
    along the border).
  - Then each district's roads are joined up inside it (`joins`, tagged `join`): the tree
    only links districts. Pieces already linked through a neighbor's road count as joined,
    and a join may end on that road. Touching is tested on the lines, not on grid cells (a
    slanted crossing slips between cells), so a join never closes a needless triangle.
  - Then loops taking in fewer than 3 districts are **opened**: one piece of road between
    junctions along the loop's edge is removed (joins first, then tees, …, through roads
    last), extended through a gateway where two roads only meet end to end. Never a bridge or
    an exit's piece at the edge, and never if it leaves a dead end, splits the network or
    leaves a district without a road. What can't be opened is counted (`localLoops`; usually a
    loop closed by a bridge).
  - A gateway's inward direction is the shared border's normal, its side tested 5 m out (a
    longer probe near a corner pointed both districts' stubs the same way). Coincident
    gateways merge. A border road mostly on an existing road lays only the stretches that
    aren't (skipping it whole left a dead end where the neighbor's stopped short), but not a
    stretch staying within a Curve radius of a road (the road rounds the border's sharp corner;
    laying the corner made a tiny duplicate), and one partly on it is routed across instead.
  - Last, any dead end left over is cut back to its last junction (`trimmed`), whole roads
    included, never a bridge, and never if it leaves a district with no road (one it runs
    along counts), splits the network or leaves another road's end dangling. Rules that each
    did the right thing left ends hanging between them. A dead end the trim must leave (its
    district's only road) carries on to the nearest other road (`extended`, tagged
    `extension`), straight on first, then free to turn, never crossing itself or making a
    hairpin. That always closes a loop, often a small one: the owner (2026-11-25) prefers rare
    small loops to dead ends. The grid is re-marked first (removed pieces were still on it).
  - Then **roads that would run beside another share it** (`beside.ts`, `2026-12-29-roads-beside-design.md`), whatever laid
    them: the lesser gives up the stretch and meets the other at the Junction angle (`shared`; `beside` counts what's left).
    Special cases caught only border and through roads; spokes, joins and tees made wedges along borders in 1 city of 7.
  - Path points along a border snap onto it, unless a road already runs there. Simplifying pulled them 10–30 m off again, so a road running beside a
    border is laid onto it last, before its corners are rounded (`ontoBorders`): both sides face it, with no strip between. Road ids come from a counter. Bands have round
    ends. Roads are cut out of districts (`arterial` + `superblock`) and the river (`bridge`
    + `water`). `data.roads` keeps the centerlines (with `how`, for diagnosis); the stats count compromises (`deadEnds`
    should be 0).
