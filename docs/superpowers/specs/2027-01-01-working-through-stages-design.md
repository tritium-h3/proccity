# Working through the stages: the editor's layout, camera and tour (design 2027-01-01)

## Given (the owner, 2027-01-01)

- The overall look stays: the city in the center, inspection around it.
- The expected way of working is front and center: go to a stage, look, inspect deeply, adjust, repeat, and go on
  to the next, or back.
- Next and previous stage are always visible, and **separate from undo and redo**. All four are needed.
- The view is less freeform: selecting a piece, however it's selected, goes to a good view of it.
- A mode for the finished city shows interesting views with captions, slight motion, and moves on by itself.
- The inspector stays easy to edit and makes the tree plain.
- The stages' parameters and the decisions are one thing, shown in one place: the view matches the architecture.
- A click picks the smallest piece of the stage shown: going up the tree is easier than going down.
- A settings page, and fuller menus.
- Browser navigation is part of the editor: the address links to where you're looking and where you're editing (the stage and
  the piece), and Back and Forward go through selections, stages and movement. They never undo or redo an edit.

## One place, three ways to move

**Your place** is the stage shown, the piece selected and the camera. They move together. None of it is part of the
city, so none of it is ever undone.

| to | use | changes the city |
|---|---|---|
| go through the stages | Previous and Next, or any stage in the strip; `[` and `]` | no: Next may make a stage not yet made |
| go back to where you were: stage, piece or camera | the browser's Back and Forward | no |
| take back a change | Undo and Redo; Ctrl+Z, Shift+Ctrl+Z | yes |

- **Undo holds only what was decided**: values, names, pins, rerolls, the site. `generatedThrough` leaves `EditState`.
- **Undo says what it took back**, in a toast. Where the piece it was on is shown at this stage, it's selected.
  The stage shown doesn't change.
- **The city is made through the stage shown.** A change that reaches the whole site is made through the stage you're
  on; the stages after it wait until you go there, and the strip shows which are waiting. So adjusting the
  terrain takes as long as the terrain. What users declared on later pieces is kept for when they're made. A
  change that reaches only some blocks is made all the way down at once.
- **Clear what's set after this** takes away the user's declarations on later stages. It's an edit, and undone like one.
- **The place is in the address**: city, stage, piece, camera. A new stage or piece is a step for the browser's Back, and so is the camera
  coming to rest somewhere clearly different; a nudge only updates the step it's in. A reload returns to it. A piece that's gone leads to the nearest
  one that held it, a city that isn't in this browser to the last one opened.

## The top bar

Left: the city menu, Undo, Redo, what's being made or saved. Center: **Previous, the strip of stages, Next**. Right: Map, Fly, Walk, Tour.

- Previous and Next are named for the stage they lead to. Next is the one prominent button.
- The strip has a mark for each stage: shown, made, waiting. Its name shows on hover, and the current one's always. A narrow window
  shows only the current stage's name, opening to a list.
- Reroll is beside the current stage.
- **The selection is carried along.** Going on, it stays: select a district, press Next, and see it divided. Going
  back, it's the nearest piece above that the stage has.

**The city menu**: New, Open (the saved cities), Rename, Open a file, Download, Delete, Settings.

## The camera

- **Selecting frames the piece**: from a click, the tree, the inspector, a toast, the address or the tour.
- The view is from the heading you have, at a fixed tilt, far enough to hold the piece and some of its
  surroundings. If something stands in the way, the nearest clear heading is used. A wall or a window is seen from the side it faces. A street is
  framed around the block that was clicked.
- It glides there in about 0.6 s, without passing through the ground. Any drag, scroll or key stops it.
- **It stays still** where the piece is already well framed, and while a value is being changed.
- **With a piece selected, right drag orbits it and the wheel nears it.** With nothing selected, and with the
  keys, the camera is free as it is now. In the map, framing centers and zooms.
- Hovering names the piece under the cursor.
- **Esc goes up**: from a part to its building, lot, block, and so on to the whole city. Clicking the sky goes there directly.
- The system's reduced motion setting turns gliding into a cut.

## The tree, on the left

The way down to the selected piece, open, with its neighbors at each level and what's inside it. It's the same tree at
every depth, from the city to a window.

- Hovering outlines a piece, clicking selects it, and the arrow keys move through it.
- A dot marks where the user has declared something, and a fainter one where something inside has it.
- Long lists are folded, showing those near the selected piece first, with a filter by name.
- Streets are listed under the place they belong to.

## The inspector, on the right

It keeps what it does: Set here, Set above, Inside, Not set here. What changes:

- **With nothing selected it shows the whole city**, the parameters among its variables. The current stage's are first and open,
  the others folded by stage. Each is a variable like any other: raw name, stored value, information box.
- Size, seed, stems and familiarity are listed there too, with the Site step.
- The breadcrumb remains. The list of parts moves to the tree, and the levels' variables stay.
- `StagePanel` and its own way of showing a parameter go.

## The tour

For a city made through the last stage. It shows a view for about 10 s with a slow movement and a caption, then
crossfades to the next.

- **A finder for each kind of view** looks over the city and returns candidates: the subject, where to stand, the movement, a score and the facts for
  a caption. Finders are pure and know nothing of Three.js (`src/tour/`).

| view | movement |
|---|---|
| the skyline, over water or from a height | slowly rises |
| a tall building, a landmark, a hospital | orbits |
| a park or a square | orbits, low |
| a main street, a row of houses | along it, at eye level |
| a bridge, the shore | along it |
| an intersection where many roads meet awkwardly | from above, turning |
| a district, a neighborhood | wide, drifting |

- **A view must be clear**: lines of sight to the subject are tested against the land and the buildings, all along the movement.
- **Chosen at random by score**, never the same kind twice running, nor the same subject until all have been seen.
- **Captions** use names and facts from the city alone.
- Space pauses, the arrows go back and on, Esc leaves. The panels are hidden.
- **A click stops the tour there**, selects the subject and opens the inspector.
- The next view's detail is made before it's shown.

**Worth a look** uses the same finders in the editor. With nothing selected, the inspector lists a few places for
this stage: what gave up, the extremes (largest, tallest, steepest), the odd ones. Each leads there.

## Settings

How the editor behaves, never what the city is: kept in the browser, not in the city, and not undone.

- **Camera**: frame what's selected (on), glide (on), drag and key speed.
- **Tour**: seconds for each view, captions, movement.
- **Drawing**: sharpness, shadows, map labels, and which backend is in use.
- **Making**: how many workers.
- **Saved cities**: their sizes, deleting them.
- **Keys**: a list.

A setting is added when something needs it. Words: a *parameter* is the city's, a *setting* is the editor's.

## Steps, each usable alone

1. **Top bar, undo apart from stages, the address**, with the city menu. Made only through the stage shown.
2. **The camera**: framing, orbiting, Esc, hover names, the selection carried between stages.
3. **The tree and the whole city in the inspector**; the stage panel goes.
4. **Settings.**
5. **The tour**, then Worth a look.

Tested: undo never moves the stage, and moving through the stages never changes what's declared; stopping at a stage and then going on
gives exactly the city made in one go; the place survives the address and back; framing holds pieces of every kind,
on slopes and beside towers; every tour view is clear and its caption true, over several cities.
