# Sub-districts

**`stages/subdistricts/`:** density within districts. The owner wants gradients (density
spreading out over an area, stepping partway at an edge) and open land appearing as the city
thins, but **no core-to-edge gradient and no rings**: density comes from neighboring districts
only. Each developed superblock over 1.5 × Sub-district size (150 ha) is cut (the districts'
Voronoi, `districts/cut.ts`) into sub-districts, each with a density **step** or Undeveloped.
- `rules.ts`: the **ladder**, steps 1 (sparsest) to 9 (densest), one scale for every type (`RANGE`, the districts'); each
  type covers a few (its levels, level 1 densest: Financial 9–8, Rural 1 only). Codes are the
  type's letter and the step (**F9**; **U0** is an Undeveloped piece of an Urban district), names
  the type and a level word (**Financial High**). A step sets **spacing only** (block size,
  collector spacing, and later lot size together with the zone); buildings follow the zone.
- `field.ts`: the density field: that of the cells each district grew over (`data.cells`), blurred over half a district's width,
  normalized over land (water and the site edge don't thin it: that would make a ring), plus noise (Variation).
- `assign.ts`: a step is the type's nominal plus 1.5 × the piece's difference from its
  **district's mean** field (on the raw field the densest type, whose neighbors are always
  sparser, never reached its top level). Undeveloped is likelier where the raw field is low and
  in sparser types (`OPEN`; never Financial unpinned), refused if it cuts a developed piece off
  from the arterials or empties a district. Steps a user set (`subdistrict.step`, on the piece or
  above it, through the kernel's `given`) apply first; the Undeveloped draw is each piece's own stream.
- `borders.ts`: **the streets along the borders are this stage's** (`2026-12-28-streets-in-the-tree-design.md`), laid by the rule that makes the borders, before
  anything divides what's between them: a collector for each pair of developed neighbors, or a whole one on a dense piece's side of Undeveloped land (`edge`). One piece (`collector:<n>`, a child of
  the superblock, its centerline in `data.along`), or half in each superblock along a district's border. A sub-district no wider than its street is all street, and isn't made.
  **Where an arterial runs beside a border with no room between, it's the border's street**: the collector turns to meet it and stops. **A street's end at an arterial meets it** (`met`): on its
  centerline, turned to 60° where it came at under 45°, on whoever's land that is; a stub from an arterial to nowhere isn't laid (`stub`). Land left between such a turn and the arterial is the
  street's, and the blocks stage is handed it (`Handed.verge`): a street ending there carries on over it to the roadway (`toRoadway`). An
  outline's edges are divided where what's beyond them changes (`cornersOf`): judged whole, a long edge got a second street over the first.
  Named here, before the streets the blocks stage lays, which take the name of one they line up with. A stage reading a setting an earlier one lists has it in `Stage.uses` (`subdistrict.collector-width`).
- Attrs `subdistrict.step` (a string: the pipeline writes choice overrides straight into attrs), `code`,
  `label` (the type is its district's: `heldBy`). Site data `subdistrictStats`.
