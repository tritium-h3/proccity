# The editor

**`editor/`:** `history.ts` (undo/redo of the editable state; `rework` says what
a change makes again) and `useCityEditor.ts` (all editor state and actions).
Components: Toolbar, StagePanel (the parameters, by stage), Inspector, Toasts.
A type set on a district is set on the cell clicked, which the inspector outlines (`pickedAt`); another cell of it is another place (`samePlace`).
**The inspector** (`decisions.ts` is its pure model; `Variable.tsx` one variable): **raw variables, by their own
names and stored values, each listed once where it's set** (the owner, 2026-12-27; labels only in the details):
Set here, Set above (all that each place above holds, `allAbove`; `there`: this piece can't hold it; its pencil changes it on the nearest that can, `holderOf`, or, ticked, where it was set, `setWhere`), what's inside, and what isn't set, folded by level. A building shows its levels
as the grammar has them (`levelsIn`, `rowsByLevel`), wrappers like `body` included, whose values are held on the
building. A variable's details open with its **information box** (`about.ts`: what it means, its level, what it can be, where it's set, who reads it), all from the catalog, in code, never in the JSON;
a new decision needs its `help`, a new level its line in `LEVEL_IS`. Options come from `stages/options.ts` for city pieces, a derivation's candidates for lots and
buildings; **Override** opens a control to what's above it. Pieces are outlined in the view (`setPart`). `declare` is the one action: a new value clears
the user's own below it that it newly goes against, with an offer to keep them (`newlyConflicting`). `tell.ts`
words toasts. `scripts/city-fingerprint.ts [seed]` shows whether a refactor left a city as it was.
