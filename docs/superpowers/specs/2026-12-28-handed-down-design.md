# A piece knows only what it's handed

Status: proposed.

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

It replaces `faces`, `edges` and `front`, and closes the departure "Facings aren't carried through cuts".

### The ground

A region owns its ground. A piece is handed how it lies under its own footprint, measured from its lowest point. So raising a flat by 6 m
hands every block on it the same thing as before, and nothing on it is made again.

### House numbers

The rule that lays the streets knows each street end to end, and where others cross it. It hands each side of a block a range, `401–499` or
`400–498`, and the block numbers its lots along it. This is close to how towns do it. Ranges on one street never overlap, so numbers
never repeat, with no list of those taken. Numbering all the city's lots again after an edit goes away.

### Where streets cross a border

This is the largest part, and it changes the streets. Today one queue cuts every sub-district's streets together, so a street can carry on from one
into the next. That's a good look, and it's also why one edit can move streets across half the city.

The arterials already have the answer. Two districts share **gateways** on their border, placed before either is
divided, and each side's roads run to them. The same goes for streets: **the rule that makes a border decides where streets cross it**, from the
densities on both sides, and hands those points to both. A superblock does it for the borders between its sub-districts, and the arterials' rule for
collectors carried across an arterial.

Then each sub-district cuts its own streets, alone. Changing one's block size moves its streets, and its neighbors' only if the
crossings move. In seed 1, 213 of 1,303 streets run through more than one sub-district, so this must keep them carrying on as well as
they do now.

## Rules

A city rule gets what a level's rule gets: its shape, and a kit (`decide`, `declared`, `refuse`, its own random stream). It isn't handed the
tree, so using something it wasn't given doesn't compile.

- **The block's rule** is its own: it chooses the zone from its sides and its district's type, decides on a row, and cuts the lots. Laying
  the streets doesn't include choosing zones. Changing a zone starts at the block.
- **What each piece reports** (which of a user's values held, what gave way, what the stats count) is kept on the piece. Totals are the sum over all pieces,
  whether they were kept or made. Today a run that makes part of the city can't know them.
- **Terrain, districts and arterials** are the site's rules. They divide the whole site at once and are handed all of it. That fits the
  principle: they're at the top.
- **Streets' own dressing** (lanes, junctions, furniture) stays as it is. A street isn't in the tree (a listed departure), so it has no
  piece above it. It takes about 0.3 s for the city.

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
- Each step says what it changes in the city, and that's measured. Steps 1, 2 and 4 should change almost nothing, step 3 only house numbers.

## Building it

1. **Sides**, on blocks and then lots.
2. **The ground**, handed down.
3. **House numbers** from the street.
4. **The block's own rule**, and making a piece again only if what it's handed changed. `settles`, `local`, `around`, `within.ts` and `keep.ts` go.
5. **Crossings on borders**, each sub-district cutting its own streets. This one is looked at with the owner, before and after, and only
   replaces today's if the streets are at least as good.
6. **The view redraws only what changed**, whatever the edit; today an edit higher up redraws everything.

Each step works on its own and is merged on its own. Then the lot footprint.

## Left for later

Districts' cuts and arterials' pairs draw from one stream in turn, so changing one can move those after it. They should each have their own,
but that changes every city. It's done when those stages are next reworked.
