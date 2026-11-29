# Naming — design

Agreed with the owner on 2026-11-29. Names for the city, terrain regions, districts, roads and
lots, generated procedurally, plus addresses for lots. First round: names are stored and shown in
the inspector; map labels and names while walking come later.

## Why

proccity is a toy for imagining living in a city. Names do a lot of that work for very little: "a
house on Maple Street in Mitchell Park, down by Mitchell River" is a place; "lot:14" isn't.

The owner's principles:

- **Procedural, with significant randomness.** It should often be possible to see why something
  got its name (Mitchell Flats lie beside Mitchell River; Sunny Peak borders Sunny Slope), and
  often it's just arbitrary.
- **Wide variety:** many alternatives, and names often step outside the city's stems entirely.
- **A thing's type shapes its name's form** (a district's type, a road's category).

## Goals

- **Named:** the city; terrain regions, including ponds and the river but not the sea; districts;
  arterials (as routes); collector and local streets (as routes); lots get addresses.
- **Stems at the site stage.** The city draws a set of name stems from its seed. The Site panel
  shows them as editable chips: reroll all, remove one, type your own. They are saved with the city.
  Changing them renames everything below (regenerates from terrain, as size and seed do).
- **Familiarity**, a site setting: how often a name borrows a stem from a neighbour or the city's
  stems, rather than drawing something unrelated. The default is fairly low, so unrelated names are
  the norm and shared stems stand out.
- **Names spread:** a thing often borrows the stem of something it touches or depends on (flats
  from the river beside them, a district from its terrain region, an arterial from where it leads).
- **The form comes from the type:** terrain kind, district type, road category and district type,
  route shape.
- **Addresses:** every lot has a number on the road it fronts, from a city-wide scheme.
- **Renames:** any generated name can be renamed, and **any lot can be given a name** (The
  Berkowitz Building). A lot's name sits **alongside** its address and never replaces it.
- **The inspector shows** a selected region's name (or address, plus the lot's name if it has
  one), the names of what it lies in (its district, its terrain region), and the name field to
  edit.
- **No geometry changes.** Naming draws on its own random streams, so existing cities generate the
  same roads, blocks and lots as before, and rerolling names never moves anything.
- **No duplicate names, ever** (the owner: "there should never be more than one Smith Street").
  Within a city no two terrain regions, no two districts and no two roads (arterial and street
  routes together) share a full name. Guaranteed, not likely: a clash draws again, and after a
  few tries falls back to a form that can't clash (a fresh stem). Smith Street and Smith Avenue may
  both exist, but rarely (a stem already used by a road is avoided for other roads unless Familiarity
  borrows it deliberately). Names typed by hand aren't checked: that's the owner's choice.

## Non-goals

- Map labels and names while walking (the owner: all three eventually; the inspector first).
- **Cascading renames** (renaming Mitchell River doesn't rename Mitchell Flats). Deferred; perhaps an
  option later. A rename changes that one thing.
- Names for the sea, sub-districts, blocks, open ground or bridges.
- Generated lot names (a towers-and-malls idea, offered and not taken up; lot names are entered by
  hand).
- Naming saved cities without regenerating them: a loaded city shows its stored tree, so older
  cities have no names until a stage is regenerated.

## Anti-goals

- Every name built on the city's stems (a city of Mitchell-everything).
- The same few forms repeating ("X Park, X Park, X Park").
- A rename that regenerates the city or quietly changes other names.

## Approaches considered

1. **Each stage names its own things as it generates (chosen).** A shared `naming/` module (word
   lists, stems, forms, spreading); terrain names regions, districts name districts, arterials and
   blocks name routes, lots get addresses. Names are stored like everything else, and a city stopped
   at districts already has its region and district names.
2. **One naming pass after the last stage.** All naming in one place, but a city stopped early has
   no names, and regenerating any stage reruns every name.
3. **Names derived at view time, never stored** (as buildings will be). Smaller saves, but renames
   need stored places anyway, and every inspector click reruns naming.

The owner: "Definitely 1. That's the obvious choice."

## Design

### Stems and words (`src/naming/`)

- **Stems:** 12 per city, drawn from the seed: surnames, trees, birds, landscape words, and a few
  invented stems made by a syllable generator, so cities don't all sound alike. Stored as
  `doc.site.stems`; a city without them (older saves) draws them from its seed on demand.
- **Word lists** live in source (`naming/words.ts`): hundreds of surnames, trees, birds, flowers and
  plants, minerals, landscape and describing words, ordinals and letters, plus the forms below. The
  model is a North American city, and **surnames reflect North America's diversity**, not an
  Anglo list (the owner): drawn across the range of common US and Canadian surnames: Hispanic,
  African American, East, South and Southeast Asian, Irish, Italian, German, Polish, Jewish,
  Scandinavian, French, Arabic, Armenian and more, roughly in proportion to how common they are.
- **Drawing a stem** for a thing, in order of chance: borrow from a related thing (neighbour,
  container, destination), with probability rising with Familiarity; else one of the city's stems,
  less often; else **something unrelated**: a fresh word from a list or a describing word fitting the
  thing (High for hills, Sunny or Shady for a slope's aspect, Marsh beside water).
  Default Familiarity puts unrelated names at roughly half.
- **Forms** per kind, each with several weighted alternatives, some with prefixes (Old X, North X,
  Upper X), some with no stem at all (Downtown, The Flats).
- **Randomness:** each stage names from its own stream (`stageSeed(seed, id, 'names')`), so naming
  never shifts the geometry stream.

### What gets named, and how

- **City:** after its most prominent feature (Mitchell Falls, Port Heron), or a stem with a town
  form (-ton, -ville, -field, -burg, Stonebridge). A new city takes a generated name instead of
  "Untitled city"; renaming works as now. An existing city keeps its name.
- **Terrain regions** (terrain stage): the form from the kind (Flats, Slope, Hill / Heights / Ridge
  / Peak by height, Pond / Lake by size, River / Creek by width); the stem from a neighbour (shared
  border), the city's stems, a describing word (aspect, height, nearby water) or something unrelated.
  The river is named first, so the land beside it can borrow. Split pieces of one region (the
  necking in `split.ts`) may share a stem with compass or Upper/Lower prefixes.
- **Districts** (districts stage): the form from the type:

  | type | forms (examples) |
  |---|---|
  | Rural | X Corners, X Farms, X Hollow, X Valley |
  | Suburban | X Park, X Estates, X Gardens, X Heights (on a slope), X Woods |
  | Town core | Old X, X Village, X Green |
  | Town business | X Crossing, X Junction, X Market |
  | Low urban | X Hill, X End, North X |
  | Urban | X Square, The X, X Side |
  | Financial | Downtown, the X District, X Centre |
  | Undeveloped | X Woods, X Common, X Reserve, X Fields |

  The stem from the terrain region the district lies in, a neighbouring district, the city's stems,
  or something unrelated. Districts sharing a stem get compass prefixes.
- **Arterials** (arterials stage): the stage's road pieces are first **chained into routes**
  (pieces meeting end to end, or running straight on through a junction, turning under ~30°). A
  route is named after where it leads: the district or region at its far end from the main centre
  (Mitchell Road), with forms Road, Avenue, Boulevard, Highway, Pike, Turnpike, Old X Road. Routes
  leaving the site may be numbered (Route 9, Highway 31). **A route keeps its name all the way
  along** (the owner: the Mitchell Highway goes to Mitchell Flats and is still the Mitchell Highway
  in Mitchell Flats).
- **Streets** (blocks stage): one name per `route`. The suffix from the category: collectors
  Avenue, Boulevard, Parkway, Street; local roads Street, Lane, Way, Court, Place, Drive and Circle
  for curving ones, Terrace on slopes. The style from the type of the district holding most of the
  route:
  - Suburban: trees, flowers and birds, with Drive, Court, Lane, Circle;
  - Rural: X Road, X Lane;
  - Town types: surnames and landscape words, Street and Avenue;
  - Low urban, Urban, Financial: **numbered and lettered series** for runs of parallel streets
    (1st Street, 2nd Street…; A Street…), mixed with surnames.

  A route keeps one name across districts (the owner's Maple Street, a lane at the outskirts and a
  boulevard downtown).
- **Lots** (lots stage): each lot records the street or arterial route it fronts (`front` already
  gives the category; the road's identity is added), and gets an **address**: a number on that
  route.

### Addresses

- Numbers count up along a route **from its end nearer the main centre** (the district with
  `anchor: 'main'`). Odd numbers on the left, even on the right, going up.
- **In town** (every type but Rural): 100 numbers per stretch between cross streets, so the first
  stretch holds 1–99, the next 100–199, and a lot's number within its hundred follows its position
  along the stretch.
- **Rural:** by distance, about one number per 5 m, keeping the side parity (4410 Mitchell Road is
  about 11 km out).
- A corner lot takes its address on the road it fronts (`front`).

### Storage

- Generated names are attrs: `regionName` (terrain regions), `districtName` (districts),
  `roadName` (arterial, collector and local strip nodes, from their route), `address` (lots). Distinct
  keys so a lot's inherited attrs show its district and region names alongside its address.
- Route names in site data: `data.roads[].name` (with a `route` id for chained arterials) and
  `data.streets[].name`.
- Stems and Familiarity: `doc.site.stems`, `doc.site.familiarity` (validated, optional for older
  saves).
- Naming reads only **generated** names, never renames, so a rename can't spread.

### Renames and lot names

- A rename is an override with a new **text** setting type, key `name`, accepted by every named kind
  (terrain regions, districts, road strips, lots). On a lot it is the lot's name; elsewhere it shows
  in place of the generated name, which is kept underneath.
- **A rename regenerates nothing.** Text overrides are display-only: `regenerateFrom` ignores them,
  and the inspector shows the override's value directly. They re-attach to their region like any
  override when the city does regenerate.
- Renaming a road strip renames its whole route (the override applies to every strip of the route:
  `overrideScope` by route id).

### Inspector

- A **title line**: the region's name (renamed or generated), or for a lot its address, with its
  name above it when it has one.
- The inherited attrs list already shows `districtName` and `regionName` for anything inside them.
- A text field for the name (empty means generated; clearing it removes the override).

## Testing

Vitest on the pure naming module: deterministic for a seed; variety (hundreds of distinct names
from one kind's forms); the share of borrowed stems follows Familiarity; forms match kind and type;
compass prefixes on shared stems; uniqueness; addresses (parity by side, increasing away from the
main centre, hundreds by stretch in town, distance in Rural). Stage tests: every named kind gets a
name in a 10 km city; geometry identical to before naming (node ids and footprints unchanged); every
lot's address names a recorded route. Editor: a text override doesn't trigger regeneration.

## As built (2026-11-29)

- **Routes carry on** (the owner, after seeing it: "roads tend to stop", and "I want it to continue
  through turns"). `naming/routes.ts` chains arterial pieces through any corner where only two meet
  and straight on under 40° at junctions (seed 1: 10 routes became 3). Street routes join across a
  junction when lined up (gap up to an arterial plus a local road, jog up to a local road): seed 3
  went from 993 street routes to 874. A joined street changing size is named by the category holding
  most of its length. Road shapes are unchanged.
- **Stems are stored with the name** (`nameStem` attrs, `Namer.lastStem`), not parsed back out of
  names: parsing failed on River Mill (stem "River") and multi-word surnames (Van Buren).
- **Invented stems** stay a small share: a threshold overlap had made them 42% of unrelated names, and
  name clashes now fall back to real words before invented ones (a third of streets sounded made up).
- **Addresses are unique:** 119 of seed 1's 17,260 lots rounded to a taken number; a taken number
  moves to the nearest free one on its side (±2, ±4…).
- `overrideScope(node, keys)`: terrain scopes a split flat's pieces together for the level only, and
  arterial and street strips by route for renames.
- A new city's name comes from its stems at creation (town forms), not from its terrain: the name is
  the owner's to change, and renaming it after terrain generated would surprise.
- Seeds 1–3: lots 2.8 / 2.6 / 3.3 s (2.7 / 2.5 / 3.2 before), blocks 1.7 / 1.2 / 1.7 s (unchanged
  within noise); saved 9.5 / 8.4 / 11.7 MB (8.9 / 7.9 / 10.9). Geometry identical (seed 1 hash).
  Numbered series: seed 1 lettered (21 streets), seed 3 ordinal (30).

## Left to the builder

- The word lists' contents and weights, the syllable generator, the exact chance curves.
- How "parallel runs" are found for numbered series.
- Region and district adjacency for spreading (shared borders; `districts/graph.ts` already has
  districts).
- Chaining thresholds for arterial routes.
- The Site panel's chip editor.
