# Lots

**`stages/lots/`:** every block is cut into lots (and open ground), each lot facing at
least one road its zone allows; other sides may face anything. Lot size comes from the zone
(`rules.ts`: H zones 14–16 m storefronts, M and U fixed); only the L zones grow with the step,
from 15 × 30 m at the town core's edge to 90 × 130 m in rural land (the owner, 2026-12-04: tight
town cores, large suburban lots, very large rural ones). Big-lot zones: every M and U zone (the owner, 2026-12-08; square 75 × 75 m in low urban, urban and
financial districts, a couple to a block) take a
block-sized target, so most of their blocks stay one lot.
The blocks stage's `smallestLot` reads the same table.
**Special zones** (PK, CV, UT, OS, AG): a block is one lot, but farmland is fields of about 7 ha (`farm.ts`), three in four blocks with a farmhouse on the
road, which are the countryside's few homes. What such a lot is for is a decision, `lot.use` (`uses.ts`: a park, plaza or sports field; a school, church or cemetery; a substation; woods;
a pasture …), weighed by its size, density and whether it's on the water. A use is all grounds (laid out by the layout stage), or has a building the grammar lays out like any
other, from what the use **gives** it (`data.given`: a size, stories, a style). That's what's usual, and counts as declared above everything a
user declares, so theirs replaces it, and overrides it where the two are linked (`stages/declared.ts`). No stage reads ahead to find out.
**Declared** (`lots/settings.ts`, listed by the blocks stage): `block.lot-size` (×), `block.lot-frontage`, `.lot-depth`, `.lot-count`. `fit.ts` cuts again until the lots
come out as declared, or the nearest. A sub-district's blocks follow (`lotScale`): their depth goes with the lots' depth, their length with the frontage, unless
declared themselves. On one block, its streets stay.
- **Roads have a total order** (`2026-11-29-lot-fronts-design.md`; the owner: lots favor fronting
  the same road, larger always beating lesser): category, then the longer route, then the route
  id. It drives both the cutting and the front.
- `cut.ts` (the owner's approach C): a spine cut along the block where it's deeper than 1.4 lot
  depths and each row fronts along half the spine at least (repeated spines made strips fronting
  only on the block's ends). Where a piece faces roads of different rank and reaches beyond 1.4
  lot depths from the highest, a **row** a lot deep is cut along that road first (cutting square
  to it first made deep strips running away from it). Then cuts square to the frontage road,
  trying runs highest rank first, at whole numbers of
  frontages. **The target frontage is a minimum** (the owner: lots were far too skinny): lots
  stretch to 1–2 frontages rather than narrow, and none is more than 2.5 times deeper than its
  frontage (`ASPECT`: deep lots get wider). Every cut leaves each piece on an allowed road, a minimum lot, and squareness as
  blocks. Cuts are straight, a hair-thin kerf merged into one side (exact partition). **Open
  ground** is the land more than twice the lot depth (once in rural land, `openReach`, so rural
  blocks keep fields behind the roadside lots) from an allowed road (the owner chose this
  over rear lots with access strips); measured from every edge, far sides on roads the zone
  can't face became lots with no frontage. The allowed test and the rank come from the block's sides (`sideAt`).
- `faces.ts` (from the block's sides; an edge on none was made by a cut): `edges`, one character per outline edge (`A` `C` `L`, `-` another lot, `o` open
  land), for buildings to read; `front` (and the address's road), the highest-ranked allowed road
  the lot runs along for half its zone's target frontage, else the one it runs along furthest,
  sampled along the whole outline. Stats count fronts by category (`front:A`…).
- **Vacant lots** (the owner: empty lots within a block): each lot is `lot.empty: true` (a mandate on the layout's `lot` start) with its
  type's chance (Rural vacancy 0.4, Suburban vacancy 0.08, else 0), decided per lot by the kernel from the lot's own
  stream. Still a lot (address, front); painted field green; buildings skip them.
- `scripts/density-report.ts` measures blocks and lots by type and step (`npx tsx`).
- Its counts are in the blocks' reports (`countsOf(tree, 'lots')`). About 17–29k lots in a 10 km city and 10–17 MB saved: the owner's call
  to store them resolved for now ("a question for future us").
