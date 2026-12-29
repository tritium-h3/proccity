# A piece knows only what it's handed

Status: steps 1–4 built. Step 5 is designed in `2026-12-28-own-rules-design.md` (being built); 6 is to do.

The owner (2026-12-28): each decision should recalculate only what's below it, an edit should change as little as it can and
still be correct, and a higher level should be able to pass down everything a piece needs, what's around it included.

## The principle

**A piece knows only what the piece above hands it: its shape, and what's been decided.** Its shape says what each side faces and
how the ground lies under it.

There's nothing new in this. It's how buildings already work: a house tells each wall "you face a neighbor, 2 m away",
and the wall never looks around. The level above can always say, because it made the piece, and so it knows what it put on each
side. Two pieces that must agree do it through the piece above them both.

The city's stages don't keep to it. Each is given the whole city and looks up what it wants: a lot finds its street by searching all
the roads near it. So nothing says what a piece was made from, and making less again has taken three special mechanisms
(`within.ts` for lots down, `Stage.settles` for zones, `keep.ts` for the rest).

Once every piece is handed what it needs, there's one rule: **a piece is made again only if what it's handed changed.**

## What's handed down

| a piece needs | today | instead |
|---|---|---|
| the streets a block faces | the block's outline is tested against every road nearby | the rule that cut the streets says so, side by side |
| the streets a lot faces, and its front | the same again, for each lot | each lot keeps the part of the block's sides it was cut along |
| which street a lot would rather front | every road in the city, ranked | the block's sides come in order |
| the ground | a raster of the city | how it lies under the piece, from the piece's own lowest point |
| a house number | the whole street, and every number already taken | the street gives each side of a block its range of numbers |
| where a street carries on from next door | one queue cuts the whole city's streets at once | the level above decides where streets cross a border |

### Sides

The city's pieces get what a structure's have: a **side** for each stretch of outline that faces one thing.

```ts
interface Side { from: Point2; to: Point2; facing: 'A' | 'C' | 'L' | 'open' | 'inside'; road?: string; order?: number; numbers?: [number, number] }
```

When a piece is cut, each edge of a new piece either lies on one of the old sides, and is that side, or it's new, and the rule that made the cut
says what it faces. The polygon library isn't asked: the match is made afterwards, by position, against the piece's own few sides (a block has 5
corners on average).

Tried on seed 1: carrying sides from blocks to lots this way gives the same answer as today on 99.7% of 142,579 lot edges and 99.8% of
24,422 fronts, in 0.2 s for the city. A block's edge can face two streets (900 of 20,426 do), which is why a side is a stretch and
not an edge.

A block keeps its sides (`data.sides`), in place of `faces`. A lot's edges seldom face two things, so it goes on keeping one letter per edge (`edges`)
and its front, which are its sides in short.

**Built (step 1).** Seeds 1 and 2 keep every block's and lot's shape. One block of 6,638 has another zone, and 13 lots of 38,886 another front.

### The ground

A region owns its ground. A piece is handed how it lies under its own footprint, measured from its lowest point. So raising a flat by 6 m
hands every block on it the same thing as before, and nothing on it is made again.

**Built (step 3).** A block keeps its relief (`data.relief`, `blocks/relief.ts`): the triangles of its region's ground it stands on, from its lowest
point, and nothing where it's level. Buildings' plinths come from it, exactly, where they came from a 5 m raster of the city.

### House numbers

The rule that lays the streets knows each street end to end, and where others cross it. It hands each side of a block a range, `401–499` or
`400–498`, and the block numbers its lots along it. This is close to how towns do it. Ranges on one street never overlap, so numbers
never repeat, with no list of those taken. Numbering all the city's lots again after an edit goes away.

**Built (step 4).** `blocks/numbers.ts` writes each side's street and range; `lots/address.ts` numbers a block's lots in them. An edit that moves only a
street's numbers keeps the block and gives its lots their numbers again. Of three seeds' 61,826 lots, all have an address, none is repeated, each is on the
same side (odd or even) as before, and nothing else about the lots changed. Numbers are lower: the two ends of a street crossed count as one crossing.

### Where streets cross a border

Today one queue cuts every sub-district's streets together, so a street can carry on from one into the next. It's also why one edit can move
streets across half the city. Instead the level that made a border decides where streets cross it, as the arterials' gateways do, and each sub-district
lays its own. That's part of putting streets in the tree: `2026-12-28-streets-in-the-tree-design.md`.

## Rules

A city rule gets what a level's rule gets: its shape, and a kit (`decide`, `declared`, `refuse`, its own random stream). It isn't handed the
tree, so using something it wasn't given doesn't compile.

- **The block's rule** is its own: it chooses the zone from its sides and its district's type, decides on a row, and cuts the lots. Laying
  the streets doesn't include choosing zones. Changing a zone starts at the block.
- **What each piece reports** (which of a user's values held, what gave way, what the stats count) is kept on the piece. Totals are the sum over all pieces,
  whether they were kept or made. Today a run that makes part of the city can't know them.
- **Terrain, districts and arterials** are the site's rules. They divide the whole site at once and are handed all of it. That fits the
  principle: they're at the top.
- **Streets** become pieces like any other (`2026-12-28-streets-in-the-tree-design.md`), so their lanes, junctions and furniture are handed down too.

## What it gives

| edit, seed 1 at 10 km | today | expected |
|---|---|---|
| a block's zone | 0.2 s | no slower: this is checked at every step |
| the level of a flat, where the roads don't move | about 4 s | about 1 s |
| a sub-district's block size | 7–12 s | 1–2 s, once borders have crossings |
| a district's type | 13 s | depends on how far the arterials move |

The last column is an estimate. A side benefit: a piece that's handed all it needs can be made by any worker, so a whole city could be shared among
several. Lots, layout and buildings are about 80% of its 22 s.

## How it's checked

- **Any edit, anywhere, against making it all again.** One test takes decisions from the catalog, declares each on a piece that can hold it, compares with a
  whole run, then undoes it. It replaces the tests of each mechanism, and covers a new decision once it's in the catalog.
- What's kept is the very same object, and an edit that changes nothing makes nothing.
- Each step says what it changes in the city, and that's measured. Only the crossings and the house numbers
  should change it noticeably.

## Building it

1. **Sides**, on blocks and then lots.
2. **Streets in the tree**, in its three steps.
3. **The ground**, handed down.
4. **House numbers** from the street.
5. **The block's own rule**, and making a piece again only if what it's handed changed. `settles`, `local`, `around`, `within.ts` and `keep.ts` go.
6. **The view redraws only what changed** (built 2026-12-29), whatever the edit; only moving the land itself redraws everything. A renderer says what one
   piece paints, and the same rule draws a city and updates it, so an updated view is the very one drawn from nothing (tested for each kind of edit).

Each step works on its own and is merged on its own. Then the lot footprint.

## Left for later

Districts' cuts and arterials' pairs draw from one stream in turn, so changing one can move those after it. They should each have their own,
but that changes every city. It's done when those stages are next reworked.
