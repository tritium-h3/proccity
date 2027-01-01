# The tour

Views of a finished city, one after another (`2027-01-01-working-through-stages-design.md`). Pure: nothing here knows of Three.js.

- `facts.ts`: what the finders look over, gathered once from the tree.
- `finders.ts`: one finder for each kind of view. A `View` is what it's `on` (what a click selects), a title and a line, a `score` among its kind, the
  subject, and the `ways` to see it, best first. **Titles and lines say only what the tree says**; `tour.test.ts` works each out again.
- `moves.ts`: a `Way` is the camera over time, 0 to 1: `orbit` or `dolly`. `isClear`: nothing is run into and the subject is seen
  all along. `isInside`: the picture doesn't look past the city's edge nearby. Trees don't count as being in the way.
- `director.ts`: chooses, by chance (`OFTEN` by kind, then score). `next()` yields after each way tried, so the page tries one a
  frame while the view before is showing. A view with no clear way is given up for good.
- `worth.ts`: Worth a look, the few places the whole city's inspector lists for the stage shown, from the same finders and the extremes of what the stage makes.

`scene/show.ts` plays the views and `editor/Tour.tsx` has the captions, keys and buttons. A new kind of view is a finder in `FINDERS` and a line in `OFTEN`.
