# Designs

Each is a record of what was agreed on its date, not a description of the code now: for that, see `docs/architecture.md` and the
`CLAUDE.md` in each folder of `src/`. Where two disagree, the later one holds. These have been replaced, in whole or in part:

| design | replaced by | what still stands |
|---|---|---|
| `2026-11-21-terrain` | `2026-11-21-terrain-v2` | region data and annotations |
| `2026-11-21-terrain-v2`: elevations | `2026-12-30-terrain-grades` | water, cells, ponds, surfaces |
| `2026-11-22-flats-apart` | `2026-12-30-terrain-grades` | nothing: the land climbs between flats, so none meet at a step |
| `2026-11-22-pond-clusters`: sizes in cells | `2026-11-24-city-scale` | ponds grown from seeds, touching nothing else |
| `2026-11-23-districts`: the puzzle fill, the neighbor table | `2026-12-31-density-and-open-land` | the eight types, terrain limits |
| `2026-11-27-subdistricts`: the density field, open land by chance | `2026-12-31-density-and-open-land` | the ladder of steps, borders |
| `2026-12-31-density-and-open-land`: the shares of land for parks, civic and utility lots | `2026-12-31-places` | the special zones, open space and farmland |
| `2026-11-23-arterials`: hubs and the mesh | `2026-11-23-arterial-gateways` | costs, routing, exits |
| `2026-11-24-city-scale`: the 30 km defaults | 10 km sites (2026-11-25) | distances come from settings |
| `2026-12-04-templates-bench` | `2026-12-05-building-grammar` | the bench |
| `2026-12-05-building-grammar` | `2026-12-06-levels` | shapes, sides, facings |
| `2026-12-06-grammar-refinements`: parameters, wings | `2026-12-06-decisions`, `2026-12-30-wings` | choices, the derivation bench |
| `2026-12-06-decisions`: templates, mandates | `2026-12-06-levels`, `docs/architecture.md` | one channel, the lowest level |
| `2026-12-06-shapes` | `2026-12-06-lot-layout` | never adopted: a dead end |
| `2026-12-06-lot-layout`: kinds of lot | `2026-12-06-structures-catalog` | compound footprints |
| `2026-12-12-m-zone-fills`: how lots are filled | `2026-12-30-shared-lots` | the five schemes |
| `2026-12-28-handed-down`: step 5 | `2026-12-28-own-rules` | the rest |
| `2026-11-28-views`: looking about in fly | `2027-01-01-working-through-stages` | the three views, and fly with nothing selected |
