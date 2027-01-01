# Sub-districts

**`stages/subdistricts/`:** each superblock is divided into **its share of the cells its district grew over** (`pieces.ts`), and
each piece has its cell's density **step**. So the density a person sees on the district map is the density that's built. What an arterial cuts off
too small to stand alone (under 0.3 of the usual cell) joins the piece it shares most border with; a cell over 1.5 × Sub-district size (150 ha) is cut.
- `rules.ts`: the **ladder**, steps 0 (countryside) and 1 (sparsest) to 9 (densest), one scale for every type (`RANGE`, the districts'); each
  type covers a few (its levels, level 1 densest: Financial 9–8, Rural 1 only). Codes are the
  type's letter and the step (**F9**), names the type and a level word (**Financial High**). `STEP_BLOCKS` sizes blocks by step: town cores
  (4–5) smallest, and from 6 up a little smaller the denser.
- **What a step does**, below here: block size and collector spacing (`rules.ts`), the heavier zone of the same use (`blocks/zones.ts`, `heavier`), vacant lots in the
  suburbs (`lots/stage.ts`), L lots' sizes (`lots/rules.ts`), and how tall and how close buildings are (`levels/density.ts`). The balance of homes,
  shops and offices is the type's alone.
- A step a user set (`subdistrict.step`, on the piece or above it, through the kernel's `given`) holds where the type allows it. Step 0 is the
  countryside's alone (code **R0**, one sub-district to a superblock); a user may set it anywhere, which leaves the land open space.
- **How far a park may be** (`subdistrict.park-walk`, `PARK_WALK` by type) is settled here with the step; the blocks stage sets parks aside until it's met. None in rural land or the countryside, unless a user asks.
- **The city's large parks** (`largeParks`; the owner: two or three to a city, well apart): in town, in sub-districts of at least 48 ha, by each one's own luck, so an edit seldom moves them. A sub-district with one holds
  `subdistrict.large-park` (ha), and leaves a piece about that large uncut (`blocks/divide.ts`, `parkLike`): dividing less, never joining blocks. A user sets how many (`site.large-parks`), or one's size anywhere (0 for none), and those aren't counted among the city's.
- `borders.ts`: **the streets along the borders are this stage's** (`2026-12-28-streets-in-the-tree-design.md`), laid by the rule that makes the borders, before
  anything divides what's between them: a collector for each pair of developed neighbors, or a whole one on a dense piece's side of open land (`edge`). One piece (`collector:<n>`, a child of
  the superblock, its centerline in `data.along`), or half in each superblock along a district's border. A sub-district no wider than its street is all street, and isn't made.
  **Where an arterial runs beside a border with no room between, it's the border's street**: the collector turns to meet it and stops. **A street's end at an arterial meets it** (`met`): on its
  centerline, turned to 60° where it came at under 45°, on whoever's land that is; a stub from an arterial to nowhere isn't laid (`stub`). Land left between such a turn and the arterial is the
  street's, and the blocks stage is handed it (`Handed.verge`): a street ending there carries on over it to the roadway (`toRoadway`). An
  outline's edges are divided where what's beyond them changes (`cornersOf`): judged whole, a long edge got a second street over the first.
  An edge counts only with land right behind it (`landBehind`): cutting can leave a hairline along a neighbor, or along the rest of its own sub-district, and that would be a second street too.
  Named here, before the streets the blocks stage lays, which take the name of one they line up with. A stage reading a setting an earlier one lists has it in `Stage.uses` (`subdistrict.collector-width`).
- Attrs `subdistrict.step` (a string: the pipeline writes choice overrides straight into attrs), `code`,
  `label` (the type is its district's: `heldBy`). Site data `subdistrictStats`.
