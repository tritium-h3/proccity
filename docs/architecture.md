# proccity architecture

The shape of the whole system: the principles every part should follow, how the two halves (the city
stages and the levels) stand against them today, and where the code still departs from them. It's a
living document. Design specs (`docs/superpowers/specs/`) record how each part got its shape; this says
where it all is heading. Update it when a part moves towards the target or a principle changes.

The owner (2026-12-06): one architecture for the city and its buildings, reached **by rearchitecting as
we go**, not by a rewrite. A single derivation from the site down to a window was considered and set
aside as too big to be worth it.

## Principles

1. **Everything divides.** Each step divides the pieces the step above produced and never adds. The
   children of a piece tile it: the subtractive invariant (`checkPartition` in the city, the tiling
   tests in the levels).
2. **One channel.** What a piece knows comes down the tree as attributes: its own, else its nearest
   ancestor's. There are no global parameters. A decision is an attribute.
3. **Decisions are named for the level that uses them**, as `level.value` (`roof.pitch`,
   `body.story-height`, `wall.color`). Where a decision is made is a separate question.
4. **A decision is made by default at the lowest level whose pieces must agree on it.** The walls of a
   house share a color, so the body makes `wall.color`. **Any level above may make it instead, and a
   decision made above always wins** (a mandate): a subdivision mandates `house.style`, a dense block
   its townhomes' setback and roof pitch.
5. **Rules propose and the interpreter picks.** A rule computes its candidates from its context (a
   weighted list, or a range on steps). The interpreter takes, in order:
   - a decision made above (the piece refuses if it isn't a candidate);
   - a stored value (if it no longer fits, the nearest candidate, marked adjusted);
   - a draw from the caller's stream;
   - the fallback.

   **General decisions are made high and refined lower**: a style narrows the candidates of everything
   below it.
6. **Refuse and retry.** A piece that can't be built refuses. Its parent tries its own decisions again,
   and refusals climb until some level finds a configuration that works. Every level needs a fallback
   that always works: **a lot can always be empty**.
7. **Coordination lives where it must.** A rule that has to see several pieces at once (the district
   puzzle, the arterial network, a road carrying on across blocks) belongs to the lowest level that
   contains them all. That's principle 4 applied to rules, and it's why the top of the city is a few
   heavy rules.
8. **A saved thing is a description, never a seed**: its start, its top-level context and the decisions
   made. It rebuilds deterministically. Resolved geometry may be stored instead where that's cheaper
   (the city's regions are, for now).
9. **Generation is pure; drawing is separate.** No DOM or Three.js in generation (it runs in a worker).
   Renderers live in `scene/`. Fine detail is cosmetic and belongs in the shaders, not in the geometry.
   Geometry has a triangle budget.
10. **We're exploring.** Saved data isn't kept compatible: no versions and no migrations. Regenerate.

## The two halves

**The city** (`src/stages/`, run by `src/pipeline/`): terrain → districts → arterials → sub-districts →
blocks → lots → lot layout. Each stage divides the leaves the last one left, over the whole site at once,
and stores the resolved regions in the city document. The layout stage is the first to run the levels
inside the city: it lays out each lot with the `layout` level and stores its pieces as regions, and its
decisions on the lot. There's a per-stage random stream. Settings and pins come
from the editor.

**The levels** (`src/levels/`): one library of rules (`house`, `body`, `wall`, `roof`, `barrier`, …) that
divides a structure's volume, from a starting level down to terminals that draw. Decisions, mandates and
refuse-and-retry work as the principles say. A structure is stored as a description.

**The bridge**: a structure's derivation is given the decisions made above it in the city. Any city
attribute named `level.value` on a lot or its ancestors (`givenFrom` in `levels/given.ts`) reaches the
structure as a decision made above, like a mandate from one of its own levels. So a sub-district
carrying `house.style` mandates the style of every house in it. These given decisions aren't stored in
the description: the city provides them, as the ground provides the plinth.

| concept | the levels | the city today |
|---|---|---|
| a piece | `Shape`: a convex polygon, a height range, a facing per side | `RegionNode`: a multipolygon slab, edge facings worked out afterwards |
| a rule | a level in `LEVELS` | a stage's `run`, over all its leaves |
| attributes | `kit.attr`, own then ancestors | `resolveAttr`: own, ancestors, then the stage's setting |
| a decision | `kit.decide(name, candidates)` | a setting, a draw from the stage's stream, or a pin |
| a mandate | a decision made above | the stage setting, as a top-level default; pins on a region |
| user changes | stored decisions (adjusted to the nearest if they no longer fit) | overrides at an anchor point, re-checked, dropped with a toast if invalid |
| can't build | `refuse`, then the parent retries | repairs and compromises, counted in the stats |
| saved | description: start, context, decisions | resolved regions and the settings |
| randomness | used up in decisions, never stored | a seed per stage, `stageSeed(city, stage)` |

## Where the code departs from the principles

Each item is fixed when its part is next reworked, unless it says otherwise.

**The city**
- **Names** (done 2026-12-13, `2026-12-13-one-grammar-design.md` step 1): what a piece is goes by
  `level.value` (`district.type`, `subdistrict.step`, `block.zone`, `region.elevation`; a vacant lot is
  `lot.empty`), and so does every setting (`site.cell-size`, `subdistrict.block-size`). The city's levels
  are known names (`levels/city.ts`), so everything named reaches the structures. Computed attributes
  (`front`, `edges`, `faces`, `terrain`) and display ones (`districtName`, `address`) keep their names:
  they aren't decisions.
- **Settings are read per piece** (done 2026-12-13, step 2): a value set on a piece at or above the
  level that uses it holds for everything below it, from a layer beside the tree (never its attributes).
  Some stay site-wide where one road crosses many pieces (`setAt: 'site'`: arterial routing, collector
  width), and terrain's are the site's.
- **One kernel** (done 2026-12-13, step 3): the city's decisions (`region.elevation`, `district.type`,
  `subdistrict.step`, `block.zone`, `lot.empty`) go through `levels/decide.ts` as the structures' do,
  through `stages/kernel.ts`: set by a user on the piece or above it, used where they're candidates,
  else dropped (on the piece) or reported (above it); each piece draws from its own stream. A stored
  value the generator replays adjusts to the nearest candidate. What the kernel decided isn't yet kept
  with its source and candidates for the inspector (step 5).
- **Continuous random choices aren't decisions.** Voronoi seeds, cut positions and jitter come from the
  stage's stream. That's acceptable while the city stores resolved regions. It becomes a question only
  if the city is ever stored as descriptions.
- **Refuse-and-retry, within a stage, only for rows so far** (step 4): the layout stage retries a block's
  row before its lots go empty. Elsewhere a stage that can't satisfy its rules repairs and counts it: the districts'
  budget overflows and repairs, the arterials' `localLoops`, `askew` and `extended`. Retries at city
  scale cost whole subtrees, so they should stay near the bottom (blocks into lots). The empty or
  undeveloped piece is the fallback that always works.
- **Edge facings aren't carried through cuts.** Clipper doesn't keep track of which original edge each
  new edge came from, so blocks and lots work facings out afterwards (`blocks/edges.ts`,
  `lots/faces.ts`). A lot's facings are what a structure's context is made from.
- **Accepted, not to be fixed:**
  - stages run over all their leaves at once, and terrain is field-based (cells, smoothing votes),
    since both are coordinating rules (principle 7);
  - the pipeline counts stages by index (`generatedThrough`), and the editor steps through stages
    rather than tree depths.

**The levels**
- Shapes are convex. A footprint that isn't (an L or T house, a concave lot) is several convex parts
  (`compound.ts`): accepted, not a departure (general concave shapes were a dead end,
  `2026-12-06-shapes-design.md`). The house still takes one quad of 85–95°: it takes wings in phase 3
  of `2026-12-06-lot-layout-design.md`, and until then lot layout hands its buildings to `massing`.
- One value per decision name per tree. The owner's mixed-use building (a commercial part below and a
  residential part above, each with its own style) will need names scoped to where they were made.
- A mandate on a name a form doesn't use doesn't constrain that form: a mandated `roof.pitch` leaves a
  mansard free. Whether a mandate should rule out forms that ignore it is open.

**The tools**
- The bench (a dev tool, the levels) and the editor (the user's, the city) are separate UIs. In time the
  user's inspector should show decisions the way the bench does: candidates, where each was made, and
  what's mandated from above.

## The path

- **A: the bridge.** Done for the levels' side: `BuildInput.given`, `givenFrom` and the bench's "made
  above" decisions, and `lotFromCity`, which turns a city lot into a lot's context. Lot layout is a level
  (`layout.ts`), and the city side is the layout stage, which reads a lot's ancestry (a row block's
  decisions reach its lots). The buildings stage comes next, on the layout's footprints.
- **B: the stages adopt the kit as they're reworked.** Settings, pins and choices go through decisions
  and mandates, and attribute names become `level.value`. The owner (2026-12-13) reversed "no stage is
  reworked only for this": `2026-12-13-one-grammar-design.md` does it for every stage, before streetscape.
- **C: one derivation from site to window.** Not planned.
