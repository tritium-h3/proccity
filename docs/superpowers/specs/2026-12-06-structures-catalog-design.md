# The structures catalog: the contract between lot layout and the levels — design

Draft for the owner, 2026-12-06.

The owner (2026-12-06): "we will probably have to come up with the full list of buildings we will need to
specify, because that's a contract between the stages."

## What the contract is

Lot layout hands out pieces by level name, with a volume and a context. So three lists have to agree:

1. **Lot forms by zone**: the values `lot.form` may take on a lot of each zone. The blocks stage's zones
   (`docs/notes/zoningBlocks.md`, the source of truth) decide which forms a lot can have.
2. **Structure levels**: the buildings a lot form hands a footprint to, each with what it receives (a
   footprint of one part or several, its context, its height) and the decisions a lot or block may
   mandate on it.
3. **Site pieces**: everything else a lot holds (ground cover, barriers, parking).

A level named here must exist before a lot form uses it. Until it has its own levels, a building is drawn
by `massing`, a box filling its volume, so the whole catalog can be laid out as boxes first (the build
order of `2026-12-06-lot-layout-design.md`) and detailed one structure at a time.

## 1. Lot forms by zone

| zone | example (the owner's notes) | lot forms | phase |
|---|---|---|---|
| LR | single-family homes | `house`; `farmstead` on rural lots | house now, farmstead later |
| LC | small stores with ample parking | `shop` (a freestanding store in its parking) | step 3 |
| LO | small offices with ample parking | `office` (a small office in its parking) | step 3 |
| HR | small-lot houses, duplexes, townhomes | `house` (small lot, maybe two units), `townhouse` (one of a row) | step 3; rows need the block |
| HC | small stores with street parking | `storefront` (shop only) | step 3 |
| HO | small offices with street parking | `storefront` (office ground floor) | step 3 |
| HCR | small stores with apartments | `storefront` (shop, apartments above) | step 3 |
| HCO | small stores with offices | `storefront` (shop, offices above) | step 3 |
| MR | apartment buildings | `apartments` (one building or a few in a garden) | step 3 |
| MC | department stores, malls, strip malls | `strip-mall`, `big-box`, `mall` | step 3 |
| MO | office buildings, office parks | `office-building`, `office-park` | step 3 |
| MCR | residential complexes with integrated commercial | `podium` (shops below, apartments above) | step 3 |
| UR | residential tower | `tower` (residential) | step 3 |
| UO | office tower | `tower` (office) | step 3 |
| UCR, UCO | towers with ground-floor commercial | `tower` (on a shop podium) | step 3 |
| UCOR | multi-use complexes | `complex` (several towers on one podium) | step 3 |
| every zone | vacant lots | `empty`, the fallback that always works | now |

Uses are decisions on the form, not separate forms: `storefront` covers HC, HO, HCR and HCO with
`storefront.ground` (shop or office) and `storefront.upper` (none, apartments, offices). The same goes for
`tower`. This keeps the list short, and it is where the mixed-use naming question (one value per name per
tree) gets answered: the ground floor and the floors above are different levels, so their decisions
already have different names.

## 2. Structure levels

A structure level is a start: what lot layout hands a footprint to.

| level | used by | footprint | reads from its context | decisions a lot or block may mandate |
|---|---|---|---|---|
| `house` | house, farmstead | one part, or wings (L, T) | street sides and distances, the path and drive entrances | `house.style`, `roof.form`, `roof.pitch`, `body.stories` |
| `townhouse` | townhouse | one part, party walls on both sides | the street, its party walls | the row's style, stories, roof, setback (from the block) |
| `storefront` | storefront | one part, built to the sidewalk | the street side (a shop window and door), party walls | `storefront.ground`, `storefront.upper`, stories |
| `shop` | shop | one part | the parking side (the door faces the parking, not the street) | style |
| `office` | office | one part | as `shop` | style, stories |
| `apartments` | apartments | one part or wings | streets, the entrance court | stories, style |
| `podium` | podium, tower, complex | one part or several | streets on every side | stories of retail |
| `tower` | tower, complex | one part, on a podium or the ground | what it stands on, the views | height, use, style |
| `big-box` | big-box, strip-mall, mall | one part | the parking side | style |
| `garage` | outbuildings | one part | the drive (a vehicle entrance) | none |
| `shed` | outbuildings | one part | none | none |
| `barn` | farmstead | one part | the farmyard | style |

`strip-mall` is a lot form, not a building: a row of `storefront`-like units on one footprint, in front of
its parking. `office-park`, `mall` and `complex` are lot forms that place several buildings.

## 3. Site pieces

| level | what | drawn |
|---|---|---|
| `yard` | lawns and gardens, later trees and beds | painted |
| `drive` | a driveway | painted |
| `path` | a footpath to a door | painted |
| `parking` | a surface lot: stalls, aisles | painted (stall lines are cosmetic, in the shader) |
| `plaza` | paved open ground before a tower or a mall | painted |
| `field` | rural open ground behind a farmstead | painted |
| `barrier` | fences and hedges | modeled (exists) |
| `void` | nothing | nothing |

## Not covered by any zone

The owner's zones have no place for these. Each is either a new zone, a lot form within an existing one,
or something kept on open ground:

- civic buildings: schools, churches, town halls, libraries, fire stations;
- gas stations and car dealerships (usually LC or MC);
- industry and warehouses;
- parks, playgrounds and cemeteries (open ground today);
- farms beyond the farmstead lot (fields and barns on rural open ground).

## Questions for the owner

1. **Uses as decisions on a few forms** (`storefront` for HC, HO, HCR and HCO; `tower` for UR to UCOR),
   rather than one form per zone?
2. **HR**: a two-unit house as a decision on `house` (`house.units`), and townhouses as their own level,
   in rows the block coordinates?
3. **What isn't zoned**: civic buildings, gas stations, industry, parks and farms. New zones, lot forms
   inside existing zones, or left out for now?
4. **Order after houses**: the step plan says the other zones' lot layouts come as boxes next (step 3).
   With the catalog as the contract, every lot form can be laid out as boxes early, so the whole city
   stands up, then structures get detailed one at a time. Is that the order you want?
