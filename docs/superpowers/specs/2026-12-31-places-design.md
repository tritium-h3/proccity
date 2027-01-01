# Places: enough of each service, large parks, and names

*Agreed with the owner, 2026-12-31. It builds on section 5 of [density and open land](2026-12-31-density-and-open-land-design.md).*

A sub-district sets aside land for services without knowing what its neighbors do. So the land comes to the right share, but nobody makes
sure the city has enough fire stations, or that they're apart. In seed 1 a home in town is typically 1 km from a fire station and at worst 3.3 km, and there are
16 hospitals for 453,000 people.

**The general question: who decides what several sub-districts must agree on?** The level above them. The same answer covers services, large parks
and names that don't repeat.

## 1. The city plans its services

The city's rule knows each sub-district's shape, type and density, so it can expect how many people live there. It decides how many of each
service the city needs, and puts each where the most people are farthest from one. **Each sub-district is handed a list** (a school and a fire station,
say) and picks the blocks itself, as it does now: on a larger road, of a fitting size. The lot is then that use.

One of each for about this many residents, each a setting (`subdistrict.residents-per-hospital`), which may be declared on the city, a district or a sub-district:

| service | residents | seed 1 would have | has now |
|---|--:|--:|--:|
| School | 5,000 | 91 | 101 |
| Place of worship | 6,000 | 76 | 88 |
| Fire station | 20,000 | 23 | 16 |
| Library | 25,000 | 18 | 34 |
| Hospital | 100,000 | 5 | 16 |
| Cemetery | 60,000 | 8 | 13 |
| Substation | 20,000 | 23 | 31 |
| Depot | 40,000 | 11 | 36 |
| Water works | 250,000 | 2 | 6 |

- These replace the shares of land for CV and UT. The land that frees goes to parks and open space.
- However dense it is, two schools are never side by side: each service has a nearest distance.
- **Parks are set by the walk**, not a share of the land: `subdistrict.park-walk` is how far homes are from a park or shore on average, 100 m in urban districts to 170 m in
  suburbs, and a sub-district sets blocks aside until it's met. Anyone may ask for a shorter one.
- A service has a farthest reach too, so thinly settled edges aren't left without a fire station.
- An edit remakes only the sub-districts whose list changed.
- A person may still declare a `lot.use` anywhere. The plan doesn't count it.

## 2. Large parks

Two or three in a city, well apart. The city's rule picks the sub-districts, and each of those **leaves one piece of about 6 ha uncut** when it
divides itself into blocks. The park is then one block and one lot with no streets through it, and one name. Blocks are never joined.

How many the city has is `site.large-parks`; `subdistrict.large-park` (ha) asks for one in a sub-district, or with 0 refuses it.

Every other park is a single block. Sub-districts set their parks aside one after another, in an order of their own luck, and each is handed the parks
and shores within 500 m that are already settled. They count toward its walk, so it seldom puts a park beside one across its border.

## 3. Names

A place's name is a **form** by its use, and a **stem**: a person's surname, its district, its street, or a word, chosen as for streets.

| use | forms |
|---|---|
| Park | Union Park, Delgado Memorial Park, Birch Commons |
| Plaza, square | Okafor Plaza, Market Square, Plaza of the Pines |
| Playground, sports field | Birch Street Playground, Tran Field |
| School | Ivanov Elementary, Reed Park Middle School, Union High School |
| Library | Reed Park Library, Alvarez Branch Library |
| Fire station | Fire Station 12 (numbered across the city) |
| Hospital | Union General, St. Agnes Hospital, Reed Park Medical Center |
| Place of worship | names from many faiths: a church, mosque, synagogue, temple or gurdwara |
| Cemetery | Oak Hill Cemetery, Delgado Memorial Gardens |
| Utilities | Reed Park Substation, Union Water Works |
| Woods, meadow, shore | Birch Woods, Reed Meadow, Union Shore |

Farms and fields go unnamed. The city hands out the stems, so none repeats. Blocks of open land with only a street between them, in one sub-district, are one place. Names show on the map and in the inspector beside the address, and are renamed like any lot's.

## Later

Civic buildings are laid out as small offices. They get rules of their own when we add building types.

## In what order

1. **Done.** The services plan, and parks by the walk. 2. **Done.** Large parks, and parks across borders. 3. **Done.** Names. Each ends with a city to look at.
