# The editor

**`editor/`:** `history.ts` (undo/redo of what's decided; `rework` says what
a change makes again) and `useCityEditor.ts` (all editor state and actions).
Components: Toolbar (with StageStrip, the stages), Tree (left), Inspector (right; CityValues for the whole city), HoverName, Toasts, SettingsDialog, Tour (which has the window to itself and takes the keys, `src/tour/`).
**A setting is the editor's, a parameter the city's** (`storage/settings.ts`: the list, which the dialog draws, its defaults, and what's kept in this
browser). Settings aren't undone. One is added when something needs it. A new key goes in `KEYS` (`keys.ts`), which the dialog lists.
**The tree** (`treeRows.ts` is its pure model, `Tree.tsx` draws it): the way down to what's selected, open, with its neighbors at each level, and
what's inside it, from the city to a window. Selecting is the only way to open a branch. Long lists show those nearest what's selected, or
the click, and open whole with a filter. It has only what the stage shown has made. A dot marks where the user set something, a fainter one what holds it (`setBy`). Hovering
outlines; the arrows move, Enter selects.
`useInside` works out what's in the building or street selected, once, for the tree and the inspector.
**Three ways to move, kept apart** (`2027-01-01-working-through-stages-design.md`; the owner): through the stages (Previous, Next, `[`, `]`), back to where
you were (the browser's), and taking back a change (Undo). Only the last is about the city: `Decided` is all that undo holds, and
how far the city is made (`generatedThrough`) isn't in it. Undo never changes the stage shown; it says what it took back
(`describeChange`) and selects the piece it was on.
- **A change that reaches the whole city is made only through the stage shown** (`madeThrough`), so working on the terrain takes as long as
  the terrain; going on makes the rest (`show`), with what users set on later pieces. One that reaches some blocks alone is made all the way down.
- **Where you are is in the address** (`place.ts` is pure, `usePlace.ts` keeps it): city, stage, piece (with the `part` open inside it) and the point picked (ids are positional), camera.
  What the user does is a step for Back (`moves`, or the camera at rest `elsewhere`, unless it went there to frame something); what an edit moves only updates the step.
- **Selecting is asking to look** (`looks`): `App` has the scene frame the piece, or the part once the inspector has its shape (`onSpot`). A
  selection kept through an edit, or carried to another stage, asks for nothing. `part` is the piece open inside a building or street, by its path.
  Esc goes up to what holds the selection (`goUp`), and a click on the sky selects the whole city.
A type set on a district is set on the cell clicked, which the inspector outlines (`pickedAt`); another cell of it is another place (`samePlace`).
**The inspector** (`decisions.ts` is its pure model; `Variable.tsx` one variable): **raw variables, by their own
names and stored values, each listed once where it's set** (the owner, 2026-12-27; labels only in the details):
Set here, Set above (all that each place above holds, `allAbove`; `there`: this piece can't hold it; its pencil changes it on the nearest that can, `holderOf`, or, ticked, where it was set, `setWhere`), what's inside, and what isn't set, folded by level. A building shows its levels
as the grammar has them (`levelsIn`, `rowsByLevel`), wrappers like `body` included, whose values are held on the
building; levels with nothing set are only in the tree. **The whole city** is a piece like any other, and what's inspected when nothing is selected: its variables (the parameters, and the site's size,
seed and names) are listed by the stage that reads them, the one shown first and open, and stay in place when set, marked (`CityValues`), under a few places Worth a look (`src/tour/worth.ts`; what gave up is known only since the city was opened). A variable's details open with its **information box** (`about.ts`: what it means, its level, what it can be, where it's set, who reads it), all from the catalog, in code, never in the JSON;
a new decision needs its `help`, a new level its line in `LEVEL_IS`. Options come from `stages/options.ts` for city pieces, a derivation's candidates for lots and
buildings; **Override** opens a control to what's above it. Pieces are outlined in the view (`setPart`). `declare` is the one action: a new value clears
the user's own below it that it newly goes against, with an offer to keep them (`newlyConflicting`). `tell.ts`
words toasts. `scripts/city-fingerprint.ts [seed]` shows whether a refactor left a city as it was.
