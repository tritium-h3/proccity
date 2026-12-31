# The bench

**`bench/`: the bench**, a **dev tool** (the owner, 2026-12-05): `bench.html`, deliberately
not linked from the city (the user's editor will be the inspector, showing only what they may change). One structure, from a starting level, on a sample
lot drawn from its context (streets of their category at their distance, lot lines, a neighbor's
block against a party wall, entrances marked on the ground; for the Lot layout start, lot lines and its
ground pieces tinted; its zone under Made above), the lot (width, depth, skew, height,
plinth, within the starting level's ranges), a **context editor** (facing and distance per side, entrances) with presets
(suburban, corner lot, town-core row, rural). On the right the **derivation tree** (`Derivation.tsx`:
every node, collapsible, choices marked with what they chose, subtree triangles; hover outlines a
shape, click selects it), hung under a **lot** row. On the left, the selection: the lot is the
top-level context, **Made above** (decisions given as the city would, among the candidates the tree
reached; URL `given`) and a table of every decision (where it was made, if not at the level it's named
for; a click goes to the piece that made it; Draw everything, Fallbacks); any node, the root
included, shows its piece, sides and entrances, attributes (set here or inherited from which level)
and **the decisions it made**, each editable among its candidates (a stored value that no longer fits
shows as adjusted), those made above shown with a link to their maker, how many configurations it
tried, with **Draw again** and **Variants of this** (its subtree). A refusal that reached the top
shows the level and why. A grid of 12 variants (the bench's own random stream, of everything or one
node's subtree; levels never see randomness), triangle count and build time. **All state is in the
URL** (`start`, `dec`, …): use it to screenshot a structure. `scene/look.ts` holds the lights and model materials the city and the
bench share.
