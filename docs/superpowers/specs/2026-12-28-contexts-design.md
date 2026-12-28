# Every piece is made from its context

Status: proposed.

The owner (2026-12-28): an edit should recalculate only what's below it, and what it really changes; and the lesson
to take from getting there is to look at the architecture first, not at the one case that was slow.

## The principle

**A piece is made from its shape and the context handed down to it, and from nothing else. It's made again only when
those change.**

Inside a building this is already true: a level's rule gets its shape and a kit, and never sees the tree. The city's
stages don't work that way. Each gets the whole tree and reads what it likes, so nobody can say what a piece depends on
except by reading the code. That's why making less again has taken three mechanisms, each covering what the last one
didn't:

| mechanism | for | how it knows what's affected |
|---|---|---|
| `within.ts` (`local`, `reads`, `around`) | values used from the lots down | a stage says it's local, and lists what else it reads |
| `Stage.settles` | a block's zone | a stage names decisions it can settle again |
| `keep.ts` (`had`, `kept`, `data.made`) | anything higher up | a list, by hand, of all a block's insides are made from |

With the principle there's one, and nothing to list: a rule can't use what it wasn't handed.

## Steps

A stage is one or more **steps**. Each step is run on every piece of one kind, and has two parts:

```ts
interface Step<C> {
  on: 'site' | 'block' | 'lot';
  /** Gathers what making this piece takes. The only part that sees the city. */
  context(piece: RegionNode, city: City): C;
  /** Makes it, from that alone. */
  make(context: C, kit: Kit): Made;
}
```

`make` is handed no tree, so a forgotten input is a compile error or a missing value, not a stale building. The kit has what a
level's has: `decide`, `declared`, `refuse` and the piece's own random stream. What's declared on the way down is part
of the context, as `given` is for a structure.

The generator runs each step in order. For each piece it gathers the context and compares its digest with the one the
piece was last made from. If they're the same it keeps the piece, the very same object. Otherwise it makes it.

| stage | step, on | its context, besides what's declared |
|---|---|---|
| terrain, districts, arterials, sub-districts | one each, site | what the stages before it made |
| blocks | **streets**, site | sub-districts, arterials, ground |
| | **zone**, block | the roads it faces, its district's type |
| lots | **lots**, block | its shape and zone, the roads near it |
| | **addresses**, site | each lot's front, the named roads, the main center |
| layout | block | its lots |
| buildings | lot | its layout, how the ground falls under it |
| streets, furniture | site | the roads, and the districts they run through |

Three things follow:

- **A zone stops being special.** Cutting streets and choosing zones have different contexts, so they're two steps. Changing a
  zone leaves the streets' context alone.
- **`overlay` goes too.** The streets stage isn't reached by an edit to a building because nothing in its context changed.
- **Contexts should be small.** A building's holds how far the ground falls under it, not the ground. So raising a flat
  leaves its buildings alone without a special case, which `keep.ts` needs today.

## What each piece reports

How a user's value fared, and the counts in the stats, are added up during a run today. A run that makes only part of the city
can't know the totals, so there are rules for what to believe when. Instead **each piece keeps its own report** (what held, what gave way,
what it counts), and the totals are the sum over all pieces, kept or made.

## Where the city lives

The page sends the city to the worker for each edit, cut down because copying a whole one takes about 1.4 s. Instead **the worker keeps
the city it last made**. The page sends what changed in the document and gets back the pieces that were made again. A
city that's just been loaded is sent once.

It costs a second copy of the city in memory, to be measured first. Stopping a run also has to change: a worker is killed now
when a newer edit arrives, and would lose its city. Steps on blocks and lots can stop between pieces. A long site step is still
killed, and the city sent again.

## What it costs, and what it gives

Measured on seed 1 at 10 km (22 s to make, 4,186 blocks, 24,422 lots):

| | time |
|---|---|
| gather and compare every block's context | 0.2 s |
| the same for every lot, with all its data (more than a context needs) | 0.6 s |
| compare everything the streets step reads | about 0.01 s |

So a full run pays a few percent at most. An edit at the bottom shouldn't pay even that: contexts are gathered again only for pieces whose
surroundings were touched. **A zone edit must stay at about 0.2 s**, and that's checked at each step of the build.

It also opens a door. As a context is all a piece needs, blocks can be shared among several workers. Lots, layout and buildings are about 80% of
the time and no block is more than 0.6% of it, so with four workers a whole city might take around 8 s in place of 22.
That's an estimate, not a measurement.

## What it doesn't change

- **Streets carry on across sub-districts**, so an edit to one can really change streets far away. The blocks they bound are made
  again because they're different. Containing that is a design question about streets, not about this.
- **The city comes out the same.** Each step of the build must leave seed 1's fingerprint as it was.
- **The rules.** This changes what they're handed, not what they decide.

Districts' cuts and arterials' pairs still draw from one stream in turn, so changing one can move those after it. Giving
each piece its own stream fits the principle, but changes every city and some tests tuned to seeds. It's left as a
listed departure, to be done when those stages are next reworked.

## How it's checked

- `make` can't see the city, by its type.
- **Any edit, anywhere, against making it all again.** One test takes decisions from the catalog, declares each on a piece that can hold it, and
  compares the result with a whole run, then undoes it. It replaces the tests written for each mechanism, and a new
  decision is covered as soon as it's in the catalog.
- What's kept is the very same object, and an edit that changes nothing makes nothing.

## Building it

1. **The worker keeps the city**, and the page sends changes. `cutDown` and `around` go. Measure the memory first.
2. **Steps on blocks and lots**: zone, lots, layout, buildings. `local`, `settles` and `keep.ts` go.
3. **Steps on the site**, terrain to furniture. `overlay` goes.
4. **Reports kept on the pieces.**
5. **The view redraws only what changed**, whatever the edit; today an edit higher up redraws everything.

Sharing blocks among workers comes after, if it's wanted. Then the lot footprint.
