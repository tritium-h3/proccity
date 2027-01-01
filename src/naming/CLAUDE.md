# Names

**`naming/`: names** (`docs/superpowers/specs/2026-11-29-naming-design.md`). Each stage names
its own output from a **separate random stream** (`StageInput.naming`, `namingRng`; each name on its own, `namer.on(key)`), so naming
never moves geometry (a seed-1 city hashes the same with and without it).
- `words.ts`: word lists. North American, and **surnames span North America's diversity** (the
  owner: not an Anglo list). `namer.ts`: a city's 12 **stems** (`doc.site.stems`, editable chips at
  the Site stage; older cities draw them from the seed, `site.ts`), **Familiarity** (how often a
  name borrows a related or city stem; default 0.35, about half unrelated), invented words, and
  **no duplicate full names** (a clash redraws, then real words, then invented; Smith Street and
  Smith Avenue may coexist, the owner's Union Ave and Union Park). `lastStem` is the stem a name
  used; stages store it (`nameStem`) for later names to borrow.
- `forms.ts`: forms by kind (terrain kind, district type, road category and district style).
- Who names what: terrain (`terrain/names.ts`: river, ponds, then land largest first, borrowing
  from neighbors; not the sea) → `regionName`; districts (`districts/names.ts`, compass prefixes
  for neighbors sharing a stem) → `districtName`; arterials (`naming/routes.ts` chains pieces
  into **routes**: straight on under 40°, and through any lone corner, the owner: names carry on
  through turns; `arterials/names.ts` names each after where it leads, one name end to end) →
  `data.roads[].route/name`, strips' `roadName`; streets (the blocks stage chains a cut's carried-on
  segments plus streets lined up across a junction, up to an arterial plus a local road's width
  apart, turning up to 60° and jogging up to 25 m, a lot's width, or turning a lone corner at any angle (the owner, 2026-12-04: names go as long as possible;
  `scripts/name-breaks.ts` counts where they still stop): crossroad favoritism lines them up but cuts them
  separately, and names stopped there; `blocks/names.ts`, one name per `route`, numbered or lettered series in dense districts) → `data.streets[].name`,
  strips' `roadName`; lots (`lots/address.ts` with `naming/addresses.ts`) → `address` on the route
  the lot fronts (`frontOf` returns it): up from the end nearer the main center, odd left, even
  right, 100 a stretch between cross streets in town (another every 400 m where none crosses), about one per 5 m on
  country roads, never repeated: each side of a block is handed its street's name and a range of numbers that overlaps
  no other's (`blocks/numbers.ts`), and its lots number themselves in it.
- **Places** (`places.ts`: parks, schools, churches, woods …; `2026-12-31-places-design.md`, section 3): the blocks stage hands each block set aside for one a **stem** (`data.aside.stem`: a surname,
  its district, a street it faces, a word, a saint) that no other place of its kind has; the lots stage makes the name (`attrs.placeName`) from the stem and what the lot is for, so another use changes the form alone.
  A stem and a use always make the same name: blocks of a sub-district's open land with only a street between them share a stem (`blocks/together.ts`), so a wood in several blocks is one wood, and one further off is another. Fire stations are numbered. Farmland, scraps
  nobody set aside, and a block that's now in another zone than it was set aside for have an address only. On the map they're named once there's room on their own land (`scene/labels`), green for parks and open land, purple for the rest.
- **Every piece has a name** (`naming/nameOf.ts`, `pieceNames(doc)`), worked out when shown and never stored: up to
  the nearest stored name, a step for each piece on the way (`123 Main St › garage`, `400 block of Main St, odd
  side`, `north Downtown`), numbered by position. Inside buildings `levels/parts.ts` (`floor 2 › front wall ›
  window 3`, stored with a value as `story:2/wall:front/window-bay:3`).
- **Renames** are `text` overrides with key `name` (`NAME_FIELD`, `display: true`):
  `runBetween` ignores display-only overrides, naming reads only generated names, so a rename
  never spreads (cascading is deferred). A road rename covers its route (`renameFor`, and
  `overrideScope` by route); `overrideScope` takes the override's keys, so a split flat's pieces
  share a level but not a name. **A lot's name sits alongside its address.** The inspector shows the
  name (or the lot's name above its address) and the rename field. **Anything else showing names reads
  them through `naming/display.ts`** (`displayNames(doc)`, passed in `ViewState.names`): renames applied,
  a road's to its whole route and to addresses on it.
- Saves of older cities stay unnamed until regenerated. Naming adds 2–4% to generation and about
  0.6 MB to a 10 km save.
